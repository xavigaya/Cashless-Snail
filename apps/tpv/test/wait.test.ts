import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { ApiRequestError, TpvApi } from '../src/api';

const ref = { uid: '04A23B11' };
const STEP = 50;

/** Petició que no rep mai resposta: només acaba si el client la cancel·la. */
const hang = (init?: RequestInit) =>
  new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
const after = (ms: number, status: number, body: unknown) => (init?: RequestInit) =>
  new Promise<Response>((resolve, reject) => {
    setTimeout(() => resolve(Response.json(body, { status })), ms);
    init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
  });
const lost = async (): Promise<Response> => {
  throw new TypeError('network');
};

let reply: (init?: RequestInit) => Promise<Response>;
let ids: string[];

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout'] });
  ids = [];
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    if (init?.body) ids.push((JSON.parse(String(init.body)) as { id: string }).id);
    return reply(init);
  }) as typeof fetch;
});
afterEach(() => mock.timers.reset());

/** Avança el rellotge simulat fins que l'operació acaba. Retorna quant ha trigat i l'error, si n'hi ha. */
async function timed(operation: Promise<unknown>): Promise<{ ms: number; error: ApiRequestError | null }> {
  let done = false;
  let error: ApiRequestError | null = null;
  operation.then(
    () => (done = true),
    (e: ApiRequestError) => {
      error = e;
      done = true;
    },
  );
  const settle = async () => {
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  };
  let ms = 0;
  await settle();
  while (!done) {
    assert.ok(ms < 60_000, 'no acaba');
    mock.timers.tick(STEP);
    ms += STEP;
    await settle();
  }
  return { ms, error };
}
const api = () => new TpvApi('http://prova', 't');
const offline = { wristband: ref, operatorId: 'o', lines: [], clientCreatedAt: '2027-01-02T00:00:00Z' };

test('primera venda sense resposta: 6 segons com a màxim, i es pot cobrar sense connexió', async () => {
  reply = hang;
  const { ms, error } = await timed(api().sale('a', ref, []));
  assert.ok(ms > 5_000 && ms <= 6_000, String(ms));
  assert.equal(error?.isUnavailable, true);
  assert.equal(error?.isUncertain, true);
});

test('les vendes següents esperen 2 segons com a màxim, mentre el servidor no respongui', async () => {
  const a = api();
  reply = hang;
  await timed(a.sale('a', ref, []));
  for (const id of ['b', 'c']) {
    const { ms, error } = await timed(a.sale(id, ref, []));
    assert.ok(ms > 1_000 && ms <= 2_000, String(ms));
    assert.equal(error?.isUnavailable, true);
  }
});

test('els reintents d’una fallada immediata porten el mateix identificador i no passen del temps total', async () => {
  const a = api();
  reply = lost;
  const first = await timed(a.sale('a', ref, []));
  assert.ok(first.ms <= 6_000);
  assert.deepEqual(ids, ['a', 'a', 'a']);
  const second = await timed(a.sale('b', ref, []));
  assert.ok(second.ms <= 2_000, String(second.ms));
  // Un intent perdut i un de penjat comparteixen el mateix temps.
  let n = 0;
  reply = (init) => (n++ === 0 ? lost() : hang(init));
  const mixed = await timed(api().sale('c', ref, []));
  assert.ok(mixed.ms > 5_000 && mixed.ms <= 6_000, String(mixed.ms));
});

test('una venda que no es pot cobrar sense connexió sempre espera fins a 6 segons', async () => {
  const a = api();
  reply = hang;
  await timed(a.sale('a', ref, []));
  const { ms } = await timed(a.sale('b', ref, [], false));
  assert.ok(ms > 5_000 && ms <= 6_000, String(ms));
  // I una xarxa de 3 segons la deixa cobrar.
  reply = after(3_000, 201, {});
  assert.equal((await timed(a.sale('c', ref, [], false))).error, null);
});

test('quan el servidor torna a respondre, també en segon pla, l’espera torna a ser de 6 segons', async () => {
  for (const [status, body] of [[201, {}], [422, { statusCode: 422, code: 'EVENT_NOT_ACTIVE', message: 'x' }]] as const) {
    const a = api();
    reply = hang;
    await timed(a.sale('a', ref, []));
    reply = after(100, status, body);
    await timed(a.offlineSale({ id: 'a', ...offline }));
    reply = hang;
    const { ms } = await timed(a.sale('b', ref, []));
    assert.ok(ms > 5_000 && ms <= 6_000, `${status}: ${ms}`);
  }
});

test('una fallada que no és d’una venda no escurça l’espera de la primera', async () => {
  const a = api();
  reply = hang;
  await timed(a.catalog().catch((e) => Promise.reject(e)));
  const { ms } = await timed(a.sale('a', ref, []));
  assert.ok(ms > 5_000, String(ms));
});

test('a la taquilla es mantenen tres intents de 10 segons', async () => {
  const a = api();
  reply = hang;
  for (const operation of [() => a.topup('a', ref, 1000, 'cash'), () => a.activate('b', ref, 'cash')]) {
    ids = [];
    const { ms } = await timed(operation());
    assert.equal(ids.length, 3);
    assert.ok(ms >= 30_000 && ms <= 33_000, String(ms));
  }
});

test('l’estat de la connexió segueix l’última comunicació i avisa dels canvis', async () => {
  const a = api();
  const changes: boolean[] = [];
  const stop = a.subscribe(() => changes.push(a.isReachable()));
  assert.equal(a.isReachable(), true);
  reply = lost;
  await timed(a.recent());
  assert.equal(a.isReachable(), false);
  reply = after(10, 503, {});
  await timed(a.recent());
  assert.equal(a.isReachable(), false);
  // Un rebuig també vol dir que el servidor respon.
  reply = after(10, 422, { statusCode: 422, code: 'INSUFFICIENT_BALANCE', message: 'x' });
  await timed(a.recent());
  assert.equal(a.isReachable(), true);
  assert.deepEqual(changes, [false, true]);
  stop();
  reply = lost;
  await timed(a.recent());
  assert.deepEqual(changes, [false, true]);
});

test('una fallada antiga que arriba després d’una resposta correcta no compta', async () => {
  const a = api();
  reply = hang;
  const old = timed(a.recent());
  reply = async () => Response.json([]);
  await a.recent();
  await old;
  assert.equal(a.isReachable(), true);
});

test('una venda antiga sense resposta no escurça l’espera si el servidor ha respost després de començar-la', async () => {
  const a = api();
  reply = hang;
  const old = timed(a.sale('a', ref, []));
  reply = async () => Response.json([]);
  await a.recent();
  reply = lost;
  await a.recent().catch(() => undefined);
  await old;
  assert.equal(a.isReachable(), false);
  reply = hang;
  const { ms } = await timed(a.sale('b', ref, []));
  assert.ok(ms > 5_000 && ms <= 6_000, String(ms));
});

test('una venda sense resposta no compta si una petició anterior rep resposta mentre la venda espera', async () => {
  const a = api();
  reply = after(1_000, 200, []);
  const sync = timed(a.recent());
  reply = hang;
  await timed(a.sale('a', ref, []));
  assert.equal((await sync).error, null);
  assert.equal(a.isReachable(), true);
  const { ms } = await timed(a.sale('b', ref, []));
  assert.ok(ms > 5_000 && ms <= 6_000, String(ms));
});
