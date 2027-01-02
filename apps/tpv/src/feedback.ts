/** Converteix errors de l'API en missatges clars per a la pantalla de resultat. */
import { formatEuros, type Movement, type RefundResult } from '@cashless/shared';
import { ApiRequestError } from './api';
import { isStillUncertain, type BoxOfficeOperation, type ReadingKind, type Unrepeatable } from './attempts';
import type { ResultState } from './components';

export const METHOD_LABELS = { cash: 'efectiu', card: 'targeta' } as const;

/** Els avisos i els errors s'han de llegir: només es tanca sol un resultat correcte sense avís. */
export const closesAlone = (result: ResultState): boolean => result.ok && !result.warn && !result.stays;

export const VOID_UNCERTAIN_TEXT = 'Sense confirmar: no sabem si s’ha anul·lat. Torna-ho a provar: els diners no es retornaran dues vegades.';

/** Resultat d'una anul·lació que ha fallat. `done`: el servidor ja la tenia registrada. */
export function voidFailure(
  error: unknown,
  sale: Pick<Movement, 'amountCents'>,
  wasUncertain: boolean,
): { done: ResultState; uncertain: false } | { done: null; uncertain: boolean; message: string } {
  if (error instanceof ApiRequestError && error.error.code === 'ALREADY_VOIDED') {
    return { done: { ok: true, title: 'Venda anul·lada', detail: `Ja constava anul·lada: els ${formatEuros(sale.amountCents)} s’han retornat una sola vegada.` }, uncertain: false };
  }
  if (isStillUncertain(error, wasUncertain)) {
    return { done: null, uncertain: true, message: VOID_UNCERTAIN_TEXT };
  }
  return { done: null, uncertain: false, message: error instanceof Error ? error.message : 'No s’ha pogut anul·lar' };
}

const PENDING_TEXT: Record<'charge' | 'refund', Record<'uncertain' | Unrepeatable, string>> = {
  charge: {
    uncertain: 'sense confirmar. Repeteix-la: si ja s’havia registrat, no es duplicarà.',
    rejected: 'rebutjada. No cobris res. El mòbil no l’ha pogut esborrar: descarta-la per continuar.',
    conflict: 'que ja consta al servidor amb altres dades. No tornis a cobrar i no la descartis fins que el responsable n’hagi mirat els moviments.',
  },
  refund: {
    uncertain: 'sense confirmar. Encara no lliuris diners. Repeteix-la: si ja s’havia registrat, no es duplicarà.',
    rejected: 'rebutjada. No lliuris diners. El mòbil no l’ha pogut esborrar: descarta-la per continuar.',
    conflict: 'que ja consta al servidor amb altres dades. No lliuris diners i no la descartis fins que el responsable n’hagi mirat els moviments.',
  },
};

/** Estat d'una operació pendent, a continuació del tipus i l'import. */
export const pendingText = (kind: BoxOfficeOperation['kind'], state: 'uncertain' | Unrepeatable): string =>
  PENDING_TEXT[kind === 'refund' ? 'refund' : 'charge'][state];

export const discardText = (kind: BoxOfficeOperation['kind']): string =>
  kind === 'refund'
    ? 'Pot ser que ja estigui registrada. Si després la polsera surt amb el saldo a zero, avisa el responsable abans de lliurar diners. Vols descartar-la?'
    : 'Pot ser que ja estigui registrada. Mira el saldo de la polsera abans de tornar a cobrar. Vols descartar-la?';

/**
 * Devolució confirmada: es lliura l'import que ha registrat el servidor. Entre l'intent perdut i la repetició,
 * però, es pot haver anul·lat o tancat la caixa d'on havien de sortir els diners.
 */
