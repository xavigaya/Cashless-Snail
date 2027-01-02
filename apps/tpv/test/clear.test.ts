/** Lectura, cistella, anul·lació i resultats llegibles (cobrament-clar-i-recuperable). */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { TpvApi } from '../src/api';
import { SaleAttempts, settleVoids, withUncertainVoids } from '../src/attempts';
import { cartLines, removeOne } from '../src/cart';
import { closesAlone, voidFailure } from '../src/feedback';
import { watchWristband, type ReadProblem } from '../src/nfc';
import { resultColors } from '../src/theme';
import { nfc, type Step } from './stubs/nfc-manager';
import { Platform } from './stubs/react-native';

const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
};
/** Avança el rellotge simulat a poc a poc, perquè les promeses intermèdies s'executin. */
async function advance(ms: number) {
  await settle();
  for (let t = 0; t < ms; t += 100) {
    mock.timers.tick(100);
    await settle();
  }
}
let stop: (() => void) | null = null;
let closed = 0;
function watch(...steps: Step[]) {
  nfc.steps = steps;
  const seen = { uids: [] as string[], problems: [] as ReadProblem[], slow: 0 };
  closed = 0;
  stop = watchWristband({ onUid: (uid) => seen.uids.push(uid), onProblem: (p) => seen.problems.push(p), onSlow: () => seen.slow++, onClosed: () => closed++ });
  return seen;
}

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout'] });
  Object.assign(nfc, { steps: [], requests: 0, cancelMs: 0, closing: 0, overlapped: false, alertFails: false, tagMs: 0, startMs: 0, alerts: [], opened: [] });
  Platform.OS = 'android';
});
afterEach(async () => {
  stop?.();
  stop = null;
  await advance(3_000);
  mock.timers.reset();
});

test('una lectura interrompuda avisa i continua esperant la polsera', async () => {
  const seen = watch('error', { id: '04a23b11' });
  await advance(2_000);
  assert.deepEqual(seen.problems, ['failed']);
  assert.deepEqual(seen.uids, ['04A23B11']);
});

test('un xip sense identificador vàlid avisa i no es dona per llegit', async () => {
  const seen = watch({ id: 'zz' }, {});
  await advance(3_000);
  assert.deepEqual(seen.problems, ['invalid', 'invalid']);
  assert.deepEqual(seen.uids, []);
});

test('si el lector falla sempre, els avisos no surten sense parar', async () => {
  const seen = watch(...Array<Step>(50).fill('error'));
  await advance(3_000);
  assert.ok(seen.problems.length >= 2 && seen.problems.length <= 7, String(seen.problems.length));
});

test('als 8 segons sense cap lectura vàlida destaca les alternatives, i el NFC continua', async () => {
  const seen = watch('error');
  await advance(7_900);
  assert.equal(seen.slow, 0);
  await advance(200);
  assert.equal(seen.slow, 1);
  assert.equal(nfc.requests, 2);
  assert.deepEqual(seen.uids, []);
});

test('cancel·lar no és una fallada: ni avisos ni més lectures', async () => {
  const seen = watch();
  await advance(500);
  stop!();
  await advance(10_000);
  assert.deepEqual(seen, { uids: [], problems: [], slow: 0 });
  assert.equal(nfc.requests, 1);
});

test('després d’una lectura vàlida no arriba cap més avís', async () => {
  const seen = watch({ id: '04A23B11' });
  await advance(10_000);
  assert.deepEqual(seen, { uids: ['04A23B11'], problems: [], slow: 0 });
});

test('una lectura nova espera que s’hagi tancat l’anterior', async () => {
  nfc.cancelMs = 1_000;
  watch();
  await advance(300);
  stop!();
  const seen = watch({ id: '04A23B11' });
  await advance(5_000);
  assert.equal(nfc.overlapped, false);
  assert.deepEqual(seen, { uids: ['04A23B11'], problems: [], slow: 0 });
});

test('una lectura antiga que acaba tard no cancel·la la nova', async () => {
  nfc.tagMs = 500;
  watch({ id: '04A23B11' });
  await advance(100);
  stop!();
  const seen = watch();
  await advance(2_000);
  assert.equal(nfc.requests, 2);
  assert.deepEqual(seen, { uids: [], problems: [], slow: 0 });
});

