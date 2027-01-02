/**
 * Llibre de moviments: l'única peça que modifica saldos.
 *
 * Regles:
 * - Cada operació es fa dins d'una transacció que bloqueja el saldo (SELECT ... FOR UPDATE).
 * - Cada operació escriu un o més moviments immutables i actualitza la còpia del saldo (wallets).
 * - L'identificador del moviment el genera el client: si una petició es repeteix
 *   (per exemple, perquè es va perdre la resposta), es retorna el resultat original sense duplicar-la.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  mergeLines,
  priceLines,
  splitDebit,
  splitDebitAllowingDebt,
  type ActivationInput,
  type ErrorCode,
  type OfflineSaleInput,
  type ActivationResult,
  type Balance,
  type MovementType,
  type OperationResult,
  type PaymentMethod,
  type RefundInput,
  type RefundQuote,
  type RefundResult,
  type SaleInput,
  type TopupInput,
  type VoidInput,
  type WristbandRef,
} from '@cashless/shared';
import { deriveUuid, generateWristbandCode, sha256, stableStringify } from '../common/crypto';
import { conflict, DomainError, forbidden, notFound, unprocessable } from '../common/errors';
import { isUniqueViolation, type Db, type Queryable, type Tx } from '../db/db';
import {
  cashShifts,
  events,
  movementLines,
  movements,
  products,
  wallets,
  wristbands,
  type EventRow,
  type WalletRow,
  type WristbandRow,
} from '../db/schema';
import { isActivatedInEvent, loadBalance, loadMovement, loadMovements, toBalance } from './views';

/** Qui fa l'operació i on. */
export interface OperationContext {
  event: EventRow;
  pointOfSaleId: string | null;
  vendorId: string | null;
  terminalId: string | null;
  operatorId: string | null;
  adminUserId: string | null;
  /** Torn de caixa obert de l'operador (taquilles). Si s'indica, ha de seguir obert. */
  shiftId?: string | null;
}

export interface VoidConstraints {
  allowedTypes: readonly MovementType[];
  /** Si s'indica, només es poden anul·lar moviments fets en aquest punt de venda. */
  pointOfSaleId?: string;
}

interface NewMovement {
  id: string;
  /** Hash de la petició original, per detectar reintents i conflictes. */
  requestHash: string;
  type: MovementType;
  paymentMethod: PaymentMethod;
  amountCents: number;
  paidDeltaCents?: number;
  promoDeltaCents?: number;
  depositDeltaCents?: number;
  reversesMovementId?: string;
  reason?: string;
  vendorId?: string | null;
  pointOfSaleId?: string | null;
  clientCreatedAt?: Date;
  offline?: boolean;
  offlineIssues?: ErrorCode[];
  /** Per defecte, el torn del context. */
  shiftId?: string | null;
}

export class LedgerService {
  constructor(private readonly db: Db) {}

  // ---------------------------------------------------------------
  // Consultes
  // ---------------------------------------------------------------

  async findWristband(db: Queryable, ref: WristbandRef): Promise<WristbandRow | null> {
    const condition = ref.uid !== undefined ? eq(wristbands.uid, ref.uid) : eq(wristbands.code, ref.code!);
    const [row] = await db.select().from(wristbands).where(condition).limit(1);
    return row ?? null;
  }

  async balance(event: { id: string; organizationId: string }, ref: WristbandRef): Promise<Balance> {
    const wristband = await this.findWristband(this.db, ref);
    if (!wristband) throw new DomainError('WRISTBAND_NOT_FOUND', 'Polsera no registrada', 404);
    return loadBalance(this.db, wristband, event);
  }

  // ---------------------------------------------------------------
  // Venda
  // ---------------------------------------------------------------

