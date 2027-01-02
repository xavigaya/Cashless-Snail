/**
 * Finestra que espera una polsera: per NFC (automàticament), per QR amb la càmera
 * o escrivint el codi imprès a mà.
 */
import { useEffect, useRef, useState } from 'react';
import { Modal, StyleSheet, Text, TextInput, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { isValidCode, normalizeCode, parseWristbandQr, type WristbandRef } from '@cashless/shared';
import { BigButton, ErrorText, Screen, styles as ui } from './components';
import { nfcEnabled, watchWristband, type ReadProblem } from './nfc';
import { colors, sizes } from './theme';

type Mode = 'nfc' | 'qr' | 'manual';

const PROBLEM_TEXT: Record<ReadProblem, string> = {
  failed: 'No s’ha pogut llegir. Torna a apropar la polsera i no la moguis.',
  invalid: 'Aquest xip no és vàlid. Prova-ho amb el QR o el codi imprès.',
};

export function WristbandReader({
  visible,
  title,
  subtitle,
  onRead,
  onCancel,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onRead: (ref: WristbandRef) => void;
  onCancel: () => void;
}) {
  const [mode, setMode] = useState<Mode>('nfc');
  const [nfcReady, setNfcReady] = useState<boolean | null>(null);
  const [manual, setManual] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [slow, setSlow] = useState(false);
  // L'operador ha tancat la finestra de lectura d'iOS: no es torna a obrir fins que ho demani.
  const [paused, setPaused] = useState(false);
  const done = useRef(false);

  // Cada vegada que s'obre, es comença llegint per NFC (si el mòbil en té).
  useEffect(() => {
    if (!visible) return;
    done.current = false;
    setError(null);
    setPaused(false);
    setManual('');
    let cancelled = false;
    void (async () => {
      const enabled = await nfcEnabled();
      if (cancelled) return;
      setNfcReady(enabled);
      setMode(enabled ? 'nfc' : 'qr');
    })();
    return () => {
      cancelled = true;
    };
  }, [visible]);

  useEffect(() => {
    if (!visible || mode !== 'nfc' || !nfcReady || paused) return;
    setSlow(false);
    return watchWristband({
      onUid: (uid) => finish({ uid }),
      onProblem: (problem) => {
        setError(PROBLEM_TEXT[problem]);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
      },
      onSlow: () => setSlow(true),
      onClosed: () => setPaused(true),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, mode, nfcReady, paused]);

  function choose(next: Mode) {
    setError(null);
    setPaused(false);
    setMode(next);
  }

  function finish(ref: WristbandRef) {
    if (done.current) return;
    done.current = true;
    onRead(ref);
  }

  const highlight = mode === 'nfc' && (slow || paused) ? 'accent' : 'neutral';

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <Screen>
        <View style={local.body}>
          <Text style={ui.title}>{title}</Text>
          {subtitle ? <Text style={[ui.text, { marginTop: 6 }]}>{subtitle}</Text> : null}

          {mode === 'nfc' && (
            <View style={local.nfc}>
              <Text style={local.nfcIcon}>◉</Text>
              <Text style={[ui.text, { textAlign: 'center' }]}>{paused ? 'Lectura NFC aturada' : 'Apropa la polsera a la part de darrere del mòbil'}</Text>
              {slow && (
                <Text style={[ui.title, { textAlign: 'center' }]} accessibilityLiveRegion="polite">
                  No es llegeix? Fes servir el QR o el codi imprès.
                </Text>
              )}
            </View>
          )}

          {mode === 'qr' && (
            <View style={local.camera}>
              {permission?.granted ? (
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={({ data }) => {
                    const code = parseWristbandQr(data);
                    if (code) finish({ code });
                    else setError('Aquest QR no és d’una polsera');
                  }}
                />
              ) : (
                <View style={{ gap: 12, padding: 16 }}>
                  <Text style={[ui.text, { textAlign: 'center' }]}>Cal permís per fer servir la càmera</Text>
                  <BigButton label="Permet la càmera" tone="accent" onPress={() => void requestPermission()} />
                </View>
              )}
            </View>
          )}

          {mode === 'manual' && (
            <View style={{ gap: 12, marginTop: 24 }}>
              <TextInput
                value={manual}
                onChangeText={setManual}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder="ABCDE-FGHJK"
                placeholderTextColor={colors.muted}
                style={local.input}
              />
              <BigButton
                label="Fet"
                tone="accent"
                onPress={() => {
                  const code = normalizeCode(manual);
                  if (isValidCode(code)) finish({ code });
                  else setError('El codi ha de tenir 10 caràcters');
                }}
              />
            </View>
          )}

          <ErrorText message={error} />

          <View style={local.modes}>
            {nfcReady && (mode !== 'nfc' || paused) && <BigButton label="NFC" onPress={() => choose('nfc')} style={{ flex: 1 }} />}
            {mode !== 'qr' && <BigButton label="Escaneja QR" tone={highlight} onPress={() => choose('qr')} style={{ flex: 1 }} />}
            {mode !== 'manual' && <BigButton label="Escriu el codi" tone={highlight} onPress={() => choose('manual')} style={{ flex: 1 }} />}
          </View>
          <BigButton label="Cancel·la" tone="ghost" onPress={onCancel} style={{ marginTop: sizes.gap }} />
        </View>
      </Screen>
    </Modal>
  );
}

const local = StyleSheet.create({
  body: { flex: 1, padding: 20 },
  nfc: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  nfcIcon: { fontSize: 120, color: colors.accent },
  camera: { flex: 1, marginTop: 20, borderRadius: sizes.radius, overflow: 'hidden', backgroundColor: colors.surface, justifyContent: 'center' },
  modes: { flexDirection: 'row', gap: sizes.gap, marginTop: 16 },
  input: {
    backgroundColor: colors.surface,
    color: colors.ink,
    fontSize: 28,
    letterSpacing: 3,
    textAlign: 'center',
    borderRadius: sizes.radius,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 14,
  },
});
