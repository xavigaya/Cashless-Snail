/**
 * Operacions amb resultat incert.
 *
 * Si el terminal no rep una resposta clara (sense xarxa o error 5xx), no sap si el servidor ha registrat
 * l'operació. En aquest cas es conserva l'identificador: en repetir-la, el servidor la reconeix i no la duplica.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isValidCode, topupSchema, type WristbandRef } from '@cashless/shared';
import { ApiRequestError } from './api';
import { wristbandKey } from './offline';
import { loadBlocked, saveBlocked } from './storage';

/**
 * Indica si, després d'aquest error, l'operació encara podria estar registrada.
 * Un rebuig només ho descarta si el servidor ha arribat a mirar l'identificador: un 401 o un 429
 * en un reintent no diuen res de l'intent anterior.
 */
export function isStillUncertain(error: unknown, wasUncertain: boolean): boolean {
  if (!(error instanceof ApiRequestError)) return true;
  if (error.isUncertain) return true;
  if (error.provesNotRecorded) return false;
  return wasUncertain || error.earlierAttemptLost;
}

export type ReadingKind = 'nfc' | 'code';
const readingKind = (ref: WristbandRef): ReadingKind => (ref.uid ? 'nfc' : 'code');

interface UncertainSale {
  id: string;
  cart: string;
  reading: ReadingKind;
}

/** Vendes incertes de la cistella actual, per polsera i contingut. */
export class SaleAttempts {
  private readonly uncertain = new Map<string, UncertainSale>();

  constructor(private readonly newId: () => string) {}

  /** Identificador per a aquesta venda: el de l'intent incert, si n'hi ha, o un de nou. */
  idFor(wristband: WristbandRef, cart: string): string {
    return this.uncertain.get(this.key(wristband, cart))?.id ?? this.newId();
  }

  /**
   * Si la cistella té una venda incerta feta amb l'altre tipus de lectura, retorna quin era.
   * El terminal no pot saber si un UID i un codi són la mateixa polsera: cobrar-la podria duplicar la venda.
   */
  needsSameReading(wristband: WristbandRef, cart: string): ReadingKind | null {
    if (this.uncertain.has(this.key(wristband, cart))) return null;
    const other = [...this.uncertain.values()].find((s) => s.cart === cart && s.reading !== readingKind(wristband));
    return other?.reading ?? null;
  }

  /** Anota l'error d'un intent. Retorna si el resultat és incert. */
  failed(wristband: WristbandRef, cart: string, id: string, error: unknown): boolean {
    const key = this.key(wristband, cart);
    const uncertain = isStillUncertain(error, this.uncertain.has(key));
    if (uncertain) this.uncertain.set(key, { id, cart, reading: readingKind(wristband) });
    else this.uncertain.delete(key);
    return uncertain;
  }

  /** La cistella s'ha buidat (amb «Esborra» o unitat per unitat) o ja s'ha cobrat: la propera venda és una altra. */
  clear(): void {
    this.uncertain.clear();
  }

  private key(wristband: WristbandRef, cart: string): string {
    return `${wristbandKey(wristband)}|${cart}`;
  }
}

/** Anul·lacions sense confirmar, per venda: identificador de l'operació i venda que s'anul·la. */
export type UncertainVoids<T> = Map<string, { id: string; sale: T }>;

/** Oblida les anul·lacions que el servidor ja mostra com a fetes. */
export function settleVoids<T>(recent: { id: string; voidedByMovementId: string | null }[], uncertain: UncertainVoids<T>): void {
  for (const m of recent) if (m.voidedByMovementId) uncertain.delete(m.id);
}

/** Últimes operacions, amb les anul·lacions sense confirmar que ja no hi surten al davant. */
export function withUncertainVoids<T extends { id: string }>(recent: T[], uncertain: UncertainVoids<T>): T[] {
  const listed = new Set(recent.map((m) => m.id));
  return [...[...uncertain.values()].map((u) => u.sale).filter((m) => !listed.has(m.id)), ...recent];
}

/** Recàrrega, activació o devolució enviada que encara no s'ha confirmat. */
export interface BoxOfficeOperation {
  id: string;
  terminalId: string;
  kind: 'topup' | 'activate' | 'refund';
  wristband: WristbandRef;
  /** Codi de la polsera, si se sap: permet reconèixer-la tant per NFC com per QR. */
  code: string | null;
  /** Import a cobrar o, en una devolució, efectiu a lliurar. */
  amountCents: number;
  /** Només en una devolució: saldo que surt de la polsera. La diferència és el cost. */
  paidCents?: number;
  method: 'cash' | 'card';
}

/** Per què una operació pendent només es pot descartar: el servidor l'ha rebutjada, o consta amb altres dades. */
export type Unrepeatable = 'rejected' | 'conflict';

const STORAGE_KEY = 'cashless.boxOffice.unconfirmed';

