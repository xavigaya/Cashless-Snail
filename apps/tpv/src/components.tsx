/** Components bàsics de la interfície del terminal. */
import { useEffect, useRef, type ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { closesAlone } from './feedback';
import { colors, resultColors, sizes } from './theme';

export function Screen({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
      {children}
    </SafeAreaView>
  );
}

const BADGE = require('../assets/logo-insignia.png') as number;

/** Logo de Cashless Snail: insígnia (cargol amb la closca sense contacte) i nom. */
export function Brand({ size = 40, showName = true }: { size?: number; showName?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.3 }} accessibilityRole="header" accessibilityLabel="Cashless Snail">
      <Image source={BADGE} style={{ width: size, height: size }} />
      {showName && <Text style={[styles.brandName, { fontSize: size * 0.55 }]}>cashless snail</Text>}
    </View>
  );
}

export function Header({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <View style={styles.header}>
      <Image source={BADGE} style={{ width: 34, height: 34 }} accessibilityIgnoresInvertColors />
      <View style={{ flex: 1 }}>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.muted} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

type Tone = 'accent' | 'neutral' | 'danger' | 'ghost';

export function BigButton({
  label,
  onPress,
  tone = 'neutral',
  disabled,
  busy,
  style,
  color,
  sublabel,
}: {
  label: string;
  onPress: () => void;
  tone?: Tone;
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
  color?: string;
  sublabel?: string;
}) {
  const background = color ?? { accent: colors.accent, neutral: colors.surfaceRaised, danger: colors.bad, ghost: 'transparent' }[tone];
  const ink = tone === 'accent' && !color ? colors.accentInk : colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || busy}
      onPress={() => {
        void Haptics.selectionAsync().catch(() => undefined);
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        tone === 'ghost' && styles.ghost,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={ink} />
      ) : (
        <>
          <Text style={[styles.buttonText, { color: ink }]} numberOfLines={2}>
            {label}
          </Text>
          {sublabel ? <Text style={[styles.buttonSub, { color: ink }]}>{sublabel}</Text> : null}
        </>
      )}
    </Pressable>
  );
}

export function ErrorText({ message }: { message: string | null }) {
  if (!message) return null;
  return <Text style={styles.error}>{message}</Text>;
}

/** Teclat numèric per al PIN i per a imports. */
export function NumberPad({ onDigit, onDelete, onClear }: { onDigit: (d: string) => void; onDelete: () => void; onClear?: () => void }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'];
  return (
    <View style={styles.pad}>
      {keys.map((k) => (
        <Pressable
          key={k}
          accessibilityRole="button"
          accessibilityLabel={k === '⌫' ? 'Esborra' : k === 'C' ? 'Neteja' : k}
          style={({ pressed }) => [styles.padKey, { opacity: pressed ? 0.6 : 1 }]}
          onPress={() => {
            void Haptics.selectionAsync().catch(() => undefined);
            if (k === '⌫') onDelete();
            else if (k === 'C') onClear?.();
            else onDigit(k);
          }}
        >
          <Text style={styles.padText}>{k}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export interface ResultState {
  ok: boolean;
  /** Correcte però amb avís (p. ex. cobrat sense connexió): fons taronja. */
  warn?: boolean;
  /** No es tanca sol: porta un import que l'operador ha de llegir abans de lliurar diners. */
  stays?: boolean;
  title: string;
  detail?: string;
}

/** Pantalla d'espera mentre es cobra: tapa els controls, que a més s'han de desactivar (un lector de pantalla hi arriba igualment). */
export function WaitOverlay({ title }: { title: string | null }) {
  if (title === null) return null;
  return (
    <View style={[StyleSheet.absoluteFill, styles.overlay, { backgroundColor: colors.bg }]} accessibilityLiveRegion="assertive">
      <ActivityIndicator size="large" color={colors.accent} />
      <Text style={[styles.overlayTitle, { marginTop: 24 }]}>{title}</Text>
      <Text style={styles.overlayDetail}>Esperant la confirmació. No tornis a cobrar.</Text>
    </View>
  );
}

/** Pantalla completa verda, taronja o vermella amb el resultat d'una operació. */
export function ResultOverlay({ result, onDismiss }: { result: ResultState | null; onDismiss: () => void }) {
  // La pantalla es repinta sovint (cua de vendes): només un resultat nou ha de vibrar o engegar el temporitzador.
  const dismiss = useRef(onDismiss);
  useEffect(() => {
    dismiss.current = onDismiss;
  }, [onDismiss]);
  useEffect(() => {
    if (!result) return;
    void Haptics.notificationAsync(
      !result.ok ? Haptics.NotificationFeedbackType.Error : result.warn ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success,
    ).catch(
      () => undefined,
    );
    if (!closesAlone(result)) return;
    const timer = setTimeout(() => dismiss.current(), 2500);
    return () => clearTimeout(timer);
  }, [result]);

  if (!result) return null;
  const { background, ink } = resultColors[!result.ok ? 'bad' : result.warn ? 'warn' : 'ok'];
  return (
    <Pressable style={[StyleSheet.absoluteFill, styles.overlay, { backgroundColor: background }]} onPress={onDismiss}>
      <Text style={[styles.overlayIcon, { color: ink }]}>{!result.ok ? '✕' : result.warn ? '!' : '✓'}</Text>
      <Text style={[styles.overlayTitle, { color: ink }]}>{result.title}</Text>
      {result.detail ? <Text style={[styles.overlayDetail, { color: ink }]}>{result.detail}</Text> : null}
      <Text style={[styles.overlayHint, { color: ink }]}>Toca per continuar</Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: sizes.gap,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: colors.brand,
  },
  headerTitle: { color: colors.ink, fontSize: 20, fontWeight: '700' },
  brandName: { color: colors.ink, fontWeight: '800', letterSpacing: -0.5 },
  muted: { color: colors.muted, fontSize: 15 },
  text: { color: colors.ink, fontSize: sizes.text },
  title: { color: colors.ink, fontSize: sizes.title, fontWeight: '700' },
  button: {
    minHeight: sizes.touch,
    borderRadius: sizes.radius,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghost: { borderWidth: 1, borderColor: colors.line },
  buttonText: { fontSize: sizes.text, fontWeight: '700', textAlign: 'center' },
  buttonSub: { fontSize: 15, marginTop: 2, opacity: 0.9 },
  offline: { backgroundColor: colors.warn, color: colors.brand, fontSize: 16, fontWeight: '700', textAlign: 'center', paddingVertical: 6 },
  error: { color: colors.bad, fontSize: 16, marginVertical: 8, textAlign: 'center' },
  pad: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center', maxWidth: 360, alignSelf: 'center' },
  padKey: {
    width: 100,
    height: 72,
    borderRadius: sizes.radius,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  padText: { color: colors.ink, fontSize: 28, fontWeight: '600' },
  overlay: { alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 10 },
  overlayIcon: { fontSize: 110, fontWeight: '800' },
  overlayTitle: { color: '#fff', fontSize: sizes.huge, fontWeight: '800', textAlign: 'center' },
  overlayDetail: { color: '#fff', fontSize: 22, marginTop: 12, textAlign: 'center' },
  overlayHint: { marginTop: 40, fontSize: 16 },
});