  async sale(ctx: OperationContext, input: SaleInput): Promise<OperationResult> {
    const lines = mergeLines(input.lines).sort((a, b) => (a.productId < b.productId ? -1 : 1));
    const requestHash = this.hash({ type: 'sale', eventId: ctx.event.id, wristband: input.wristband, lines });

    return this.idempotent(input.id, requestHash, (tx) => this.replaySingle(tx, input.id, ctx), async (tx) => {
      this.assertEventActive(ctx.event);
      if (!ctx.vendorId) throw forbidden('Aquest punt de venda no pot vendre productes');
      const wristband = await this.requireActiveWristband(tx, input.wristband);

      const productRows = await tx
        .select()
        .from(products)
        .where(
          and(
            inArray(
              products.id,
              lines.map((l) => l.productId),
            ),
            eq(products.eventId, ctx.event.id),
            eq(products.vendorId, ctx.vendorId),
            eq(products.active, true),
          ),
        );
      const productById = new Map(productRows.map((p) => [p.id, p]));
      const missing = lines.filter((l) => !productById.has(l.productId)).map((l) => l.productId);
      if (missing.length > 0) {
        throw unprocessable('PRODUCT_UNAVAILABLE', 'Algun producte no està disponible en aquest punt de venda', { productIds: missing });
      }

      const priced = priceLines(
        lines.map((l) => {
          const p = productById.get(l.productId)!;
          return { productId: p.id, name: p.name, quantity: l.quantity, unitPriceCents: p.priceCents, vatRateBps: p.vatRateBps };
        }),
      );

      const wallet = await this.lockWallet(tx, wristband.id, ctx.event.organizationId, false);
      this.assertWalletActive(wallet);
      await this.assertActivated(tx, wallet, ctx.event);
      if (wallet && wallet.paidCents < 0) {
        throw unprocessable('WRISTBAND_IN_DEBT', 'La polsera té un deute d’una venda sense connexió: cal recarregar-la a la taquilla', {
          debtCents: -wallet.paidCents,
        });
      }
      const split = splitDebit(priced.totalCents, wallet?.promoCents ?? 0, wallet?.paidCents ?? 0);
      if (!wallet || !split) {
        throw unprocessable('INSUFFICIENT_BALANCE', 'Saldo insuficient', {
          totalCents: priced.totalCents,
          availableCents: (wallet?.paidCents ?? 0) + (wallet?.promoCents ?? 0),
        });
      }

      const updated = await this.applyDeltas(tx, wallet, { paid: -split.paidCents, promo: -split.promoCents });
      await this.insertMovement(tx, ctx, wallet, {
        id: input.id,
        requestHash,
        type: 'sale',
        paymentMethod: 'wallet',
        amountCents: priced.totalCents,
        paidDeltaCents: -split.paidCents,
        promoDeltaCents: -split.promoCents,
        clientCreatedAt: input.clientCreatedAt,
      });
      await tx.insert(movementLines).values(priced.lines.map((l) => ({ movementId: input.id, ...l })));

      return { movement: await loadMovement(tx, input.id), balance: toBalance(wristband, updated, true), replayed: false };
    });
  }

  // ---------------------------------------------------------------
  // Venda feta sense connexió
  // ---------------------------------------------------------------

