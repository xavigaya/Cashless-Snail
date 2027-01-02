/**
 * Client de l'API per al terminal.
 * Cada operació porta un identificador generat aquí: si es perd la resposta i es reintenta,
 * el servidor no la duplica.
 */
import * as Crypto from 'expo-crypto';
import type {
  ActivationResult,
  ApiError,
  Balance,
  CashShift,
  OfflineSaleInput,
  Movement,
  OperationResult,
  ErrorCode,
  OperatorSession,
  PairResult,
  Product,
  RefundQuote,
  RefundResult,
  TerminalContext,
  WristbandRef,
} from '@cashless/shared';

const TIMEOUT_MS = 10_000;
const RETRIES = 2;
/** Espera total d'una venda, amb els reintents inclosos, abans de cobrar sense connexió. */
const SALE_WAIT_MS = 6_000;
/** La mateixa espera quan la venda anterior ja no ha rebut resposta: no cal fer esperar tota la cua. */
const SALE_WAIT_OFFLINE_MS = 2_000;
const SALES_PATH = '/tpv/sales';

/**
 * Errors que el llibre retorna després de mirar si l'identificador ja existeix. Cap altre no demostra que
 * l'operació no estigui registrada: MOVEMENT_CONFLICT vol dir el contrari, i un codi nou no se sap què vol dir.
 */
const LEDGER_REJECTIONS: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  'INSUFFICIENT_BALANCE',
  'WRISTBAND_BLOCKED',
  'WRISTBAND_NOT_FOUND',
  'WRISTBAND_NOT_ACTIVATED',
  'WRISTBAND_IN_DEBT',
  'EVENT_NOT_ACTIVE',
  'PRODUCT_UNAVAILABLE',
  'MAX_BALANCE_EXCEEDED',
  'ALREADY_ACTIVATED',
  'SHIFT_NOT_OPEN',
  'REFUNDS_NOT_OPEN',
  'NOTHING_TO_REFUND',
  'REFUND_CHANGED',
]);

export class ApiRequestError extends Error {
  constructor(
    readonly error: ApiError,
    /** Un intent anterior de la mateixa petició es va quedar sense resposta. */
    readonly earlierAttemptLost = false,
  ) {
    super(error.message);
  }

  /** No s'ha rebut cap resposta completa. */
  get isNetwork(): boolean {
    return this.error.statusCode === 0;
  }

  /** El servidor no està disponible: sense resposta, o el proveïdor respon 502, 503 o 504. */
  get isUnavailable(): boolean {
    return [0, 502, 503, 504].includes(this.error.statusCode);
  }

  /** No se sap si el servidor ha registrat l'operació. */
  get isUncertain(): boolean {
    return this.isNetwork || this.error.statusCode >= 500;
  }

  /** El llibre ha rebutjat l'operació després de comprovar que no estava registrada. */
  get provesNotRecorded(): boolean {
    return LEDGER_REJECTIONS.has(this.error.code);
  }
}

/** Espera, però acaba abans si s'esgota el temps total. */
const pause = (ms: number, deadline?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    deadline?.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    });
  });

export const newOperationId = (): string => Crypto.randomUUID();

function query(ref: WristbandRef): string {
  return ref.uid ? `uid=${encodeURIComponent(ref.uid)}` : `code=${encodeURIComponent(ref.code ?? '')}`;
}

export class TpvApi {
  operatorToken: string | null = null;

  /** L'última venda no ha rebut resposta i el servidor encara no ha tornat a respondre. */
  private saleUnanswered = false;
  private reachable = true;
  private readonly listeners = new Set<() => void>();
  /** Ordre de les peticions, per no fer cas d'una fallada antiga que arriba tard. */
  private started = 0;
  private answeredAt = 0;

  constructor(
    readonly apiUrl: string,
    private readonly terminalToken: string | null,
  ) {}

  static async pair(apiUrl: string, pairingCode: string, deviceName: string): Promise<PairResult> {
    return new TpvApi(apiUrl, null).request<PairResult>('POST', '/tpv/pair', { pairingCode, deviceName });
  }

  context() {
    return this.request<TerminalContext>('GET', '/tpv/context');
  }

  async login(operatorId: string, pin: string): Promise<OperatorSession> {
    const session = await this.request<OperatorSession>('POST', '/tpv/login', { operatorId, pin });
    this.operatorToken = session.token;
    return session;
  }

  logout(): void {
    this.operatorToken = null;
  }

  catalog() {
    return this.request<Product[]>('GET', '/tpv/catalog');
  }

  balance(ref: WristbandRef) {
    return this.request<Balance>('GET', `/tpv/balance?${query(ref)}`);
  }

  recent() {
    return this.request<Movement[]>('GET', '/tpv/recent');
  }

  /** Si l'última comunicació amb el servidor ha anat bé. */
  readonly isReachable = (): boolean => this.reachable;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** `canGoOffline`: si no es pot cobrar sense connexió, sempre s'espera el temps sencer. */
  async sale(id: string, wristband: WristbandRef, lines: { productId: string; quantity: number }[], canGoOffline = true): Promise<OperationResult> {
    const waitMs = canGoOffline && this.saleUnanswered ? SALE_WAIT_OFFLINE_MS : SALE_WAIT_MS;
    return this.request<OperationResult>('POST', SALES_PATH, { id, wristband, lines, clientCreatedAt: new Date().toISOString() }, true, waitMs);
  }

