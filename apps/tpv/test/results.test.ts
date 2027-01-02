import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ErrorCode } from '@cashless/shared';
import { ApiRequestError, TpvApi } from '../src/api';
import { isStillUncertain, SaleAttempts, UnconfirmedOperations, type BoxOfficeOperation } from '../src/attempts';
import { activationResult, discardErrorResult, errorResult, uncertainResult } from '../src/feedback';
import { offlineQueue } from '../src/offline';
import { broken, data } from './stubs/async-storage';
import { brokenSecure, secureData } from './stubs/expo-secure-store';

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

const rejected = (code: ErrorCode, statusCode = 422) => new ApiRequestError({ statusCode, code, message: 'x' });
const apiError = (statusCode: number) => new ApiRequestError({ statusCode, code: 'INTERNAL_ERROR', message: 'x' });

test('venda incerta: es conserva l’identificador per polsera, també si es prova amb una altra', () => {
  let n = 0;
  const attempts = new SaleAttempts(() => `id-${++n}`);
  const A = { uid: '04AAAAAA' };
  const B = { uid: '04BBBBBB' };
  const a = attempts.idFor(A, 'cistella');
  assert.equal(attempts.failed(A, 'cistella', a, apiError(504)), true);
  const b = attempts.idFor(B, 'cistella');
  assert.notEqual(b, a);
  assert.equal(attempts.failed(B, 'cistella', b, apiError(422)), false);
  assert.equal(attempts.idFor(A, 'cistella'), a);
  assert.notEqual(attempts.idFor(B, 'cistella'), b);
  attempts.clear();
  assert.notEqual(attempts.idFor(A, 'cistella'), a);
});

test('venda incerta: no es pot repetir canviant entre NFC i codi', () => {
  for (const [first, second] of [[ref, { code: 'ABCDEFGHJK' }], [{ code: 'ABCDEFGHJK' }, ref]]) {
    const attempts = new SaleAttempts(() => 'id');
    assert.equal(attempts.needsSameReading(second!, 'cistella'), null);
    attempts.failed(first!, 'cistella', 'id', apiError(500));
    assert.equal(attempts.needsSameReading(first!, 'cistella'), null);
    assert.equal(attempts.needsSameReading(second!, 'cistella'), first === ref ? 'nfc' : 'code');
    assert.equal(attempts.needsSameReading(second!, 'una altra'), null);
    attempts.failed(first!, 'cistella', 'id', rejected('INSUFFICIENT_BALANCE'));
    assert.equal(attempts.needsSameReading(second!, 'cistella'), null);
  }
});

const OP_1 = '11111111-1111-4111-8111-111111111111';
const OP_2 = '21111111-1111-4111-8111-111111111111';
const OP_3 = '31111111-1111-4111-8111-111111111111';
const T1 = '12222222-2222-4222-8222-222222222222';
const T2 = '22222222-2222-4222-8222-222222222222';
const topup: BoxOfficeOperation = { id: OP_1, terminalId: T1, kind: 'topup', wristband: ref, code: 'ABCDEFGHJK', amountCents: 1000, method: 'cash' };

test('taquilla: l’operació sense confirmar sobreviu a un reinici i es reconeix per UID o per codi', async () => {
  await new UnconfirmedOperations().add(topup);
  const restarted = new UnconfirmedOperations();
  await restarted.load();
  assert.deepEqual(restarted.find(T1, ref, null), topup);
  assert.deepEqual(restarted.find(T1, { code: 'ABCDEFGHJK' }, 'ABCDEFGHJK'), topup);
  assert.equal(restarted.find(T1, { uid: '04FFFFFF' }, null), null);
  assert.equal(restarted.find(T2, ref, null), null);
  await restarted.remove(OP_1);
  const again = new UnconfirmedOperations();
  await again.load();
  assert.equal(again.find(T1, ref, null), null);
});

test('taquilla: si no es pot desar l’operació, falla i no queda com a enviada', async () => {
  const ops = new UnconfirmedOperations();
  broken.write = true;
  try {
    await assert.rejects(ops.add(topup));
  } finally {
    broken.write = false;
  }
  assert.equal(ops.has(OP_1), false);
  await ops.add(topup);
  assert.equal(ops.has(OP_1), true);
  await ops.remove(OP_1);
});