  /**
   * Registra una venda que el terminal ja va cobrar sense connexió. El producte ja s'ha lliurat,
   * així que no es rebutja per saldo, bloqueig o activació: es registra amb el preu cobrat,
   * el saldo pot quedar negatiu (deute) i s'anoten les incidències perquè l'organització les revisi.
   * Només es rebutja si els productes no són d'aquest punt de venda (dades incorrectes).
   */
  async offlineSale(ctx: OperationContext, input: OfflineSaleInput, extraIssues: ErrorCode[] = []): Promise<OperationResult> {
    const lines = mergeLines(input.lines).sort((a, b) => (a.productId < b.productId ? -1 : 1));
    // El mateix hash que una venda amb connexió: si la venda sí que va arribar al servidor
    // (però el terminal no en va rebre la resposta), la sincronització en retorna el resultat.
    const requestHash = this.hash({
      type: 'sale',
      eventId: ctx.event.id,
      wristband: input.wristband,
      lines: lines.map((l) => ({ productId: l.productId, quantity: l.quantity })),
    });

    return this.idempotent(input.id, requestHash, (tx) => this.replaySingle(tx, input.id, ctx), async (tx) => {
      if (!ctx.vendorId) throw forbidden('Aquest punt de venda no pot vendre productes');
      const issues = new Set<ErrorCode>(extraIssues);
      if (ctx.event.status !== 'active') issues.add('EVENT_NOT_ACTIVE');

      const productRows = await tx
        .select()
        .from(products)
        .where(
          and(
            inArray(
              products.id,
              lines.map((l) => l.productId),
            ),
            eq(products.eventId, ctx.event.id),
          ),
        );
      const productById = new Map(productRows.map((p) => [p.id, p]));
      const missing = lines.filter((l) => !productById.has(l.productId)).map((l) => l.productId);
      if (missing.length > 0) {
        throw unprocessable('PRODUCT_UNAVAILABLE', 'Algun producte no és d’aquest esdeveniment', { productIds: missing });
      }
      const priced = priceLines(
        lines.map((l) => {
          const p = productById.get(l.productId)!;
          // Un producte desactivat o passat a un altre venedor mentre el terminal no tenia xarxa: es registra igualment.
          if (!p.active || p.vendorId !== ctx.vendorId) issues.add('PRODUCT_UNAVAILABLE');
          if (p.priceCents !== l.unitPriceCents) issues.add('PRICE_CHANGED');
          return { productId: p.id, name: p.name, quantity: l.quantity, unitPriceCents: l.unitPriceCents, vatRateBps: p.vatRateBps };
        }),
      );
      // Per sobre del límit no s'accepta: el terminal ja ho impedeix, així que només ho faria un terminal defectuós o manipulat.
      if (priced.totalCents > ctx.event.offlineSaleLimitCents) {
        throw unprocessable('OVER_OFFLINE_LIMIT', 'La venda supera el límit sense connexió de l’esdeveniment', {
          totalCents: priced.totalCents,
          limitCents: ctx.event.offlineSaleLimitCents,
        });
      }

      if (!(await this.findWristband(tx, input.wristband))) issues.add('WRISTBAND_NOT_FOUND');
      const wristband = await this.findOrCreateWristband(tx, input.wristband);
      if (wristband.status !== 'active') issues.add('WRISTBAND_BLOCKED');
      const wallet = (await this.lockWallet(tx, wristband.id, ctx.event.organizationId, true))!;
      if (wallet.status !== 'active') issues.add('WRISTBAND_BLOCKED');
      if (!(await isActivatedInEvent(tx, wallet.id, ctx.event.id))) issues.add('WRISTBAND_NOT_ACTIVATED');
      if (wallet.paidCents < 0) issues.add('WRISTBAND_IN_DEBT');

      const split = splitDebitAllowingDebt(priced.totalCents, wallet.promoCents);
      if (wallet.paidCents < split.paidCents) issues.add('INSUFFICIENT_BALANCE');

      const updated = await this.applyDeltas(tx, wallet, { paid: -split.paidCents, promo: -split.promoCents });
      await this.insertMovement(tx, ctx, wallet, {
        id: input.id,
        requestHash,
        type: 'sale',
        paymentMethod: 'wallet',
        amountCents: priced.totalCents,
        paidDeltaCents: -split.paidCents,
        promoDeltaCents: -split.promoCents,
        clientCreatedAt: input.clientCreatedAt,
        offline: true,
        offlineIssues: [...issues].sort(),
      });
      await tx.insert(movementLines).values(priced.lines.map((l) => ({ movementId: input.id, ...l })));

      return {
        movement: await loadMovement(tx, input.id),
        balance: toBalance(wristband, updated, !issues.has('WRISTBAND_NOT_ACTIVATED')),
        replayed: false,
      };
    });
  }

  // ---------------------------------------------------------------
  // Recàrrega
  // ---------------------------------------------------------------