  topup(id: string, wristband: WristbandRef, amountCents: number, method: 'cash' | 'card') {
    return this.request<OperationResult>('POST', '/tpv/topups', { id, wristband, amountCents, method, clientCreatedAt: new Date().toISOString() }, true);
  }

  /** Què es retornaria ara, perquè la persona ho accepti abans. */
  refundQuote(ref: WristbandRef) {
    return this.request<RefundQuote>('GET', `/tpv/refund-quote?${query(ref)}`);
  }

  refund(id: string, wristband: WristbandRef, paidCents: number, feeCents: number) {
    return this.request<RefundResult>('POST', '/tpv/refunds', { id, wristband, paidCents, feeCents, clientCreatedAt: new Date().toISOString() }, true);
  }

  activate(id: string, wristband: WristbandRef, method: 'cash' | 'card') {
    return this.request<ActivationResult>('POST', '/tpv/activations', { id, wristband, method, clientCreatedAt: new Date().toISOString() }, true);
  }

  /** Envia una venda feta sense connexió. Només necessita el token del terminal. */
  offlineSale(sale: Omit<OfflineSaleInput, 'clientCreatedAt'> & { clientCreatedAt: string }) {
    return this.request<OperationResult>('POST', '/tpv/offline-sales', sale);
  }

  currentShift() {
    return this.request<CashShift | null>('GET', '/tpv/shift');
  }

  openShift(id: string, openingFloatCents: number) {
    return this.request<CashShift>('POST', '/tpv/shift/open', { id, openingFloatCents }, true);
  }

  closeShift(shiftId: string, declaredCashCents: number, note?: string) {
    return this.request<CashShift>('POST', `/tpv/shift/${shiftId}/close`, { declaredCashCents, note }, true);
  }

  void(id: string, movementId: string, reason: string) {
    return this.request<OperationResult>('POST', '/tpv/voids', { id, movementId, reason }, true);
  }

  /**
   * Fa la petició. Les operacions amb identificador propi (`retry`) es reintenten
   * si falla la xarxa, perquè el servidor garanteix que no es dupliquen.
   * Amb `totalMs`, tots els intents i les pauses comparteixen aquest temps.
   */
  private async request<T>(method: 'GET' | 'POST', path: string, body?: unknown, retry = false, totalMs?: number): Promise<T> {
    if (totalMs === undefined) return this.attempt<T>(method, path, body, retry);
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(), totalMs);
    try {
      return await this.attempt<T>(method, path, body, retry, deadline.signal);
    } finally {
      clearTimeout(timer);
    }
  }

  private async attempt<T>(method: 'GET' | 'POST', path: string, body: unknown, retry: boolean, deadline?: AbortSignal): Promise<T> {
    const attempts = retry ? RETRIES + 1 : 1;
    let lastError: ApiRequestError | null = null;
    for (let i = 0; i < attempts; i++) {
      try {
        return await this.once<T>(method, path, body, deadline);
      } catch (error) {
        if (!(error instanceof ApiRequestError)) throw error;
        if (!error.isNetwork) throw lastError ? new ApiRequestError(error.error, true) : error;
        lastError = error;
        if (i < attempts - 1 && !deadline?.aborted) await pause(400 * (i + 1), deadline);
        if (deadline?.aborted) break;
      }
    }
    throw lastError!;
  }

  /** Anota si el servidor ha respost. Un rebuig també és una resposta. */
  private track(path: string, order: number, answered: boolean): void {
    if (answered) {
      // Cap petició ja començada ara pot dir res de més nou que aquesta resposta.
      this.answeredAt = this.started;
      this.saleUnanswered = false;
    } else if (order <= this.answeredAt) return;
    else if (path === SALES_PATH) this.saleUnanswered = true;
    if (this.reachable === answered) return;
    this.reachable = answered;
    for (const listener of this.listeners) listener();
  }

  private async once<T>(method: 'GET' | 'POST', path: string, body?: unknown, deadline?: AbortSignal): Promise<T> {
    const order = ++this.started;
    try {
      const data = await this.send<T>(method, path, body, deadline);
      this.track(path, order, true);
      return data;
    } catch (error) {
      this.track(path, order, error instanceof ApiRequestError && !error.isUnavailable);
      throw error;
    }
  }

  private async send<T>(method: 'GET' | 'POST', path: string, body?: unknown, deadline?: AbortSignal): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.terminalToken) headers['X-Terminal-Token'] = this.terminalToken;
    if (this.operatorToken) headers.Authorization = `Bearer ${this.operatorToken}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let response: Response;
    let data: unknown;
    try {
      response = await fetch(`${this.apiUrl.replace(/\/$/, '')}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: deadline ?? controller.signal,
      });
      // Una resposta correcta amb el cos tallat és com no haver-la rebut. En un error, el cos és opcional.
      data = response.ok ? await response.json() : await response.json().catch(() => undefined);
    } catch {
      throw new ApiRequestError({ statusCode: 0, code: 'INTERNAL_ERROR', message: 'Sense connexió amb el servidor' });
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) {
      // L'estat és sempre el de la resposta: els errors del proveïdor no porten el nostre format.
      const body = data as Partial<ApiError> | null | undefined;
      const known = typeof body?.statusCode === 'number' ? (body as ApiError) : { code: 'INTERNAL_ERROR' as const, message: `Error ${response.status}` };
      throw new ApiRequestError({ ...known, statusCode: response.status });
    }
    return data as T;
  }
}