test('cancel·lar mentre l’antena s’engega no bloqueja les lectures següents', async () => {
  nfc.startMs = 300;
  watch();
  await advance(100);
  stop!();
  const seen = watch({ id: '04A23B11' });
  await advance(3_000);
  assert.deepEqual(seen, { uids: ['04A23B11'], problems: [], slow: 0 });
});

test('si l’operador tanca la finestra d’iOS, no es torna a obrir sola', async () => {
  const seen = watch('closed');
  await advance(10_000);
  assert.equal(nfc.requests, 1);
  assert.equal(closed, 1);
  assert.deepEqual(seen, { uids: [], problems: [], slow: 0 });
});

test('a iOS, als 8 segons la finestra del sistema explica com fer servir el QR o el codi', async () => {
  Platform.OS = 'ios';
  const seen = watch();
  await advance(8_100);
  assert.equal(seen.slow, 1);
  assert.match(nfc.alerts.join(), /QR/);
  assert.equal(nfc.requests, 1);
});

test('a iOS, una finestra que es torna a obrir després dels 8 segons manté l’explicació', async () => {
  Platform.OS = 'ios';
  nfc.startMs = 7_700;
  const seen = watch('error');
  await advance(100);
  nfc.startMs = 0; // Només la primera lectura tarda: la segona ha de quedar tancada en acabar la prova.
  await advance(8_900);
  assert.equal(seen.slow, 1);
  assert.equal(nfc.opened.length, 2);
  assert.doesNotMatch(nfc.opened[0]!, /QR/);
  assert.match(nfc.opened[1]!, /QR/);
});

test('la polsera llegida es lliura de seguida, sense esperar que es tanqui l’antena ni avisar de lentitud', async () => {
  nfc.startMs = 7_500;
  nfc.cancelMs = 1_000;
  const seen = watch({ id: '04A23B11' });
  await advance(7_600);
  assert.deepEqual(seen.uids, ['04A23B11']);
  await advance(3_000);
  assert.deepEqual(seen, { uids: ['04A23B11'], problems: [], slow: 0 });
});

test('a iOS, la finestra que es torna a obrir explica per què ha fallat la lectura', async () => {
  Platform.OS = 'ios';
  watch({ id: 'zz' }, 'error');
  await advance(2_000);
  assert.equal(nfc.opened.length, 3);
  assert.match(nfc.opened[1]!, /no és vàlid/);
  assert.match(nfc.opened[2]!, /Torna a apropar/);
  await advance(6_500);
  assert.match(nfc.alerts.at(-1)!, /QR/);
});

test('treure una unitat no toca la resta de la cistella', () => {
  const cart = { beer: 3, water: 1 };
  assert.deepEqual(removeOne(cart, 'beer'), { beer: 2, water: 1 });
  assert.deepEqual(removeOne(cart, 'water'), { beer: 3 });
  assert.deepEqual(removeOne(cart, 'altre'), cart);
  assert.deepEqual(cart, { beer: 3, water: 1 });
});

test('a iOS, un identificador ja llegit és vàlid encara que falli el missatge de la sessió', async () => {
  Platform.OS = 'ios';
  nfc.alertFails = true;
  const seen = watch({ id: '04A23B11' });
  await advance(2_000);
  assert.deepEqual(seen, { uids: ['04A23B11'], problems: [], slow: 0 });
});

test('corregir la cistella i deixar-la igual no canvia l’identificador d’una venda sense confirmar', () => {
  let n = 0;
  const attempts = new SaleAttempts(() => `id-${++n}`);
  const wristband = { uid: '04A23B11' };
  const key = (cart: Record<string, number>) => JSON.stringify(cartLines(cart));
  const cart = { beer: 1, water: 2 };
  const id = attempts.idFor(wristband, key(cart));
  attempts.failed(wristband, key(cart), id, new Error('sense resposta'));
  // Treu la cervesa i la torna a afegir: ara és l'última de la cistella.
  const without = removeOne(cart, 'beer');
  assert.notEqual(attempts.idFor(wristband, key(without)), id);
  const again = { ...without, beer: 1 };
  assert.deepEqual(Object.keys(again), ['water', 'beer']);
  assert.equal(attempts.idFor(wristband, key(again)), id);
  // Una cistella buidada és una altra venda, encara que després sigui igual.
  assert.deepEqual(cartLines(removeOne(removeOne(removeOne(again, 'beer'), 'water'), 'water')), []);
  attempts.clear();
  assert.notEqual(attempts.idFor(wristband, key(again)), id);
});