  async topup(ctx: OperationContext, input: TopupInput): Promise<OperationResult> {
    const requestHash = this.hash({
      type: 'topup',
      eventId: ctx.event.id,
      wristband: input.wristband,
      amountCents: input.amountCents,
      method: input.method,
    });

    return this.idempotent(input.id, requestHash, (tx) => this.replaySingle(tx, input.id, ctx), async (tx) => {
      this.assertEventActive(ctx.event);
      await this.assertShiftOpen(tx, ctx);
      const wristband = await this.requireActiveWristband(tx, input.wristband);
      const wallet = (await this.lockWallet(tx, wristband.id, ctx.event.organizationId, true))!;
      this.assertWalletActive(wallet);
      await this.assertActivated(tx, wallet, ctx.event);

      const resulting = wallet.paidCents + wallet.promoCents + input.amountCents;
      if (resulting > ctx.event.maxBalanceCents) {
        throw unprocessable('MAX_BALANCE_EXCEEDED', 'Se superaria el saldo màxim permès per polsera', {
          maxBalanceCents: ctx.event.maxBalanceCents,
          currentCents: wallet.paidCents + wallet.promoCents,
        });
      }

      const updated = await this.applyDeltas(tx, wallet, { paid: input.amountCents });
      await this.insertMovement(tx, ctx, wallet, {
        id: input.id,
        requestHash,
        type: 'topup',
        paymentMethod: input.method,
        amountCents: input.amountCents,
        paidDeltaCents: input.amountCents,
        vendorId: null,
        clientCreatedAt: input.clientCreatedAt,
      });

      return { movement: await loadMovement(tx, input.id), balance: toBalance(wristband, updated, true), replayed: false };
    });
  }

  // ---------------------------------------------------------------
  // Devolució del saldo
  // ---------------------------------------------------------------

  async refundQuote(event: EventRow, ref: WristbandRef): Promise<RefundQuote> {
    this.assertRefundsOpen(event);
    const wristband = await this.requireActiveWristband(this.db, ref);
    const [wallet] = await this.db
      .select()
      .from(wallets)
      .where(and(eq(wallets.wristbandId, wristband.id), eq(wallets.organizationId, event.organizationId)))
      .limit(1);
    this.assertWalletActive(wallet ?? null);
    await this.assertActivated(this.db, wallet ?? null, event);
    const amountCents = this.refundableCents(event, wallet!);
    return { balance: toBalance(wristband, wallet!, true), paidCents: wallet!.paidCents, feeCents: event.refundFeeCents, amountCents };
  }

  /** Retorna en efectiu tot el saldo pagat, menys el cost de gestió. El saldo regal no es toca. */
  async refund(ctx: OperationContext, input: RefundInput): Promise<RefundResult> {
    const requestHash = this.hash({
      type: 'refund',
      eventId: ctx.event.id,
      wristband: input.wristband,
      paidCents: input.paidCents,
      feeCents: input.feeCents,
    });
    const replay = async (tx: Tx): Promise<RefundResult> => {
      // El bloqueig espera un tancament en curs: no s'ha de lliurar res d'un calaix que ja s'ha comptat.
      const [original] = await tx
        .select({ shiftId: cashShifts.id, closedAt: cashShifts.closedAt })
        .from(movements)
        .innerJoin(cashShifts, eq(cashShifts.id, movements.shiftId))
        .where(eq(movements.id, input.id))
        .for('share', { of: cashShifts });
      const fromOpenShift = original !== undefined && original.shiftId === ctx.shiftId && !original.closedAt;
      return { ...(await this.replaySingle(tx, input.id, ctx)), fromOpenShift };
    };

    return this.idempotent(input.id, requestHash, replay, async (tx) => {
      await this.assertShiftOpen(tx, ctx);
      const wristband = await this.requireActiveWristband(tx, input.wristband);
      const wallet = await this.lockWallet(tx, wristband.id, ctx.event.organizationId, false);
      this.assertWalletActive(wallet);
      await this.assertActivated(tx, wallet, ctx.event);

      // Les condicions es llegeixen amb el saldo ja bloquejat: poden haver canviat mentre s'esperava.
      const [event] = await tx.select().from(events).where(eq(events.id, ctx.event.id)).for('share');
      this.assertRefundsOpen(event!);
      const amountCents = this.refundableCents(event!, wallet!);
      const { paidCents } = wallet!;
      const feeCents = event!.refundFeeCents;
      if (input.paidCents !== paidCents || input.feeCents !== feeCents) {
        throw unprocessable('REFUND_CHANGED', 'El saldo o el cost de la devolució han canviat', { paidCents, feeCents });
      }

      const updated = await this.applyDeltas(tx, wallet!, { paid: -paidCents });
      await this.insertMovement(tx, ctx, wallet!, {
        id: input.id,
        requestHash,
        type: 'refund',
        paymentMethod: 'cash',
        // La diferència entre el saldo que surt i l'efectiu lliurat és el cost de gestió.
        amountCents,
        paidDeltaCents: -paidCents,
        vendorId: null,
        clientCreatedAt: input.clientCreatedAt,
      });

      return { movement: await loadMovement(tx, input.id), balance: toBalance(wristband, updated, true), replayed: false, fromOpenShift: true };
    });
  }

