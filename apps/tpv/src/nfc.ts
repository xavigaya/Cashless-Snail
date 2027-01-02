/**
 * Lectura de polseres NFC. Només es fa servir l'identificador (UID) del xip:
 * el saldo és al servidor.
 * Cal una "development build" d'Expo (no funciona dins d'Expo Go).
 */
import { Platform } from 'react-native';
import NfcManager, { NfcError, NfcTech } from 'react-native-nfc-manager';
import { isValidUid, normalizeUid } from '@cashless/shared';

let started: Promise<boolean> | null = null;

export function nfcAvailable(): Promise<boolean> {
  started ??= (async () => {
    try {
      if (!(await NfcManager.isSupported())) return false;
      await NfcManager.start();
      return true;
    } catch {
      return false;
    }
  })();
  return started;
}

export async function nfcEnabled(): Promise<boolean> {
  if (!(await nfcAvailable())) return false;
  // A iOS el NFC sempre està "activat" si el dispositiu el suporta.
  if (Platform.OS === 'ios') return true;
  try {
    return await NfcManager.isEnabled();
  } catch {
    return false;
  }
}

/** Lectura interrompuda, o xip sense un UID vàlid. */
export type ReadProblem = 'failed' | 'invalid';
export const PROBLEM_TEXT: Record<ReadProblem, string> = {
  failed: 'No s’ha pogut llegir. Torna a apropar la polsera i no la moguis.',
  invalid: 'Aquest xip no és vàlid. Prova-ho amb el QR o el codi imprès.',
};
/** `closed`: l'operador ha tancat la finestra de lectura d'iOS. */
type Reading = { uid: string } | { problem: ReadProblem | 'cancelled' | 'closed' };

/** Temps sense cap lectura vàlida abans de destacar el QR i el codi. */
const SLOW_MS = 8_000;
/** Pausa després d'un problema, perquè un lector que falla sempre no avisi sense parar. */
const PAUSE_MS = 600;
const CANCEL_RETRY_MS = 100;
/** Missatges de la finestra del sistema a iOS, que tapa els botons de l'app. */
const READ_TEXT = 'Apropa la polsera al mòbil';
const SLOW_TEXT = 'No es llegeix? Cancel·la i fes servir el QR o el codi imprès.';

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Cancel·lacions demanades: una lectura que acaba després d'una cancel·lació no ha fallat. */
let cancellations = 0;
/**
 * Final de l'última lectura, amb l'antena alliberada. El lector és únic: si una lectura nova comencés abans,
 * l'anterior la podria cancel·lar o deixar sorda.
 */
let idle: Promise<void> = Promise.resolve();

const release = (): Promise<unknown> => NfcManager.cancelTechnologyRequest().catch(() => undefined);

/** L'UID es retorna de seguida: alliberar l'antena triga un segon i només ho ha d'esperar la lectura següent. */
function readWristbandUid(message: string): Promise<Reading> {
  const reading = readAfter(idle, message);
  idle = reading.then(release).then(() => undefined);
  return reading;
}

async function readAfter(previous: Promise<void>, alertMessage: string): Promise<Reading> {
  const before = cancellations;
  await previous;
  if (cancellations !== before) return { problem: 'cancelled' };
  try {
    await NfcManager.requestTechnology([NfcTech.NfcA, NfcTech.IsoDep, NfcTech.MifareIOS], { alertMessage });
    const tag = await NfcManager.getTag();
    const uid = tag?.id ? normalizeUid(String(tag.id)) : null;
    if (!uid || !isValidUid(uid)) return { problem: 'invalid' };
    if (Platform.OS === 'ios') await NfcManager.setAlertMessageIOS('Polsera llegida').catch(() => undefined);
    return { uid };
  } catch (error) {
    if (cancellations !== before) return { problem: 'cancelled' };
    return { problem: error instanceof NfcError.UserCancel ? 'closed' : 'failed' };
  }
}

function cancelNfcRead(): void {
  cancellations++;
  const reading = idle;
  let finished = false;
  void reading.then(() => (finished = true));
  // Si l'antena encara s'engegava, la primera cancel·lació no troba res per cancel·lar: cal insistir.
  const cancelling = (async () => {
    await release();
    while (!finished) {
      await pause(CANCEL_RETRY_MS);
      if (!finished) await release();
    }
  })();
  idle = Promise.all([reading, cancelling]).then(() => undefined);
}

/** Espera una polsera fins que en llegeix una o s'atura. Retorna la funció per aturar-ho. */
export function watchWristband(handlers: { onUid: (uid: string) => void; onProblem: (problem: ReadProblem) => void; onSlow: () => void; onClosed: () => void }): () => void {
  let active = true;
  let isSlow = false;
  let problemText = '';
  // Només el mostra iOS, on la finestra del sistema tapa els avisos de l'app.
  const message = () => [problemText, isSlow ? SLOW_TEXT : ''].filter(Boolean).join(' ') || READ_TEXT;
  const slow = setTimeout(() => {
    isSlow = true;
    if (Platform.OS === 'ios') void NfcManager.setAlertMessageIOS(message()).catch(() => undefined);
    handlers.onSlow();
  }, SLOW_MS);
  void (async () => {
    while (active) {
      const reading = await readWristbandUid(message());
      if (!active) return;
      if ('uid' in reading) {
        active = false;
        clearTimeout(slow);
        handlers.onUid(reading.uid);
        return;
      }
      if (reading.problem === 'closed') {
        active = false;
        clearTimeout(slow);
        handlers.onClosed();
        return;
      }
      if (reading.problem !== 'cancelled') {
        problemText = PROBLEM_TEXT[reading.problem];
        handlers.onProblem(reading.problem);
      }
      await pause(PAUSE_MS);
    }
  })();
  return () => {
    if (!active) return;
    active = false;
    clearTimeout(slow);
    cancelNfcRead();
  };
}