test('taquilla: una lectura fallida no és una cua buida, es reintenta i no esborra res', async () => {
  await new UnconfirmedOperations().add(topup);
  const restarted = new UnconfirmedOperations();
  broken.read = true;
  try {
    await assert.rejects(restarted.load());
    await assert.rejects(restarted.add({ ...topup, id: OP_2 }));
  } finally {
    broken.read = false;
  }
  await restarted.add({ ...topup, id: OP_3, kind: 'activate', wristband: { uid: '04FFFFFF' }, code: null });
  const again = new UnconfirmedOperations();
  await again.load();
  assert.equal(again.has(OP_1), true);
  assert.equal(again.has(OP_2), false);
  assert.equal(again.has(OP_3), true);
  await again.remove(OP_1);
  await again.remove(OP_3);
});

test('taquilla: unes dades malmeses bloquegen les operacions i no se sobreescriuen', async () => {
  const storageKey = 'cashless.boxOffice.unconfirmed';
  for (const damaged of ['[{"id":"op-1"', '{"id":"op-1"}', 'null', '', '[null]', '[{"id":"op-1"}]']) {
    data.set(storageKey, damaged);
    const ops = new UnconfirmedOperations();
    await assert.rejects(ops.load(), damaged);
    await assert.rejects(ops.add(topup), damaged);
    assert.equal(data.get(storageKey), damaged);
  }
  data.delete(storageKey);
});

test('taquilla: una operació amb un camp absent o incorrecte es tracta com a dades malmeses', async () => {
  const storageKey = 'cashless.boxOffice.unconfirmed';
  const wrong: Record<string, unknown>[] = [
    { code: undefined }, { code: 123 }, { code: '' }, { code: null },
    { id: '' }, { id: 'op-1' }, { terminalId: 1 }, { terminalId: 't1' }, { kind: 'x' }, { method: 'x' },
    { kind: 'activate', method: undefined }, { kind: 'activate', amountCents: -1 },
    { amountCents: 0 }, { amountCents: 100001 }, { amountCents: 10.5 }, { amountCents: -1 }, { amountCents: '1000' },
    { wristband: {} }, { wristband: { uid: 4 } }, { wristband: { uid: 4, code: 'ABCDEFGHJK' } },
  ];
  for (const change of wrong) {
    data.set(storageKey, JSON.stringify([{ ...topup, ...change }]));
    await assert.rejects(new UnconfirmedOperations().load(), JSON.stringify(change));
  }
  // Correcte: la recàrrega màxima, i una activació gratuïta d'una polsera nova, que encara no té codi conegut.
  data.set(storageKey, JSON.stringify([{ ...topup, amountCents: 100000 }, { ...topup, id: OP_2, kind: 'activate', code: null, amountCents: 0 }]));
  const ops = new UnconfirmedOperations();
  await ops.load();
  assert.equal(ops.has(OP_1), true);
  data.delete(storageKey);
});

test('taquilla: si no es pot esborrar una operació confirmada, no falla i no bloqueja la sessió', async () => {
  const ops = new UnconfirmedOperations();
  await ops.add(topup);
  broken.write = true;
  try {
    await ops.remove(OP_1);
  } finally {
    broken.write = false;
  }
  assert.equal(ops.has(OP_1), false);
  await ops.remove(OP_1);
});

test('taquilla: un descart que no es pot desar no es dona per fet', async () => {
  const ops = new UnconfirmedOperations();
  await ops.add(topup);
  broken.write = true;
  try {
    await assert.rejects(ops.discard(OP_1));
  } finally {
    broken.write = false;
  }
  assert.deepEqual(ops.find(T1, ref, null), topup);
  await ops.discard(OP_1);
  assert.equal(ops.has(OP_1), false);
  const restarted = new UnconfirmedOperations();
  await restarted.load();
  assert.equal(restarted.find(T1, ref, null), null);
  assert.match(discardErrorResult().title, /No s’ha descartat/);
  assert.equal(discardErrorResult().ok, false);
});