  // ---------------------------------------------------------------
  // Activació de polsera (preu i fiança)
  // ---------------------------------------------------------------

  async activate(ctx: OperationContext, input: ActivationInput): Promise<ActivationResult> {
    const depositId = deriveUuid(input.id, 'deposit');
    const requestHash = this.hash({ type: 'activation', eventId: ctx.event.id, wristband: input.wristband, method: input.method });

    const replay = async (tx: Tx): Promise<ActivationResult> => {
      const found = await loadMovements(tx, [input.id, depositId]);
      const wristband = await this.wristbandOf(tx, found[0]!.wristbandId!);
      return { movements: found, balance: await loadBalance(tx, wristband, ctx.event), replayed: true };
    };

    return this.idempotent(input.id, requestHash, replay, async (tx) => {
      this.assertEventActive(ctx.event);
      await this.assertShiftOpen(tx, ctx);
      const wristband = await this.findOrCreateWristband(tx, input.wristband);
      if (wristband.status !== 'active') {
        throw unprocessable('WRISTBAND_BLOCKED', 'Aquesta polsera està bloquejada');
      }
      let wallet = (await this.lockWallet(tx, wristband.id, ctx.event.organizationId, true))!;
      this.assertWalletActive(wallet);

      const [already] = await tx
        .select({ id: movements.id })
        .from(movements)
        .where(and(eq(movements.walletId, wallet.id), eq(movements.eventId, ctx.event.id), eq(movements.type, 'wristband_fee')))
        .limit(1);
      if (already) throw unprocessable('ALREADY_ACTIVATED', 'Aquesta polsera ja està activada en aquest esdeveniment');

      const price = ctx.event.wristbandPriceCents;
      const deposit = ctx.event.wristbandDepositCents;
      await this.insertMovement(tx, ctx, wallet, {
        id: input.id,
        requestHash,
        type: 'wristband_fee',
        paymentMethod: price > 0 ? input.method : 'none',
        amountCents: price,
        vendorId: null,
        clientCreatedAt: input.clientCreatedAt,
      });
      const ids = [input.id];
      if (deposit > 0) {
        wallet = await this.applyDeltas(tx, wallet, { deposit });
        await this.insertMovement(tx, ctx, wallet, {
          id: depositId,
          requestHash,
          type: 'deposit',
          paymentMethod: input.method,
          amountCents: deposit,
          depositDeltaCents: deposit,
          vendorId: null,
          clientCreatedAt: input.clientCreatedAt,
        });
        ids.push(depositId);
      }

      return { movements: await loadMovements(tx, ids), balance: toBalance(wristband, wallet, true), replayed: false };
    });
  }

  // ---------------------------------------------------------------
  // Anul·lació (moviment invers)
  // ---------------------------------------------------------------