export function refundResult(
  { movement, fromOpenShift }: { movement: Pick<Movement, 'amountCents' | 'voidedByMovementId'> } & Pick<RefundResult, 'fromOpenShift'>,
  alreadyRecorded: boolean,
): ResultState {
  if (movement.voidedByMovementId) {
    return { ok: false, title: 'Devolució anul·lada', detail: 'No lliuris diners: s’havia registrat, però s’ha anul·lat i el saldo ha tornat a la polsera.' };
  }
  if (!fromOpenShift) {
    return {
      ok: false,
      title: 'És d’una altra caixa',
      detail: `Ja s’havia registrat en una caixa que no és la que tens oberta. No lliuris els ${formatEuros(movement.amountCents)} d’aquest calaix: avisa el responsable perquè comprovi si es van lliurar.`,
    };
  }
  const give = `Lliura ${formatEuros(movement.amountCents)} en efectiu`;
  return {
    ok: true,
    stays: true,
    title: 'Saldo retornat',
    detail: alreadyRecorded ? `${give} només si encara no ho havies fet: ja havia quedat registrada i no s’ha repetit.` : give,
  };
}

/** No se sap si l'operació s'ha registrat: cal repetir-la igual, perquè el servidor la reconegui. */
export function uncertainResult(error: unknown, kind?: BoxOfficeOperation['kind']): ResultState {
  if (error instanceof ApiRequestError && error.error.code === 'MOVEMENT_CONFLICT') return conflictResult(kind);
  const cause = error instanceof ApiRequestError && !error.isUncertain ? ` (${error.message})` : '';
  if (kind === 'refund') {
    return { ok: false, title: 'Sense confirmar', detail: `Encara no lliuris diners: no sabem si s’ha registrat${cause}. Repeteix-ho amb la mateixa polsera, i no es retornarà dues vegades.` };
  }
  return {
    ok: false,
    title: 'Sense confirmar',
    detail: `No sabem si s’ha registrat${cause}. Repeteix-ho amb la mateixa polsera: no es cobrarà dues vegades.`,
  };
}

/** La venda incerta es va fer amb l'altre tipus de lectura: no es pot saber si és la mateixa polsera. */
export function sameReadingResult(expected: ReadingKind): ResultState {
  return {
    ok: false,
    title: 'Venda sense confirmar',
    detail: `Torna a llegir la polsera ${expected === 'nfc' ? 'per NFC' : 'amb el QR o el codi'}, com la primera vegada. Si és una altra persona, buida la cistella i torna a començar.`,
  };
}

/** El dispositiu no pot desar o llegir les operacions de taquilla: no s'ha enviat res. */
export function storageErrorResult(): ResultState {
  return { ok: false, title: 'No s’ha enviat', detail: 'El mòbil no pot accedir a les operacions desades. No cobris ni lliuris diners. Torna-ho a provar; si continua igual, fes servir un altre mòbil i avisa el responsable.' };
}

/** El descart no s'ha pogut desar: l'operació continua sense confirmar. */
export function discardErrorResult(): ResultState {
  return {
    ok: false,
    title: 'No s’ha descartat',
    detail: 'El mòbil no pot desar el canvi i l’operació continua sense confirmar. Torna-ho a provar; si continua igual, fes servir un altre mòbil i avisa el responsable.',
  };
}

/** L'identificador ja consta amb altres dades: repetir-ho no ho resoldrà mai. */
function conflictResult(kind?: BoxOfficeOperation['kind']): ResultState {
  return {
    ok: false,
    title: 'Cal revisar-ho',
    detail: 'Aquesta operació ja consta al servidor amb altres dades. ' + (kind === 'refund' ? 'No lliuris diners' : 'No tornis a cobrar') + ': avisa el responsable perquè en miri els moviments.',
  };
}

/**
 * Activació confirmada. Es cobra el que ha registrat el servidor: el preu pot haver canviat
 * des que l'app el va llegir.
 */
