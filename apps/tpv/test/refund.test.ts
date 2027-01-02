import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ErrorCode } from '@cashless/shared';
import { ApiRequestError, TpvApi } from '../src/api';
import { UnconfirmedOperations, type BoxOfficeOperation } from '../src/attempts';
import { closesAlone, discardText, errorResult, pendingText, refundErrorResult, refundResult, storageErrorResult, uncertainResult } from '../src/feedback';
import { data } from './stubs/async-storage';

const T1 = '12222222-2222-4222-8222-222222222222';
const refund: BoxOfficeOperation = {
  id: '41111111-1111-4111-8111-111111111111',
  terminalId: T1,
  kind: 'refund',
  wristband: { uid: '04A23B11' },
  code: 'ABCDEFGHJK',
  amountCents: 700,
  paidCents: 800,
  method: 'cash',
};
const recorded = { movement: { amountCents: 700, voidedByMovementId: null }, fromOpenShift: true };
const error = (code: ErrorCode, statusCode = 422, message = 'x') => new ApiRequestError({ statusCode, code, message });

test('devolució: només es diu de lliurar l’efectiu que ha registrat el servidor, i l’avís no es tanca sol', () => {
  const first = refundResult(recorded, false);
  assert.equal(first.ok, true);
  assert.match(first.detail ?? '', /^Lliura 7,00.*efectiu/);
  assert.equal(closesAlone(first), false);
  const again = refundResult(recorded, true);
  assert.match(again.detail ?? '', /Lliura 7,00.*només si encara no/);
});

test('devolució repetida que ja s’ha anul·lat, o que és d’una altra caixa: no es diu de lliurar diners', () => {
  const voided = refundResult({ ...recorded, movement: { amountCents: 700, voidedByMovementId: 'v' } }, true);
  assert.equal(voided.ok, false);
  assert.match(voided.detail ?? '', /No lliuris diners.*saldo ha tornat a la polsera/);
  const older = refundResult({ ...recorded, fromOpenShift: false }, true);
  assert.equal(older.ok, false);
  assert.match(older.detail ?? '', /No lliuris els 7,00.*responsable/);
  assert.doesNotMatch(older.detail ?? '', /Lliura /);
});

test('devolució sense resposta: no es lliuren diners i es repeteix amb el mateix identificador', async () => {
  const sent: { id?: string; paidCents?: number; feeCents?: number }[] = [];
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    throw new TypeError('network');
  }) as typeof fetch;
  const failure = await new TpvApi('http://prova', 't').refund(refund.id, refund.wristband, 800, 100).catch((e) => e);
  assert.deepEqual(sent.map((s) => [s.id, s.paidCents, s.feeCents]), Array(3).fill([refund.id, 800, 100]));

  const ops = new UnconfirmedOperations();
  await ops.add(refund);
  assert.equal(await ops.failed(refund.id, failure, false), true);
  const detail = uncertainResult(failure, 'refund').detail ?? '';
  assert.match(detail, /no lliuris diners/i);
  assert.doesNotMatch(detail, /cobrar/);

  // Es conserva després de tancar l'app, també si es llegeix la polsera pel codi.
  const restarted = new UnconfirmedOperations();
  await restarted.load();
  assert.deepEqual(restarted.find(T1, { code: 'ABCDEFGHJK' }, 'ABCDEFGHJK'), refund);
  await restarted.remove(refund.id);
});

test('devolució rebutjada pel llibre: deixa d’estar pendent', async () => {
  for (const code of ['REFUNDS_NOT_OPEN', 'NOTHING_TO_REFUND', 'REFUND_CHANGED'] as const) {
    const ops = new UnconfirmedOperations();
    await ops.add(refund);
    assert.equal(await ops.failed(refund.id, error(code), true), false, code);
    assert.equal(ops.has(refund.id), false, code);
  }
});

test('devolució desada sense el saldo, o amb menys saldo que efectiu: dades malmeses', async () => {
  for (const paidCents of [undefined, 0, 600, 800.5]) {
    data.set('cashless.boxOffice.unconfirmed', JSON.stringify([{ ...refund, paidCents }]));
    await assert.rejects(new UnconfirmedOperations().load(), /malmeses/, String(paidCents));
  }
  data.clear();
});

test('devolució: si no es pot consultar l’import, es diu de no lliurar diners i no que estigui pendent', () => {
  for (const status of [0, 500, 503]) {
    const r = refundErrorResult(error('INTERNAL_ERROR', status, 'Error'));
    assert.match(r.detail ?? '', /No lliuris diners/, String(status));
    assert.doesNotMatch(`${r.title} ${r.detail}`, /confirmar|duplicat/, String(status));
  }
  assert.match(refundErrorResult(error('REFUNDS_NOT_OPEN', 422, 'del 20 al 27')).detail ?? '', /del 20 al 27/);
});

test('devolució: els missatges d’error i de pendent parlen de lliurar diners, no de cobrar', () => {
  assert.match(errorResult(error('REFUNDS_NOT_OPEN', 422, 'El saldo es retorna del 20 al 27')).detail ?? '', /del 20 al 27/);
  assert.match(errorResult(error('NOTHING_TO_REFUND')).title, /saldo/i);
  assert.match(errorResult(error('REFUND_CHANGED')).detail ?? '', /no s’ha registrat res/i);
  assert.match(uncertainResult(error('MOVEMENT_CONFLICT', 409), 'refund').detail ?? '', /No lliuris diners/);
  assert.match(storageErrorResult().detail ?? '', /No cobris ni lliuris/);
  for (const state of ['uncertain', 'rejected', 'conflict'] as const) {
    assert.match(pendingText('refund', state), /no lliuris/i);
    assert.doesNotMatch(pendingText('topup', state), /lliuris/i);
  }
  assert.match(discardText('refund'), /abans de lliurar/);
  assert.match(discardText('topup'), /abans de tornar a cobrar/);
});