  async void(ctx: OperationContext, input: VoidInput, constraints: VoidConstraints): Promise<OperationResult> {
    const requestHash = this.hash({ type: 'void', eventId: ctx.event.id, movementId: input.movementId });

    return this.idempotent(input.id, requestHash, (tx) => this.replaySingle(tx, input.id, ctx), async (tx) => {
      const [target] = await tx.select().from(movements).where(eq(movements.id, input.movementId)).limit(1);
      if (!target || target.eventId !== ctx.event.id) throw notFound('Moviment');
      if (!constraints.allowedTypes.includes(target.type) || !target.walletId) {
        throw unprocessable('NOT_VOIDABLE', 'Aquest tipus de moviment no es pot anul·lar');
      }
      if (constraints.pointOfSaleId && target.pointOfSaleId !== constraints.pointOfSaleId) {
        throw forbidden('Només pots anul·lar moviments del teu punt de venda');
      }
      const [existingVoid] = await tx
        .select({ id: movements.id })
        .from(movements)
        .where(eq(movements.reversesMovementId, target.id))
        .limit(1);
      if (existingVoid) throw conflict('ALREADY_VOIDED', 'Aquest moviment ja està anul·lat');

      const [wallet] = await tx.select().from(wallets).where(eq(wallets.id, target.walletId)).for('update');
      const deltas = { paid: -target.paidDeltaCents, promo: -target.promoDeltaCents, deposit: -target.depositDeltaCents };
      // Només es comprova el que disminueix: anul·lar una venda d'una polsera amb deute sempre és possible.
      const goesNegative = (current: number, delta: number) => delta < 0 && current + delta < 0;
      if (goesNegative(wallet!.paidCents, deltas.paid) || goesNegative(wallet!.promoCents, deltas.promo) || goesNegative(wallet!.depositCents, deltas.deposit)) {
        throw unprocessable('INSUFFICIENT_BALANCE', 'No hi ha prou saldo per anul·lar aquest moviment: ja s’ha gastat');
      }

      // L'anul·lació d'un cobrament de taquilla compta en el mateix torn de caixa, si encara és obert
      // (els diners surten d'aquell calaix). Si el torn ja és tancat, queda fora dels torns.
      let shiftId: string | null = null;
      if (target.shiftId) {
        const [shift] = await tx.select({ closedAt: cashShifts.closedAt }).from(cashShifts).where(eq(cashShifts.id, target.shiftId)).for('share');
        if (shift && !shift.closedAt) shiftId = target.shiftId;
      }

      const updated = await this.applyDeltas(tx, wallet!, deltas);
      await this.insertMovement(tx, ctx, wallet!, {
        id: input.id,
        requestHash,
        shiftId,
        type: 'void',
        paymentMethod: target.paymentMethod,
        amountCents: target.amountCents,
        paidDeltaCents: deltas.paid,
        promoDeltaCents: deltas.promo,
        depositDeltaCents: deltas.deposit,
        reversesMovementId: target.id,
        reason: input.reason,
        vendorId: target.vendorId,
        pointOfSaleId: target.pointOfSaleId,
      });
      const wristband = await this.wristbandOf(tx, wallet!.wristbandId);
      return {
        movement: await loadMovement(tx, input.id),
        balance: toBalance(wristband, updated, await isActivatedInEvent(tx, updated.id, ctx.event.id)),
        replayed: false,
      };
    });
  }

  // ---------------------------------------------------------------
  // Peces internes
  // ---------------------------------------------------------------

  private hash(value: unknown): string {
    return sha256(stableStringify(value));
  }