export function activationResult(
  op: Pick<BoxOfficeOperation, 'amountCents' | 'method'>,
  movements: Pick<Movement, 'amountCents'>[],
  alreadyRecorded: boolean,
): { result: ResultState; priceChanged: boolean } {
  const charged = movements.reduce((sum, m) => sum + m.amountCents, 0);
  const priceChanged = charged !== op.amountCents;
  const charge = `Cobra ${formatEuros(charged)} en ${METHOD_LABELS[op.method]}`;
  const detail = [
    alreadyRecorded ? `${charge} només si encara no ho havies fet: ja havia quedat registrada i no s’ha repetit.` : charge,
    priceChanged ? `Atenció: l’import ha canviat de ${formatEuros(op.amountCents)} a ${formatEuros(charged)}.` : '',
  ];
  return {
    result: { ok: true, warn: priceChanged, title: 'Polsera activada', detail: detail.filter(Boolean).join(priceChanged && !alreadyRecorded ? '. ' : ' ') },
    priceChanged,
  };
}

/** No s'ha pogut consultar o fer una devolució, i segur que no s'ha registrat. */
export function refundErrorResult(error: unknown): ResultState {
  if (error instanceof ApiRequestError && error.isUncertain) {
    return { ok: false, title: error.isNetwork ? 'Sense connexió' : 'No s’ha pogut retornar', detail: 'No lliuris diners. Torna-ho a provar d’aquí a una estona.' };
  }
  return errorResult(error, 'No s’ha pogut retornar');
}

export function errorResult(error: unknown, fallback = 'No s’ha pogut fer l’operació'): ResultState {
  if (!(error instanceof ApiRequestError)) {
    return { ok: false, title: fallback, detail: error instanceof Error ? error.message : undefined };
  }
  const details = error.error.details as { availableCents?: number; totalCents?: number } | undefined;
  switch (error.error.code) {
    case 'INSUFFICIENT_BALANCE':
      return {
        ok: false,
        title: 'Saldo insuficient',
        detail:
          details?.availableCents !== undefined && details.totalCents !== undefined
            ? `Té ${formatEuros(details.availableCents)} i cal ${formatEuros(details.totalCents)}`
            : error.message,
      };
    case 'WRISTBAND_BLOCKED':
      return { ok: false, title: 'Polsera bloquejada', detail: 'Envia la persona a la taquilla' };
    case 'WRISTBAND_NOT_ACTIVATED':
      return { ok: false, title: 'Polsera no activada', detail: 'Cal activar-la a la taquilla d’aquest esdeveniment' };
    case 'WRISTBAND_NOT_FOUND':
      return { ok: false, title: 'Polsera no activada', detail: 'Cal activar-la a la taquilla' };
    case 'WRISTBAND_IN_DEBT':
      return {
        ok: false,
        title: 'Polsera amb deute',
        detail: `Deu ${formatEuros((error.error.details as { debtCents?: number } | undefined)?.debtCents ?? 0)} d’una venda sense connexió: cal recarregar a la taquilla`,
      };
    case 'MOVEMENT_CONFLICT':
      return conflictResult();
    case 'SHIFT_NOT_OPEN':
      return { ok: false, title: 'Caixa tancada', detail: error.message };
    case 'REFUNDS_NOT_OPEN':
      return { ok: false, title: 'Ara no es retorna saldo', detail: error.message };
    case 'NOTHING_TO_REFUND': {
      const { feeCents = 0 } = (error.error.details ?? {}) as { feeCents?: number };
      return { ok: false, title: 'Cap saldo per retornar', detail: feeCents > 0 ? `El saldo pagat no supera el cost de la devolució (${formatEuros(feeCents)})` : 'La polsera no té saldo pagat' };
    }
    case 'REFUND_CHANGED':
      return { ok: false, title: 'L’import ha canviat', detail: 'No s’ha registrat res i no has de lliurar diners. Mira l’import nou abans de tornar-ho a provar.' };
    case 'EVENT_NOT_ACTIVE':
      return { ok: false, title: 'Esdeveniment no actiu', detail: error.message };
    default:
      if (error.isNetwork) return { ok: false, title: 'Sense connexió', detail: 'Torna-ho a provar. L’operació no s’ha duplicat.' };
      return { ok: false, title: fallback, detail: error.message };
  }
}