const sale = { amountCents: 600 };
async function voidError(...replies: (() => Promise<Response>)[]) {
  let n = 0;
  globalThis.fetch = (async () => replies[Math.min(n++, replies.length - 1)]!()) as typeof fetch;
  const attempt = new TpvApi('http://prova', 't').void('v1', 'm1', 'motiu').then(
    () => assert.fail('havia de fallar'),
    (e: unknown) => e,
  );
  await advance(4_000);
  return attempt;
}
const lost = async (): Promise<Response> => {
  throw new TypeError('network');
};
const reply = (status: number, code: string) => async () => Response.json({ statusCode: status, code, message: 'motiu del servidor' }, { status });

test('una anul·lació sense resposta queda sense confirmar', async () => {
  const failure = voidFailure(await voidError(lost), sale, false);
  assert.equal(failure.done, null);
  assert.equal(failure.uncertain, true);
  assert.match(failure.message, /Sense confirmar/);
  // Un 429 en repetir-la no diu res de l'intent anterior.
  const again = voidFailure(await voidError(reply(429, 'TOO_MANY_REQUESTS')), sale, true);
  assert.equal(again.uncertain, true);
  assert.match(again.message, /Sense confirmar/);
});

test('si ja estava anul·lada, es mostra com a feta', async () => {
  const { done, uncertain } = voidFailure(await voidError(reply(409, 'ALREADY_VOIDED')), sale, true);
  assert.equal(done?.ok, true);
  assert.equal(uncertain, false);
});

test('una anul·lació sense confirmar continua a la llista encara que ja no sigui de les últimes operacions', () => {
  const old = { id: 'vella', voidedByMovementId: null };
  const recent = [{ id: 'nova', voidedByMovementId: null }];
  const uncertain = new Map([['vella', { id: 'op-1', sale: old }]]);
  assert.deepEqual(withUncertainVoids(recent, uncertain), [old, ...recent]);
  // Si encara és a la llista, no es repeteix i val el que diu el servidor.
  const voided = { id: 'vella', voidedByMovementId: 'v1' };
  assert.deepEqual(withUncertainVoids([voided, ...recent], uncertain), [voided, ...recent]);
  // Una llista on encara no consta anul·lada no confirma res; quan hi consta, deixa d'estar pendent.
  settleVoids([old, ...recent], uncertain);
  assert.equal(uncertain.size, 1);
  settleVoids([voided, ...recent], uncertain);
  assert.equal(uncertain.size, 0);
  assert.deepEqual(withUncertainVoids(recent, uncertain), recent);
});

test('un rebuig clar de l’anul·lació en mostra el motiu', async () => {
  const failure = voidFailure(await voidError(reply(403, 'FORBIDDEN_FOR_ROLE')), sale, false);
  assert.deepEqual(failure, { done: null, uncertain: false, message: 'motiu del servidor' });
});

test('només es tanquen soles les pantalles verdes', () => {
  assert.equal(closesAlone({ ok: true, title: '' }), true);
  assert.equal(closesAlone({ ok: true, warn: true, title: '' }), false);
  assert.equal(closesAlone({ ok: false, title: '' }), false);
});

test('el text dels resultats té un contrast mínim de 4,5:1', () => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  assert.deepEqual(Object.keys(resultColors).sort(), ['bad', 'ok', 'warn']);
  for (const [name, { background, ink }] of Object.entries(resultColors)) {
    const [hi, lo] = [light(background), light(ink)].sort((a, b) => b - a) as [number, number];
    const ratio = (hi + 0.05) / (lo + 0.05);
    assert.ok(ratio >= 4.5, `${name}: ${ratio.toFixed(2)}`);
  }
});
