import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiRequestError, TpvApi } from '../src/api';
import { isStillUncertain, SaleAttempts, UnconfirmedOperations, type BoxOfficeOperation } from '../src/attempts';
import { errorResult, uncertainResult } from '../src/feedback';
import { offlineQueue } from '../src/offline';

const ref = { uid: '04A23B11' };
const json = (status: number, body: unknown) => async () => Response.json(body, { status });
const lost = async (): Promise<Response> => {
  throw new TypeError('network');
};

/** Respon amb cada funció per ordre (l'última es repeteix) i compta les peticions. */
function mockFetch(...replies: (() => Promise<Response>)[]) {
  const sent: { id?: string }[] = [];
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    sent.push(init?.body ? (JSON.parse(String(init.body)) as { id?: string }) : {});
    return replies[Math.min(sent.length, replies.length) - 1]!();
  }) as typeof fetch;
  return sent;
}

async function saleError(): Promise<ApiRequestError> {
  try {
    await new TpvApi('http://prova', 't').sale('id-1', ref, []);
  } catch (e) {
    assert.ok(e instanceof ApiRequestError);
    return e;
  }
  throw new Error('La venda havia de fallar');
}

test('sense resposta: tres intents amb el mateix identificador, incert i no disponible', async () => {
  const sent = mockFetch(lost);
  const e = await saleError();
  assert.deepEqual(sent.map((s) => s.id), ['id-1', 'id-1', 'id-1']);
  assert.equal(e.isUncertain, true);
  assert.equal(e.isUnavailable, true);
});

for (const [status, unavailable] of [[500, false], [502, true], [503, true], [504, true]] as const) {
  test(`error ${status}: incert${unavailable ? ' i servidor no disponible' : ''}`, async () => {
    mockFetch(async () => new Response('<html>', { status }));
    const e = await saleError();
    assert.equal(e.isUncertain, true);
    assert.equal(e.isUnavailable, unavailable);
  });
}

test('un 503 en JSON amb un altre format conserva l’estat HTTP', async () => {
  mockFetch(json(503, { code: 503, message: 'Service unavailable' }));
  const e = await saleError();
  assert.equal(e.error.statusCode, 503);
  assert.equal(e.isUnavailable, true);
});

test('un 201 amb el cos tallat és incert', async () => {
  mockFetch(async () => new Response('{"movement":', { status: 201 }));
  assert.equal((await saleError()).isUncertain, true);
});

test('un rebuig de negoci no és incert ni passa a sense connexió', async () => {
  for (const code of ['INSUFFICIENT_BALANCE', 'WRISTBAND_BLOCKED']) {
    mockFetch(json(422, { statusCode: 422, code, message: 'x' }));
    const e = await saleError();
    assert.equal(e.isUnavailable, false);
    assert.equal(isStillUncertain(e, true), false);
  }
});

test('un 401 només és incert si abans s’havia perdut un intent', async () => {
  const unauthorized = json(401, { statusCode: 401, code: 'UNAUTHORIZED', message: 'x' });
  mockFetch(unauthorized);
  const first = await saleError();
  assert.equal(isStillUncertain(first, false), false);
  assert.equal(isStillUncertain(first, true), true);
  mockFetch(lost, unauthorized);
  assert.equal(isStillUncertain(await saleError(), false), true);
});

const apiError = (statusCode: number) => new ApiRequestError({ statusCode, code: 'INTERNAL_ERROR', message: 'x' });

test('venda incerta: es conserva l’identificador per polsera, també si es prova amb una altra', () => {
  let n = 0;
  const attempts = new SaleAttempts(() => `id-${++n}`);
  const a = attempts.idFor('A');
  assert.equal(attempts.failed('A', a, apiError(504)), true);
  const b = attempts.idFor('B');
  assert.notEqual(b, a);
  assert.equal(attempts.failed('B', b, apiError(422)), false);
  assert.equal(attempts.idFor('A'), a);
  assert.notEqual(attempts.idFor('B'), b);
  attempts.clear();
  assert.notEqual(attempts.idFor('A'), a);
});

const topup: BoxOfficeOperation = { id: 'op-1', terminalId: 't1', kind: 'topup', wristband: ref, code: 'ABCDEFGHJK', amountCents: 1000, method: 'cash' };

test('taquilla: l’operació sense confirmar sobreviu a un reinici i es reconeix per UID o per codi', async () => {
  await new UnconfirmedOperations().add(topup);
  const restarted = new UnconfirmedOperations();
  await restarted.load();
  assert.deepEqual(restarted.find('t1', ref, null), topup);
  assert.deepEqual(restarted.find('t1', { code: 'ABCDEFGHJK' }, 'ABCDEFGHJK'), topup);
  assert.equal(restarted.find('t1', { uid: '04FFFFFF' }, null), null);
  assert.equal(restarted.find('t2', ref, null), null);
  await restarted.remove('op-1');
  const again = new UnconfirmedOperations();
  await again.load();
  assert.equal(again.find('t1', ref, null), null);
});

test('una venda pendent no es dona per rebutjada si el proveïdor respon 503 en JSON', async () => {
  const sale = { id: 's1', terminalId: 't1', wristband: ref, operatorId: 'o', lines: [], totalCents: 300, clientCreatedAt: new Date().toISOString() };
  await offlineQueue.add(sale);
  mockFetch(json(503, { code: 503, message: 'x' }));
  await offlineQueue.sync(new TpvApi('http://prova', 't'), 't1');
  assert.equal(offlineQueue.current.pending.length, 1);
  assert.equal(offlineQueue.current.rejected.length, 0);
});

test('el missatge incert no diu que no s’hagi cobrat', () => {
  const r = uncertainResult(apiError(500));
  assert.equal(r.ok, false);
  assert.equal(r.title, 'Sense confirmar');
  assert.match(r.detail ?? '', /mateixa polsera/);
  assert.equal(errorResult(apiError(422), 'No s’ha pogut cobrar').title, 'No s’ha pogut cobrar');
});
