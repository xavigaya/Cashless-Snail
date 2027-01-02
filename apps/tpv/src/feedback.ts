/** Converteix errors de l'API en missatges clars per a la pantalla de resultat. */
import { formatEuros } from '@cashless/shared';
import { ApiRequestError } from './api';
import type { ReadingKind } from './attempts';
import type { ResultState } from './components';

/** No se sap si l'operació s'ha registrat: cal repetir-la igual, perquè el servidor la reconegui. */
export function uncertainResult(error: unknown): ResultState {
  const cause = error instanceof ApiRequestError && !error.isUncertain ? ` (${error.message})` : '';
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
  return { ok: false, title: 'No s’ha enviat', detail: 'El mòbil no pot accedir a les operacions desades. No cobris res. Torna-ho a provar; si continua igual, fes servir un altre mòbil i avisa el responsable.' };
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
    case 'SHIFT_NOT_OPEN':
      return { ok: false, title: 'Caixa tancada', detail: error.message };
    case 'EVENT_NOT_ACTIVE':
      return { ok: false, title: 'Esdeveniment no actiu', detail: error.message };
    default:
      if (error.isNetwork) return { ok: false, title: 'Sense connexió', detail: 'Torna-ho a provar. L’operació no s’ha duplicat.' };
      return { ok: false, title: fallback, detail: error.message };
  }
}
