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
type Reading = { uid: string } | { problem: ReadProblem | 'cancelled' };

/** Temps sense cap lectura vàlida abans de destacar el QR i el codi. */
const SLOW_MS = 8_000;
/** Pausa després d'un problema, perquè un lector que falla sempre no avisi sense parar. */
const PAUSE_MS = 600;

/** Cancel·lacions demanades: una lectura que acaba després d'una cancel·lació no ha fallat. */
let cancellations = 0;
/**
 * Final de l'última lectura, amb l'antena alliberada. El lector és únic: si una lectura nova comencés abans,
 * l'anterior la podria cancel·lar o deixar sorda.
 */
let idle: Promise<void> = Promise.resolve();

const release = (): Promise<unknown> => NfcManager.cancelTechnologyRequest().catch(() => undefined);

function readWristbandUid(): Promise<Reading> {
  const reading = readAfter(idle);
  idle = reading.then(() => undefined);
  return reading;
}

async function readAfter(previous: Promise<void>): Promise<Reading> {
  const before = cancellations;
  await previous;
  if (cancellations !== before) return { problem: 'cancelled' };
  try {
    await NfcManager.requestTechnology([NfcTech.NfcA, NfcTech.IsoDep, NfcTech.MifareIOS], {
      alertMessage: 'Apropa la polsera al mòbil',
    });
    const tag = await NfcManager.getTag();
    const uid = tag?.id ? normalizeUid(String(tag.id)) : null;
    if (!uid || !isValidUid(uid)) return { problem: 'invalid' };
    if (Platform.OS === 'ios') await NfcManager.setAlertMessageIOS('Polsera llegida').catch(() => undefined);
    return { uid };
  } catch (error) {
    return { problem: cancellations !== before || error instanceof NfcError.UserCancel ? 'cancelled' : 'failed' };
  } finally {
    await release();
  }
}

function cancelNfcRead(): void {
  cancellations++;
  idle = Promise.all([idle, release()]).then(() => undefined);
}

/** Espera una polsera fins que en llegeix una o s'atura. Retorna la funció per aturar-ho. */
export function watchWristband(handlers: { onUid: (uid: string) => void; onProblem: (problem: ReadProblem) => void; onSlow: () => void }): () => void {
  let active = true;
  const slow = setTimeout(handlers.onSlow, SLOW_MS);
  void (async () => {
    while (active) {
      const reading = await readWristbandUid();
      if (!active) return;
      if ('uid' in reading) {
        active = false;
        clearTimeout(slow);
        handlers.onUid(reading.uid);
        return;
      }
      if (reading.problem !== 'cancelled') handlers.onProblem(reading.problem);
      await new Promise((r) => setTimeout(r, PAUSE_MS));
    }
  })();
  return () => {
    if (!active) return;
    active = false;
    clearTimeout(slow);
    cancelNfcRead();
  };
}
