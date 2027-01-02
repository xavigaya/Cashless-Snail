/** Lector NFC simulat. Cada petició fa el següent pas; si no n'hi ha, espera fins que es cancel·la. */
class UserCancel extends Error {}
export const NfcError = { UserCancel };
export const NfcTech = { NfcA: 'NfcA', IsoDep: 'IsoDep', MifareIOS: 'mifare' };

export type Step = { id?: string } | 'error' | 'closed';
export const nfc = { steps: [] as Step[], requests: 0, cancelMs: 0, closing: 0, overlapped: false, alertFails: false, tagMs: 0, startMs: 0, alerts: [] as string[], opened: [] as string[] };

let tag: { id?: string } | null = null;
let pending: ((e: Error) => void) | null = null;

export default {
  isSupported: async () => true,
  start: async () => undefined,
  isEnabled: async () => true,
  requestTechnology: async (_techs: string[], options: { alertMessage: string }) => {
    nfc.requests++;
    nfc.opened.push(options.alertMessage);
    if (nfc.closing > 0) nfc.overlapped = true;
    const step = nfc.steps.shift();
    if (nfc.startMs > 0) await new Promise((r) => setTimeout(r, nfc.startMs));
    if (step === 'closed') throw new UserCancel();
    if (step === 'error') throw new Error('transceive fail');
    if (step) {
      tag = step;
      return;
    }
    await new Promise((_, reject) => (pending = reject));
  },
  getTag: async () => {
    const read = tag;
    if (nfc.tagMs > 0) await new Promise((r) => setTimeout(r, nfc.tagMs));
    return read;
  },
  setAlertMessageIOS: async (message: string) => {
    nfc.alerts.push(message);
    if (nfc.alertFails) throw new Error('session invalidated');
  },
  cancelTechnologyRequest: async () => {
    pending?.(new UserCancel());
    pending = null;
    if (nfc.cancelMs === 0) return;
    nfc.closing++;
    await new Promise((r) => setTimeout(r, nfc.cancelMs));
    nfc.closing--;
  },
};