test('taquilla: una operació rebutjada que no es pot esborrar, o en conflicte, no es pot repetir', async () => {
  const ops = new UnconfirmedOperations();
  await ops.add(topup);
  assert.equal(ops.unrepeatable(OP_1), null);
  // Incerta: es pot repetir.
  assert.equal(await ops.failed(OP_1, apiError(504), true), true);
  assert.equal(ops.unrepeatable(OP_1), null);
  assert.equal(await ops.failed(OP_1, rejected('MOVEMENT_CONFLICT', 409), true), true);
  assert.equal(ops.unrepeatable(OP_1), 'conflict');
  broken.write = true;
  try {
    assert.equal(await ops.failed(OP_1, rejected('MAX_BALANCE_EXCEEDED'), true), false);
  } finally {
    broken.write = false;
  }
  assert.equal(ops.has(OP_1), true);
  assert.equal(ops.unrepeatable(OP_1), 'rejected');
  await ops.discard(OP_1);
  assert.equal(ops.has(OP_1), false);
  assert.equal(ops.unrepeatable(OP_1), null);
  // Rebutjada i esborrada: no queda pendent.
  await ops.add(topup);
  assert.equal(await ops.failed(OP_1, rejected('MAX_BALANCE_EXCEEDED'), true), false);
  assert.equal(ops.has(OP_1), false);
});

test('taquilla: després d’un reinici, una operació rebutjada o en conflicte tampoc no es pot repetir', async () => {
  const conflict = { ...topup, id: OP_2, wristband: { uid: '04FFFFFF' }, code: 'KJHGFEDCBA' };
  const ops = new UnconfirmedOperations();
  await ops.add(topup);
  await ops.add(conflict);
  broken.write = true;
  try {
    await ops.failed(OP_1, rejected('MAX_BALANCE_EXCEEDED'), true);
  } finally {
    broken.write = false;
  }
  await ops.failed(OP_2, rejected('MOVEMENT_CONFLICT', 409), true);

  const restarted = new UnconfirmedOperations();
  await restarted.load();
  assert.equal(restarted.has(OP_1), true);
  assert.equal(restarted.unrepeatable(OP_1), 'rejected');
  assert.equal(restarted.unrepeatable(OP_2), 'conflict');

  // Si no es pot saber quines estan bloquejades, no es pot operar.
  const unreadable = new UnconfirmedOperations();
  brokenSecure.read = true;
  try {
    await assert.rejects(unreadable.load());
  } finally {
    brokenSecure.read = false;
  }
  await unreadable.load();
  assert.equal(unreadable.unrepeatable(OP_1), 'rejected');

  await restarted.discard(OP_1);
  await restarted.discard(OP_2);
  const again = new UnconfirmedOperations();
  await again.load();
  assert.equal(again.has(OP_1) || again.has(OP_2), false);
  assert.equal(secureData.size, 0);
});

// El llibre els retorna després de mirar l'identificador: demostren que l'operació no estava registrada.
const LEDGER_REJECTIONS: [ErrorCode, number][] = [
  ['INSUFFICIENT_BALANCE', 422],
  ['WRISTBAND_BLOCKED', 422],
  ['WRISTBAND_NOT_FOUND', 404],
  ['WRISTBAND_NOT_ACTIVATED', 422],
  ['WRISTBAND_IN_DEBT', 422],
  ['EVENT_NOT_ACTIVE', 422],
  ['PRODUCT_UNAVAILABLE', 422],
  ['MAX_BALANCE_EXCEEDED', 422],
  ['ALREADY_ACTIVATED', 422],
  ['SHIFT_NOT_OPEN', 422],
  ['REFUNDS_NOT_OPEN', 422],
  ['NOTHING_TO_REFUND', 422],
  ['REFUND_CHANGED', 422],
];

test('en repetir una operació incerta, un rebuig del llibre demostra que no estava registrada', () => {
  for (const [code, status] of LEDGER_REJECTIONS) assert.equal(isStillUncertain(rejected(code, status), true), false, code);
});

