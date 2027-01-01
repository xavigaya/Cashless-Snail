/**
 * Operacions amb resultat incert.
 *
 * Si el terminal no rep una resposta clara (sense xarxa o error 5xx), no sap si el servidor ha registrat
 * l'operació. En aquest cas es conserva l'identificador: en repetir-la, el servidor la reconeix i no la duplica.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { WristbandRef } from '@cashless/shared';
import { ApiRequestError } from './api';
import { wristbandKey } from './offline';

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

/** Identificadors de les vendes incertes de la cistella actual, per polsera i contingut. */
export class SaleAttempts {
  private readonly uncertain = new Map<string, string>();

  constructor(private readonly newId: () => string) {}

  /** Identificador per a aquesta venda: el de l'intent incert, si n'hi ha, o un de nou. */
  idFor(key: string): string {
    return this.uncertain.get(key) ?? this.newId();
  }

  /** Anota l'error d'un intent. Retorna si el resultat és incert. */
  failed(key: string, id: string, error: unknown): boolean {
    const uncertain = isStillUncertain(error, this.uncertain.has(key));
    if (uncertain) this.uncertain.set(key, id);
    else this.uncertain.delete(key);
    return uncertain;
  }

  /** La cistella ha canviat o ja s'ha cobrat: la propera venda és una altra. */
  clear(): void {
    this.uncertain.clear();
  }
}

/** Recàrrega o activació enviada que encara no s'ha confirmat. */
export interface BoxOfficeOperation {
  id: string;
  terminalId: string;
  kind: 'topup' | 'activate';
  wristband: WristbandRef;
  /** Codi de la polsera, si se sap: permet reconèixer-la tant per NFC com per QR. */
  code: string | null;
  amountCents: number;
  method: 'cash' | 'card';
}

const STORAGE_KEY = 'cashless.boxOffice.unconfirmed';

/**
 * Operacions de taquilla sense confirmar. Es desen al dispositiu abans d'enviar-les,
 * perquè no es perdin si l'app es tanca a mig cobrament.
 */
export class UnconfirmedOperations {
  private items: BoxOfficeOperation[] = [];
  private loaded: Promise<void> | null = null;
  private writes: Promise<void> = Promise.resolve();

  load(): Promise<void> {
    this.loaded ??= (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) this.items = JSON.parse(raw) as BoxOfficeOperation[];
      } catch {
        // Sense dades llegibles: es comença de nou.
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

  async add(operation: BoxOfficeOperation): Promise<void> {
    await this.load();
    if (this.has(operation.id)) return;
    this.items = [...this.items, operation];
    await this.persist();
  }

  async remove(id: string): Promise<void> {
    await this.load();
    this.items = this.items.filter((o) => o.id !== id);
    await this.persist();
  }

  private persist(): Promise<void> {
    // Les escriptures van en ordre. Si el dispositiu no pot desar, l'operació es conserva en memòria.
    this.writes = this.writes.then(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(this.items))).catch(() => undefined);
    return this.writes;
  }
}

export const unconfirmedOperations = new UnconfirmedOperations();
