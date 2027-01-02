import type { CashShift, EventTotals, Movement, Page, Terminal } from '@cashless/shared';
import type { RunningServer } from '../src/main';
import { Client, createPlatformAdmin, createTestServer, newId, resetDatabase, testSql } from './helpers';

const HOUR = 3600_000;
const at = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();

describe('Devolució del saldo', () => {
  let server: RunningServer;
  let admin: Client;
  let box: Client;
  let box2: Client;
  let bar: Client;
  let barTerminal: Client;
  let event: string;
  let beer: string;
  let shift: CashShift;
  let n = 0;

  const open = { refundsFrom: at(-1), refundsUntil: at(24), refundFeeCents: 100 };

  /** Polsera activada (gratis) i recarregada amb l'import indicat. */
  async function wristband(cents: number): Promise<{ uid: string }> {
    const ref = { uid: `04A1B2C3D4${String(++n).padStart(4, '0')}` };
    await box.post('/tpv/activations', { id: newId(), wristband: ref }).expect(201);
    if (cents > 0) await box.post('/tpv/topups', { id: newId(), wristband: ref, amountCents: cents, method: 'cash' }).expect(201);
    return ref;
  }
  const refund = (ref: { uid: string }, paidCents: number, feeCents = 100, id = newId(), client = box) =>
    client.post('/tpv/refunds', { id, wristband: ref, paidCents, feeCents });
  const quote = (ref: { uid: string }) => box.get(`/tpv/refund-quote?uid=${ref.uid}`);
  const balance = async (ref: { uid: string }) => (await box.get(`/tpv/balance?uid=${ref.uid}`).expect(200)).body;
  const summary = async () => (await admin.get(`${event}/summary`).expect(200)).body as EventTotals;
  const expected = async () => ((await box.get('/tpv/shift').expect(200)).body as CashShift).expectedCashCents;

  beforeAll(async () => {
    await resetDatabase();
    await createPlatformAdmin('admin@test.cat', 'contrasenya-de-proves');
    server = await createTestServer();
    // Adreça pròpia: a l'Edge Function, les altres proves ja han esgotat el límit d'intents de la seva.
    const api = new Client(server.url, { 'X-Forwarded-For': '203.0.113.7' });
    const login = await api.post('/auth/login', { email: 'admin@test.cat', password: 'contrasenya-de-proves' }).expect(200);
    admin = api.with({ Authorization: `Bearer ${login.body.token}` });
    const org = (await admin.post('/organizations', { name: 'Comissió', taxRegime: 'association' }).expect(201)).body.id;
    const created = await admin
      .post(`/organizations/${org}/events`, { name: 'Festa', slug: 'festa', startsAt: at(-48), endsAt: at(-2) })
      .expect(201);
    expect(created.body).toMatchObject({ refundsFrom: null, refundsUntil: null, refundFeeCents: 0 });
    event = `/events/${created.body.id}`;
    const vendor = (await admin.post(`${event}/vendors`, { name: 'Colla' }).expect(201)).body.id;
    beer = (await admin.post(`${event}/products`, { vendorId: vendor, name: 'Cervesa', priceCents: 300 }).expect(201)).body.id;
    const barPos = (await admin.post(`${event}/points-of-sale`, { name: 'Barra', kind: 'bar', vendorId: vendor }).expect(201)).body.id;
    const boxPos = (await admin.post(`${event}/points-of-sale`, { name: 'Taquilla', kind: 'box_office' }).expect(201)).body.id;
    const operator = async (name: string, pin: string, role: string) =>
      (await admin.post(`${event}/operators`, { name, pin, role }).expect(201)).body.id as string;
    const terminal = async (name: string, pos: string) => {
      const t = (await admin.post(`${event}/terminals`, { name, pointOfSaleId: pos }).expect(201)).body as Terminal;
      const paired = await api.post('/tpv/pair', { pairingCode: t.pairingCode, deviceName: name }).expect(200);
      return api.with({ 'X-Terminal-Token': paired.body.terminalToken });
    };
    const enter = async (t: Client, operatorId: string, pin: string) =>
      t.with({ Authorization: `Bearer ${(await t.post('/tpv/login', { operatorId, pin }).expect(200)).body.token}` });
    await admin.patch(event, { status: 'active' }).expect(200);
    const pere = await operator('Pere', '4444', 'box_office');
    const nuria = await operator('Núria', '5555', 'box_office');
    const marc = await operator('Marc', '2222', 'cashier');
    barTerminal = await terminal('Barra 1', barPos);
    bar = await enter(barTerminal, marc, '2222');
    box = await enter(await terminal('Taquilla 1', boxPos), pere, '4444');
    box2 = await enter(await terminal('Taquilla 2', boxPos), nuria, '5555');
    shift = (await box.post('/tpv/shift/open', { id: newId(), openingFloatCents: 5000 }).expect(201)).body;
    await box2.post('/tpv/shift/open', { id: newId(), openingFloatCents: 5000 }).expect(201);
  });

  afterAll(async () => {
    await server?.close();
  });

  describe('condicions', () => {
    it('sense període no hi ha devolucions', async () => {
      const w = await wristband(800);
      expect((await quote(w).expect(422)).body.code).toBe('REFUNDS_NOT_OPEN');
      expect((await refund(w, 800).expect(422)).body.code).toBe('REFUNDS_NOT_OPEN');
      expect((await balance(w)).paidCents).toBe(800);
    });

    it('rebutja un període incomplet o girat, també en canviar només una data', async () => {
      await admin.patch(event, { refundsFrom: at(1) }).expect(400);
      await admin.patch(event, { refundsFrom: at(5), refundsUntil: at(1) }).expect(400);
      await admin.patch(event, { refundFeeCents: -1 }).expect(400);
      const org = (await admin.get(event).expect(200)).body.organizationId;
      await admin
        .post(`/organizations/${org}/events`, { name: 'Una altra', slug: 'una-altra', startsAt: at(1), endsAt: at(2), refundsFrom: at(3) })
        .expect(400);
      expect((await admin.patch(event, open).expect(200)).body).toMatchObject(open);
      await admin.patch(event, { refundsUntil: null }).expect(400);
      await admin.patch(event, { refundsUntil: at(-2) }).expect(400);
    });

    it('abans i després del període no es retorna, i el missatge porta les dates', async () => {
      const w = await wristband(800);
      const year = new Date().getFullYear() + 1;
      await admin.patch(event, { refundsFrom: `${year}-08-20T08:00:00Z`, refundsUntil: `${year}-08-27T18:00:00Z` }).expect(200);
      const early = await refund(w, 800).expect(422);
      expect(early.body.code).toBe('REFUNDS_NOT_OPEN');
      expect(early.body.message).toMatch(new RegExp(`20/8/${year}.*10:00.*27/8/${year}.*20:00`));
      await admin.patch(event, { refundsFrom: at(-9), refundsUntil: at(-3) }).expect(200);
      expect((await refund(w, 800).expect(422)).body.code).toBe('REFUNDS_NOT_OPEN');
      await admin.patch(event, open).expect(200);
      expect((await balance(w)).paidCents).toBe(800);
    });
  });

  describe('a la taquilla', () => {
    it('lliura el saldo menys el cost, el resta de la caixa i no el repeteix', async () => {
      const w = await wristband(800);
      const cash = await expected();
      const before = await summary();
      expect((await quote(w).expect(200)).body).toMatchObject({ paidCents: 800, feeCents: 100, amountCents: 700 });
      const id = newId();
      const first = await refund(w, 800, 100, id).expect(201);
      expect(first.body).toMatchObject({
        replayed: false,
        movement: { type: 'refund', paymentMethod: 'cash', amountCents: 700, paidDeltaCents: -800 },
        balance: { paidCents: 0, availableCents: 0 },
      });
      expect(await expected()).toBe(cash - 700);
      const after = await summary();
      expect(after.refundsCents - before.refundsCents).toBe(700);
      expect(after.refundFeesCents - before.refundFeesCents).toBe(100);
      expect(after.paidBalanceOutstandingCents - before.paidBalanceOutstandingCents).toBe(-800);

      // Es va perdre la resposta i es repeteix amb el període ja acabat.
      await admin.patch(event, { refundsFrom: at(-9), refundsUntil: at(-3) }).expect(200);
      const again = await refund(w, 800, 100, id).expect(201);
      expect(again.body).toMatchObject({ replayed: true, fromOpenShift: true, movement: { id, amountCents: 700 } });
      await admin.patch(event, open).expect(200);
      expect((await refund(w, 800, 0, id).expect(409)).body.code).toBe('MOVEMENT_CONFLICT');
      expect(await expected()).toBe(cash - 700);
    });

    it('si el saldo o el cost han canviat, no registra res i diu els nous', async () => {
      const w = await wristband(800);
      const stale = await refund(w, 900).expect(422);
      expect(stale.body).toMatchObject({ code: 'REFUND_CHANGED', details: { paidCents: 800, feeCents: 100 } });
      expect((await refund(w, 800, 50).expect(422)).body.code).toBe('REFUND_CHANGED');
      expect((await balance(w)).paidCents).toBe(800);
    });

    it('fa servir les condicions vigents encara que canviïn mentre espera', async () => {
      const w = await wristband(800);
      const db = testSql();
      try {
        let pending!: Promise<{ status: number; body: { code: string } }>;
        await db.begin(async (tx) => {
          await tx`UPDATE events SET refund_fee_cents = 200 WHERE id = ${event.split('/')[2]!}`;
          pending = refund(w, 800).then((r) => r);
          await new Promise((r) => setTimeout(r, 500));
        });
        expect((await pending).body.code).toBe('REFUND_CHANGED');
      } finally {
        await db.end({ timeout: 5 });
        await admin.patch(event, open).expect(200);
      }
      expect((await balance(w)).paidCents).toBe(800);
    });

    it('no retorna res si el saldo no supera el cost, o si hi ha deute', async () => {
      const w = await wristband(100);
      expect((await quote(w).expect(422)).body.code).toBe('NOTHING_TO_REFUND');
      expect((await refund(w, 100).expect(422)).body.code).toBe('NOTHING_TO_REFUND');
      const operatorId = ((await admin.get(`${event}/operators`).expect(200)).body as { id: string; name: string }[]).find((o) => o.name === 'Marc')!.id;
      await barTerminal
        .post('/tpv/offline-sales', { id: newId(), wristband: w, operatorId, lines: [{ productId: beer, quantity: 1, unitPriceCents: 300 }], clientCreatedAt: at(0) })
        .expect(201);
      expect((await refund(w, 0, 0).expect(400)).body.code).toBe('VALIDATION_ERROR');
      expect((await refund(w, 200).expect(422)).body.code).toBe('NOTHING_TO_REFUND');
      expect((await balance(w)).debtCents).toBe(200);
    });

    it('no toca el saldo regal', async () => {
      const w = await wristband(800);
      const db = testSql();
      try {
        // Cap ruta no dona saldo regal encara: es prepara directament al llibre.
        await db`WITH m AS (
            INSERT INTO movements (id, event_id, organization_id, wallet_id, wristband_id, type, payment_method, amount_cents, promo_delta_cents, request_hash)
            SELECT gen_random_uuid(), ${event.split('/')[2]!}, wa.organization_id, wa.id, wa.wristband_id, 'promo_grant', 'none', 300, 300, 'prova'
            FROM wallets wa JOIN wristbands b ON b.id = wa.wristband_id WHERE b.uid = ${w.uid} RETURNING wallet_id)
          UPDATE wallets SET promo_cents = 300 WHERE id = (SELECT wallet_id FROM m)`;
      } finally {
        await db.end({ timeout: 5 });
      }
      expect((await refund(w, 800).expect(201)).body.balance).toMatchObject({ paidCents: 0, promoCents: 300 });
    });

    it('només una polsera activada i sense bloqueig', async () => {
      expect((await refund({ uid: '04FFFFFFFFFF01' }, 800).expect(404)).body.code).toBe('WRISTBAND_NOT_FOUND');
      const w = await wristband(800);
      const { wristbandId } = await balance(w);
      await admin.patch(`${event}/wristbands/${wristbandId}/status`, { status: 'blocked' }).expect(200);
      expect((await quote(w).expect(422)).body.code).toBe('WRISTBAND_BLOCKED');
      expect((await refund(w, 800).expect(422)).body.code).toBe('WRISTBAND_BLOCKED');
      await admin.patch(`${event}/wristbands/${wristbandId}/status`, { status: 'active' }).expect(200);
      expect((await balance(w)).paidCents).toBe(800);
    });

    it('dues taquilles alhora: només en surt una', async () => {
      const w = await wristband(800);
      const results = await Promise.all([refund(w, 800), refund(w, 800, 100, newId(), box2)]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 422]);
      expect(results.find((r) => r.status === 422)!.body.code).toBe('NOTHING_TO_REFUND');
      expect((await balance(w)).paidCents).toBe(0);
    });

    it('una barra no pot retornar saldo', async () => {
      await refund(await wristband(800), 800, 100, newId(), bar).expect(403);
      await bar.get('/tpv/refund-quote?uid=04FFFFFFFFFF01').expect(403);
    });

    it('amb l’esdeveniment tancat es retorna, però no es recarrega; en esborrany, no', async () => {
      const w = await wristband(800);
      await admin.patch(event, { status: 'draft' }).expect(200);
      expect((await refund(w, 800).expect(422)).body.code).toBe('EVENT_NOT_ACTIVE');
      await admin.patch(event, { status: 'closed' }).expect(200);
      expect((await box.post('/tpv/topups', { id: newId(), wristband: w, amountCents: 500, method: 'cash' }).expect(422)).body.code).toBe('EVENT_NOT_ACTIVE');
      await refund(w, 800).expect(201);
      await admin.patch(event, { status: 'active' }).expect(200);
    });
  });

  describe('anul·lació i caixa', () => {
    it('un administrador l’anul·la: torna tot el saldo i l’efectiu esperat', async () => {
      const w = await wristband(800);
      const cash = await expected();
      const before = await summary();
      const id = newId();
      await refund(w, 800, 100, id).expect(201);
      expect((await bar.post('/tpv/voids', { id: newId(), movementId: id, reason: 'error' })).status).toBe(403);
      const res = await admin.post(`${event}/voids`, { id: newId(), movementId: id, reason: 'feta per error' }).expect(201);
      expect(res.body.balance.paidCents).toBe(800);
      // Un terminal que la repeteix ha de saber que ja no s'ha de lliurar res.
      const again = await refund(w, 800, 100, id).expect(201);
      expect(again.body).toMatchObject({ replayed: true, movement: { voidedByMovementId: res.body.movement.id }, balance: { paidCents: 800 } });
      expect(await expected()).toBe(cash);
      const after = await summary();
      expect([after.refundsCents, after.refundFeesCents]).toEqual([before.refundsCents, before.refundFeesCents]);
      const page = (await admin.get(`${event}/movements?type=refund`).expect(200)).body as Page<Movement>;
      expect(page.items.find((m) => m.id === id)).toMatchObject({ amountCents: 700, voidedByMovementId: res.body.movement.id });
    });

    it('sense caixa oberta no es retorna, però una devolució ja feta es reconeix', async () => {
      const w = await wristband(800);
      const other = await wristband(800);
      const id = newId();
      await refund(w, 800, 100, id).expect(201);
      const cash = await expected();
      const closed = await box.post(`/tpv/shift/${shift.id}/close`, { declaredCashCents: cash }).expect(200);
      expect(closed.body.differenceCents).toBe(0);
      expect((await refund(other, 800).expect(422)).body.code).toBe('SHIFT_NOT_OPEN');
      // I diu de quina caixa va sortir, perquè no es pagui des d'una altra.
      expect((await refund(w, 800, 100, id).expect(201)).body).toMatchObject({ replayed: true, fromOpenShift: false });
    });

    it('si la caixa es tanca mentre es repeteix, ja no compta com a oberta', async () => {
      const w = { uid: '04A1B2C3D49999' };
      await box2.post('/tpv/activations', { id: newId(), wristband: w }).expect(201);
      await box2.post('/tpv/topups', { id: newId(), wristband: w, amountCents: 800, method: 'cash' }).expect(201);
      const id = newId();
      await refund(w, 800, 100, id, box2).expect(201);
      const open2 = (await box2.get('/tpv/shift').expect(200)).body as CashShift;
      const db = testSql();
      try {
        let pending!: Promise<{ body: { replayed: boolean; fromOpenShift: boolean } }>;
        await db.begin(async (tx) => {
          await tx`UPDATE cash_shifts SET closed_at = now(), declared_cash_cents = 0, expected_cash_cents = 0 WHERE id = ${open2.id}`;
          pending = refund(w, 800, 100, id, box2).then((r) => r);
          await new Promise((r) => setTimeout(r, 500));
        });
        expect((await pending).body).toMatchObject({ replayed: true, fromOpenShift: false });
      } finally {
        await db.end({ timeout: 5 });
      }
    });

    it('els saldos coincideixen amb la suma dels moviments', async () => {
      const db = testSql();
      try {
        const bad = await db`SELECT wa.id FROM wallets wa LEFT JOIN movements m ON m.wallet_id = wa.id GROUP BY wa.id
          HAVING wa.paid_cents <> coalesce(sum(m.paid_delta_cents), 0) OR wa.promo_cents <> coalesce(sum(m.promo_delta_cents), 0)`;
        expect(bad).toHaveLength(0);
      } finally {
        await db.end({ timeout: 5 });
      }
    });
  });
});