test('en repetir una operació incerta, cap altre error no demostra que no estigués registrada', async () => {
  const others: [ErrorCode, number][] = [['MOVEMENT_CONFLICT', 409], ['CONFLICT', 409], ['VALIDATION_ERROR', 422], ['FORBIDDEN_FOR_ROLE', 403], ['NOT_FOUND', 404]];
  for (const [code, status] of others) assert.equal(isStillUncertain(rejected(code, status), true), true, code);
  // Codi que aquesta versió de l'app no coneix.
  assert.equal(isStillUncertain(rejected('CODI_NOU' as ErrorCode), true), true);
  // Resposta que no és de la nostra API, encara que porti un codi conegut.
  for (const status of [409, 422]) {
    for (const reply of [async () => new Response('<html>', { status }), json(status, { code: 'INSUFFICIENT_BALANCE' })]) {
      mockFetch(reply);
      assert.equal(isStillUncertain(await saleError(), true), true, String(status));
    }
  }
});

test('venda incerta: un error que no ve del llibre conserva l’identificador i un rebuig el canvia', () => {
  let n = 0;
  const attempts = new SaleAttempts(() => `id-${++n}`);
  const id = attempts.idFor(ref, 'cistella');
  attempts.failed(ref, 'cistella', id, apiError(504));
  for (const error of [apiError(422), apiError(409), rejected('MOVEMENT_CONFLICT', 409)]) {
    assert.equal(attempts.failed(ref, 'cistella', id, error), true);
    assert.equal(attempts.idFor(ref, 'cistella'), id);
  }
  assert.equal(attempts.failed(ref, 'cistella', id, rejected('INSUFFICIENT_BALANCE')), false);
  assert.notEqual(attempts.idFor(ref, 'cistella'), id);
});

test('un identificador registrat amb altres dades demana no cobrar i avisar, no repetir', () => {
  for (const result of [uncertainResult(rejected('MOVEMENT_CONFLICT', 409)), errorResult(rejected('MOVEMENT_CONFLICT', 409))]) {
    assert.equal(result.ok, false);
    assert.match(result.detail ?? '', /No tornis a cobrar/);
    assert.match(result.detail ?? '', /responsable/);
    assert.doesNotMatch(result.detail ?? '', /Repeteix/);
  }
});

const activation: BoxOfficeOperation = { ...topup, kind: 'activate', amountCents: 300 };
const fee = (amountCents: number) => ({ type: 'wristband_fee' as const, amountCents });
const deposit = (amountCents: number) => ({ type: 'deposit' as const, amountCents });
const euros = (text = '') => [...text.matchAll(/(\d+,\d\d)/g)].map((m) => m[1]);

test('activació: es cobra el preu i la fiança que ha registrat el servidor', () => {
  const { result, priceChanged } = activationResult(activation, [fee(200), deposit(100)], false);
  assert.equal(priceChanged, false);
  assert.equal(result.ok, true);
  assert.ok(!result.warn);
  assert.deepEqual(euros(result.detail), ['3,00']);
});

test('activació: si el preu ha canviat, es cobra el nou i s’avisa', () => {
  const { result, priceChanged } = activationResult(activation, [fee(400), deposit(100)], false);
  assert.equal(priceChanged, true);
  assert.equal(result.ok, true);
  assert.equal(result.warn, true);
  assert.match(result.detail ?? '', /^Cobra 5,00/);
  assert.deepEqual(euros(result.detail), ['5,00', '3,00', '5,00']);
});

test('activació repetida que ja constava: l’import registrat, només si no s’havia cobrat', () => {
  const same = activationResult(activation, [fee(300)], true);
  assert.equal(same.priceChanged, false);
  assert.deepEqual(euros(same.result.detail), ['3,00']);
  assert.match(same.result.detail ?? '', /només si encara no/);
  // L'app ja tenia el preu antic quan es va registrar.
  const changed = activationResult(activation, [fee(500)], true);
  assert.equal(changed.priceChanged, true);
  assert.match(changed.result.detail ?? '', /Cobra 5,00.*només si encara no/);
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