  /**
   * Executa una operació una sola vegada per identificador de moviment.
   * Si el moviment ja existeix amb la mateixa petició, en retorna el resultat; si la petició és diferent, és un conflicte.
   */
  private async idempotent<T>(
    id: string,
    requestHash: string,
    replay: (tx: Tx) => Promise<T>,
    perform: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    const attempt = () =>
      this.db.transaction(async (tx) => {
        // Serialitza les peticions amb el mateix identificador: un duplicat que arriba mentre
        // l'original encara s'està processant espera i després en retorna el resultat.
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))`);
        const [existing] = await tx
          .select({ requestHash: movements.requestHash })
          .from(movements)
          .where(eq(movements.id, id))
          .limit(1);
        if (existing) {
          if (existing.requestHash !== requestHash) {
            throw conflict('MOVEMENT_CONFLICT', 'Aquest identificador ja s’ha fet servir per a una operació diferent');
          }
          return replay(tx);
        }
        return perform(tx);
      });

    try {
      return await attempt();
    } catch (error) {
      // Xarxa de seguretat: si tot i el bloqueig el moviment ja existia, el reintent en retorna el resultat.
      if (isUniqueViolation(error, 'movements_pkey')) {
        try {
          return await attempt();
        } catch (retryError) {
          throw this.mapUniqueViolation(retryError);
        }
      }
      throw this.mapUniqueViolation(error);
    }
  }

  private mapUniqueViolation(error: unknown): unknown {
    if (isUniqueViolation(error, 'movements_reverses_movement_id_key')) {
      return conflict('ALREADY_VOIDED', 'Aquest moviment ja està anul·lat');
    }
    return error;
  }

  /** Per recarregar o comprar, la polsera s'ha d'haver activat (preu pagat) en aquest esdeveniment. */
  private async assertActivated(db: Queryable, wallet: WalletRow | null, event: EventRow): Promise<void> {
    if (!wallet || !(await isActivatedInEvent(db, wallet.id, event.id))) {
      throw unprocessable('WRISTBAND_NOT_ACTIVATED', 'La polsera no està activada en aquest esdeveniment: cal activar-la a la taquilla');
    }
  }

  /** El saldo d'una polsera es pot bloquejar per a una entitat sense afectar-ne les altres. */
  private assertWalletActive(wallet: WalletRow | null): void {
    if (wallet && wallet.status !== 'active') {
      throw unprocessable('WRISTBAND_BLOCKED', 'Aquesta polsera està bloquejada per a aquesta entitat');
    }
  }

  private async replaySingle(tx: Tx, id: string, ctx: OperationContext): Promise<OperationResult> {
    const movement = await loadMovement(tx, id);
    const wristband = await this.wristbandOf(tx, movement.wristbandId!);
    return { movement, balance: await loadBalance(tx, wristband, ctx.event), replayed: true };
  }

  /** Les operacions de caixa s'han de fer dins d'un torn obert. El bloqueig evita tancar el torn a mitja operació. */
  private async assertShiftOpen(tx: Tx, ctx: OperationContext): Promise<void> {
    if (ctx.shiftId === undefined) return;
    const [shift] = ctx.shiftId
      ? await tx
          .select({ closedAt: cashShifts.closedAt })
          .from(cashShifts)
          .where(eq(cashShifts.id, ctx.shiftId))
          .for('share')
      : [];
    if (!shift || shift.closedAt) {
      throw unprocessable('SHIFT_NOT_OPEN', 'Cal obrir la caixa abans de cobrar');
    }
  }

  private assertEventActive(event: EventRow): void {
    if (event.status !== 'active') {
      throw unprocessable('EVENT_NOT_ACTIVE', 'L’esdeveniment no està actiu');
    }
  }

  /** Amb l'esdeveniment tancat també es retorna: així es poden aturar les vendes i continuar amb les devolucions. */
  private assertRefundsOpen(event: EventRow): void {
    if (event.status === 'draft') throw unprocessable('EVENT_NOT_ACTIVE', 'L’esdeveniment encara no està actiu');
    const { refundsFrom: from, refundsUntil: until } = event;
    if (!from || !until) throw unprocessable('REFUNDS_NOT_OPEN', 'Aquest esdeveniment no té devolucions de saldo');
    const now = new Date();
    if (now < from || now >= until) {
      const date = (d: Date) => d.toLocaleString('ca-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
      throw unprocessable('REFUNDS_NOT_OPEN', `El saldo es retorna del ${date(from)} al ${date(until)}`);
    }
  }

  /** Efectiu a lliurar. Falla si el saldo pagat no supera el cost. */
  private refundableCents(event: EventRow, wallet: WalletRow): number {
    const amountCents = wallet.paidCents - event.refundFeeCents;
    if (amountCents <= 0) {
      throw unprocessable('NOTHING_TO_REFUND', 'No hi ha prou saldo per retornar', { paidCents: wallet.paidCents, feeCents: event.refundFeeCents });
    }
    return amountCents;
  }

  private async requireActiveWristband(db: Queryable, ref: WristbandRef): Promise<WristbandRow> {
    const wristband = await this.findWristband(db, ref);
    if (!wristband) throw new DomainError('WRISTBAND_NOT_FOUND', 'Polsera no registrada: cal activar-la a la taquilla', 404);
    if (wristband.status !== 'active') throw unprocessable('WRISTBAND_BLOCKED', 'Aquesta polsera està bloquejada');
    return wristband;
  }

  private async wristbandOf(tx: Tx, id: string): Promise<WristbandRow> {
    const [row] = await tx.select().from(wristbands).where(eq(wristbands.id, id)).limit(1);
    return row!;
  }

  private async findOrCreateWristband(tx: Tx, ref: WristbandRef): Promise<WristbandRow> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const existing = await this.findWristband(tx, ref);
      if (existing) return existing;
      const values = ref.uid !== undefined ? { uid: ref.uid, code: generateWristbandCode() } : { uid: null, code: ref.code! };
      // ON CONFLICT DO NOTHING cobreix tant l'UID com el codi (si el codi generat ja existís, es reintenta).
      await tx.insert(wristbands).values(values).onConflictDoNothing();
    }
    throw new Error('No s’ha pogut registrar la polsera');
  }

  /** Bloqueja el saldo de la polsera per a aquesta entitat. Si `create`, el crea si no existeix. */
  private async lockWallet(tx: Tx, wristbandId: string, organizationId: string, create: boolean): Promise<WalletRow | null> {
    if (create) {
      await tx.insert(wallets).values({ wristbandId, organizationId }).onConflictDoNothing();
    }
    const [wallet] = await tx
      .select()
      .from(wallets)
      .where(and(eq(wallets.wristbandId, wristbandId), eq(wallets.organizationId, organizationId)))
      .for('update');
    return wallet ?? null;
  }

  private async applyDeltas(tx: Tx, wallet: WalletRow, d: { paid?: number; promo?: number; deposit?: number }): Promise<WalletRow> {
    const [updated] = await tx
      .update(wallets)
      .set({
        paidCents: sql`${wallets.paidCents} + ${d.paid ?? 0}`,
        promoCents: sql`${wallets.promoCents} + ${d.promo ?? 0}`,
        depositCents: sql`${wallets.depositCents} + ${d.deposit ?? 0}`,
        updatedAt: new Date(),
      })
      .where(eq(wallets.id, wallet.id))
      .returning();
    return updated!;
  }

  private async insertMovement(tx: Tx, ctx: OperationContext, wallet: WalletRow, m: NewMovement): Promise<void> {
    await tx.insert(movements).values({
      id: m.id,
      eventId: ctx.event.id,
      organizationId: ctx.event.organizationId,
      walletId: wallet.id,
      wristbandId: wallet.wristbandId,
      type: m.type,
      paymentMethod: m.paymentMethod,
      amountCents: m.amountCents,
      paidDeltaCents: m.paidDeltaCents ?? 0,
      promoDeltaCents: m.promoDeltaCents ?? 0,
      depositDeltaCents: m.depositDeltaCents ?? 0,
      vendorId: m.vendorId === undefined ? ctx.vendorId : m.vendorId,
      pointOfSaleId: m.pointOfSaleId === undefined ? ctx.pointOfSaleId : m.pointOfSaleId,
      terminalId: ctx.terminalId,
      operatorId: ctx.operatorId,
      adminUserId: ctx.adminUserId,
      reversesMovementId: m.reversesMovementId ?? null,
      reason: m.reason ?? null,
      requestHash: m.requestHash,
      clientCreatedAt: m.clientCreatedAt ?? null,
      offline: m.offline ?? false,
      offlineIssues: m.offlineIssues ?? [],
      shiftId: m.shiftId !== undefined ? m.shiftId : (ctx.shiftId ?? null),
    });
  }
}