/** Comprova cada camp amb les mateixes regles que l'API. */
function isOperation(value: unknown): value is BoxOfficeOperation {
  const o = value as Partial<BoxOfficeOperation> | null;
  if (typeof o !== 'object' || o === null) return false;
  const { id, wristband, amountCents, method } = topupSchema.shape;
  const common =
    id.safeParse(o.id).success &&
    id.safeParse(o.terminalId).success &&
    wristband.safeParse(o.wristband).success &&
    method.safeParse(o.method).success;
  if (!common) return false;
  const knownCode = typeof o.code === 'string' && isValidCode(o.code);
  // Sense el codi, una recàrrega feta per NFC no es reconeixeria per QR. Només una polsera nova pot no tenir-ne.
  if (o.kind === 'topup') return knownCode && amountCents.safeParse(o.amountCents).success;
  if (o.kind === 'refund') {
    return knownCode && Number.isSafeInteger(o.amountCents) && o.amountCents! > 0 && Number.isSafeInteger(o.paidCents) && o.paidCents! >= o.amountCents!;
  }
  return o.kind === 'activate' && (knownCode || o.code === null) && Number.isSafeInteger(o.amountCents) && o.amountCents! >= 0;
}

/** Unes dades malmeses poden amagar una operació pendent: falla en lloc de donar-les per buides. */
function parseOperations(raw: string): BoxOfficeOperation[] {
  const list: unknown = JSON.parse(raw);
  if (!Array.isArray(list) || !list.every(isOperation)) throw new Error('Les operacions desades estan malmeses');
  return list;
}

/**
 * Operacions de taquilla sense confirmar. Es desen al dispositiu abans d'enviar-les,
 * perquè no es perdin si l'app es tanca a mig cobrament.
 */
export class UnconfirmedOperations {
  private items: BoxOfficeOperation[] = [];
  private loaded: Promise<void> | null = null;
  private blocked = new Map<string, Unrepeatable>();
  /** Els canvis es fan d'un en un: cada canvi parteix de l'estat que ha deixat l'anterior. */
  private lock: Promise<void> = Promise.resolve();

  /** Falla si les dades no es poden llegir o interpretar, i llavors no es pot operar; la crida següent ho torna a provar. */
  load(): Promise<void> {
    this.loaded ??= (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        // Només l'absència de dades vol dir que no hi ha res pendent.
        const items = raw === null ? [] : parseOperations(raw);
        if (items.length > 0) this.blocked = await loadBlocked();
        this.items = items;
      } catch (error) {
        this.loaded = null;
        throw error;
      }
    })();
    return this.loaded;
  }

  has(id: string): boolean {
    return this.items.some((o) => o.id === id);
  }

  find(terminalId: string, wristband: WristbandRef, code: string | null): BoxOfficeOperation | null {
    const key = wristbandKey(wristband);
    return (
      this.items.find(
        (o) =>
          o.terminalId === terminalId &&
          (wristbandKey(o.wristband) === key || (code !== null && (o.code === code || o.wristband.code === code))),
      ) ?? null
    );
  }

  /** Desa l'operació. Si falla, l'operació no s'ha d'enviar: no es podria reconèixer després d'un reinici. */
  add(operation: BoxOfficeOperation): Promise<void> {
    return this.mutate(async () => {
      if (this.has(operation.id)) return;
      const items = [...this.items, operation];
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(items));
      this.items = items;
    });
  }

  /** Treu una operació confirmada. */
  remove(id: string): Promise<void> {
    return this.mutate(async () => {
      this.items = this.items.filter((o) => o.id !== id);
      // Si no es pot esborrar, després d'un reinici es demanarà repetir-la, i el servidor no la duplicarà.
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(this.items)).catch(() => undefined);
    });
  }

  unrepeatable(id: string): Unrepeatable | null {
    return this.blocked.get(id) ?? null;
  }

  /**
   * Anota l'error d'un intent i, si el servidor l'ha rebutjat, treu l'operació. Retorna si el resultat és incert.
   * Si no es pot esborrar, continua pendent (després d'un reinici reapareixeria), però només per descartar-la.
   */
  async failed(id: string, error: unknown, wasUncertain: boolean): Promise<boolean> {
    const uncertain = isStillUncertain(error, wasUncertain);
    if (!uncertain) await this.discard(id).catch(() => this.block(id, 'rejected'));
    else if (error instanceof ApiRequestError && error.error.code === 'MOVEMENT_CONFLICT') await this.block(id, 'conflict');
    return uncertain;
  }

  private async block(id: string, reason: Unrepeatable): Promise<void> {
    this.blocked.set(id, reason);
    // Si tampoc no es pot desar aquí, el bloqueig dura fins que es tanqui l'app.
    await saveBlocked(this.blocked).catch(() => undefined);
  }

  /**
   * Treu una operació que potser no s'ha registrat (descartada o rebutjada). Falla i la conserva si no es pot desar:
   * si reaparegués després d'un reinici, repetir-la la registraria.
   */
  discard(id: string): Promise<void> {
    return this.mutate(async () => {
      const items = this.items.filter((o) => o.id !== id);
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(items));
      this.items = items;
      // Si no es pot esborrar l'anotació, no fa nosa: l'identificador no es torna a fer servir.
      if (this.blocked.delete(id)) await saveBlocked(this.blocked).catch(() => undefined);
    });
  }

  private mutate(change: () => Promise<void>): Promise<void> {
    const run = this.lock.then(async () => {
      await this.load();
      await change();
    });
    this.lock = run.catch(() => undefined);
    return run;
  }
}

export const unconfirmedOperations = new UnconfirmedOperations();
