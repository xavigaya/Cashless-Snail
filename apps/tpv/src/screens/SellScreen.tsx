/**
 * Venda a barra o cuina: botons grans de producte, cistella i cobrament amb polsera.
 * Objectiu: tres tocs per venda (producte → Cobra → apropar la polsera).
 *
 * Sense connexió es pot continuar cobrant fins al límit de l'esdeveniment (vegeu offline.ts).
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { formatEuros, MOVEMENT_TYPE_LABELS, type Movement, type OperatorSession, type Product, type TerminalContext, type WristbandRef } from '@cashless/shared';
import { ApiRequestError, newOperationId, type TpvApi } from '../api';
import { BigButton, ErrorText, Header, ResultOverlay, Screen, styles as ui, WaitOverlay, type ResultState } from '../components';
import { SaleAttempts, settleVoids, withUncertainVoids, type UncertainVoids } from '../attempts';
import { cartLines, removeOne, type Cart } from '../cart';
import { errorResult, sameReadingResult, uncertainResult, VOID_UNCERTAIN_TEXT, voidFailure } from '../feedback';
import { loadCatalog, offlineQueue, saveCatalog, type QueueState } from '../offline';
import { colors, sizes } from '../theme';
import { WristbandReader } from '../WristbandReader';

type Reading = { purpose: 'sale' } | { purpose: 'balance' };

export function SellScreen({ api, context, session, onLogout }: { api: TpvApi; context: TerminalContext; session: OperatorSession; onLogout: () => void }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cart, setCart] = useState<Cart>({});
  const [reading, setReading] = useState<Reading | null>(null);
  // Import que s'està cobrant. Es fixa en començar: el catàleg es pot actualitzar mentrestant.
  const [charging, setCharging] = useState<number | null>(null);
  const busy = charging !== null;
  // Cobraments iniciats: una consulta de saldo anterior no ha de tapar el cobrament ni el seu resultat.
  const charges = useRef(0);
  const [result, setResult] = useState<ResultState | null>(null);
  const [showVoids, setShowVoids] = useState(false);
  // Si el resultat és incert, repetir la mateixa venda (mateixa polsera i cistella) fa servir
  // el mateix identificador, perquè el servidor no la dupliqui.
  const attempts = useRef(new SaleAttempts(newOperationId)).current;
  // Anul·lacions sense confirmar, per venda: en repetir-les es fa servir el mateix identificador.
  // Són aquí i no a la finestra perquè no es perdin en tancar-la.
  const uncertainVoids = useRef<UncertainVoids<Movement>>(new Map()).current;
  const { width } = useWindowDimensions();
  const columns = Math.max(2, Math.floor(width / 170));

  const [queue, setQueue] = useState<QueueState>(offlineQueue.current);
  const [showRejected, setShowRejected] = useState(false);
  const offlineLimit = context.event.offlineSaleLimitCents;
  const reachable = useSyncExternalStore(api.subscribe, api.isReachable);

  const load = useCallback(async () => {
    try {
      const list = await api.catalog();
      setProducts(list);
      void saveCatalog(list);
      setLoadError(null);
    } catch (e) {
      const cached = e instanceof ApiRequestError && e.isUnavailable ? await loadCatalog() : null;
      if (cached) {
        setProducts(cached);
        setLoadError(null);
      } else {
        setLoadError(e instanceof Error ? e.message : 'No s’ha pogut carregar el catàleg');
      }
    }
  }, [api]);

  useEffect(() => {
    void load();
    void offlineQueue.load();
    return offlineQueue.subscribe(setQueue);
  }, [load]);

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const lines = Object.entries(cart).filter(([, q]) => q > 0);
  const total = lines.reduce((sum, [id, q]) => sum + (byId.get(id)?.priceCents ?? 0) * q, 0);

  // Corregir la cistella no oblida les vendes sense confirmar: si torna a quedar igual, ha de ser la mateixa venda.
  const add = (id: string) => setCart((c) => ({ ...c, [id]: (c[id] ?? 0) + 1 }));
  const remove = (id: string) => setCart((c) => removeOne(c, id));
  // Una cistella buida, també si s'ha buidat amb el botó −, vol dir que la propera venda és una altra.
  const isEmpty = lines.length === 0;
  useEffect(() => {
    if (isEmpty) attempts.clear();
  }, [isEmpty, attempts]);
  const clear = () => {
    attempts.clear();
    setCart({});
  };

  /** Si la venda cap dins del límit sense connexió (per venda i per polsera en aquest terminal). */
  const canGoOffline = (wristband: WristbandRef) => offlineLimit > 0 && offlineQueue.pendingFor(wristband) + total <= offlineLimit;

  async function charge(wristband: WristbandRef) {
    charges.current += 1;
    setReading(null);
    setResult(null); // El d'una consulta anterior taparia la pantalla d'espera.
    const cartKey = JSON.stringify(cartLines(cart));
    const expected = attempts.needsSameReading(wristband, cartKey);
    if (expected) {
      setResult(sameReadingResult(expected));
      return;
    }
    setCharging(total);
    const saleId = attempts.idFor(wristband, cartKey);
    try {
      const res = await api.sale(
        saleId,
        wristband,
        cartLines(cart),
        canGoOffline(wristband),
      );
      attempts.clear();
      setCart({});
      setResult({ ok: true, title: formatEuros(res.movement.amountCents), detail: `Saldo restant: ${formatEuros(res.balance.availableCents)}` });
      // Hi ha connexió: és un bon moment per enviar les vendes pendents.
      void offlineQueue.sync(api, context.terminal.id);
    } catch (e) {
      const uncertain = attempts.failed(wristband, cartKey, saleId, e);
      if (e instanceof ApiRequestError && e.isUnavailable) {
        await chargeOffline(wristband, saleId);
        return;
      }
      setResult(uncertain ? uncertainResult(e) : errorResult(e, 'No s’ha pogut cobrar'));
    } finally {
      setCharging(null);
    }
  }

  /**
   * Sense connexió: es cobra igualment si no se supera el límit (per venda i per polsera en aquest terminal).
   * Es fa servir el mateix identificador: si la venda sí que havia arribat al servidor, no es duplicarà.
   */
  async function chargeOffline(wristband: WristbandRef, id: string) {
    const pendingForWristband = offlineQueue.pendingFor(wristband);
    if (!canGoOffline(wristband)) {
      setResult({
        ok: false,
        title: 'Sense connexió',
        detail:
          offlineLimit <= 0
            ? 'En aquest esdeveniment no es pot cobrar sense connexió.'
            : `Sense connexió només es pot cobrar fins a ${formatEuros(offlineLimit)} per polsera` +
              (pendingForWristband > 0 ? ` (aquesta ja té ${formatEuros(pendingForWristband)} pendents)` : '') +
              '. Torna-ho a provar amb la mateixa polsera.',
      });
      return;
    }
    await offlineQueue.add({
      id,
      terminalId: context.terminal.id,
      wristband,
      operatorId: session.operator.id,
      lines: cartLines(cart).map((line) => ({ ...line, unitPriceCents: byId.get(line.productId)?.priceCents ?? 0 })),
      totalCents: total,
      clientCreatedAt: new Date().toISOString(),
    });
    attempts.clear();
    setCart({});
    setResult({ ok: true, warn: true, title: formatEuros(total), detail: 'Cobrat sense connexió. S’enviarà quan torni la xarxa.' });
  }

  async function checkBalance(wristband: WristbandRef) {
    const before = charges.current;
    setReading(null);
    try {
      const balance = await api.balance(wristband);
      if (charges.current !== before) return;
      const pending = offlineQueue.pendingFor(wristband);
      setResult({
        ok: balance.status === 'active' && balance.debtCents === 0,
        title: balance.debtCents > 0 ? `Deute ${formatEuros(balance.debtCents)}` : formatEuros(balance.availableCents),
        detail:
          balance.status !== 'active'
            ? 'Polsera bloquejada'
            : balance.debtCents > 0
              ? 'Cal recarregar a la taquilla'
              : pending > 0
                ? `Saldo disponible (falten ${formatEuros(pending)} de vendes pendents d’enviar)`
                : 'Saldo disponible',
      });
    } catch (e) {
      if (charges.current === before) setResult(errorResult(e, 'No s’ha pogut consultar'));
    }
  }

  return (
    <Screen>
      <Header
        title={context.pointOfSale.name}
        subtitle={
          queue.pending.length > 0
            ? `${session.operator.name} · ${queue.pending.length} ${queue.pending.length === 1 ? 'venda pendent' : 'vendes pendents'} d’enviar`
            : session.operator.name
        }
        right={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {queue.rejected.length > 0 && (
              <BigButton label={`⚠ ${queue.rejected.length}`} tone="danger" disabled={busy} onPress={() => setShowRejected(true)} style={local.headerButton} />
            )}
            {session.operator.role === 'bar_lead' && <BigButton label="Anul·la" tone="ghost" disabled={busy} onPress={() => setShowVoids(true)} style={local.headerButton} />}
            <BigButton label="Saldo" tone="ghost" disabled={busy} onPress={() => setReading({ purpose: 'balance' })} style={local.headerButton} />
            <BigButton label="Surt" tone="ghost" disabled={busy} onPress={onLogout} style={local.headerButton} />
          </View>
        }
      />

      {!reachable && <Text style={ui.offline}>Sense connexió amb el servidor</Text>}
      <ErrorText message={loadError} />
      <FlatList
        key={columns}
        data={products}
        numColumns={columns}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ padding: sizes.gap, gap: sizes.gap }}
        columnWrapperStyle={{ gap: sizes.gap }}
        onRefresh={() => void load()}
        refreshing={false}
        ListEmptyComponent={!loadError ? <Text style={[ui.muted, { padding: 20 }]}>No hi ha productes en aquest punt de venda.</Text> : null}
        renderItem={({ item }) => {
          const qty = cart[item.id] ?? 0;
          return (
            <View style={{ flex: 1 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${item.name}, ${formatEuros(item.priceCents)}${qty > 0 ? `, ${qty} a la cistella` : ''}`}
                disabled={busy}
                onPress={() => add(item.id)}
                style={({ pressed }) => [local.product, { backgroundColor: item.color, opacity: pressed ? 0.75 : 1 }]}
              >
                <Text style={local.productName} numberOfLines={2}>
                  {item.name}
                </Text>
                <Text style={[local.productPrice, qty > 0 && local.besideMinus]} numberOfLines={1} adjustsFontSizeToFit>{formatEuros(item.priceCents)}</Text>
                {qty > 0 && (
                  <View style={local.qty}>
                    <Text style={local.qtyText}>{qty}</Text>
                  </View>
                )}
              </Pressable>
              {qty > 0 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Treu una unitat de ${item.name}`}
                  disabled={busy}
                  onPress={() => remove(item.id)}
                  style={({ pressed }) => [local.minus, { opacity: pressed ? 0.6 : 1 }]}
                >
                  <Text style={local.minusText}>−</Text>
                </Pressable>
              )}
            </View>
          );
        }}
      />

      <View style={local.cart}>
        <View style={{ flex: 1 }}>
          <Text style={ui.muted} numberOfLines={2}>
            {lines.length === 0 ? 'Toca els productes per afegir-los' : lines.map(([id, q]) => `${q}× ${byId.get(id)?.name ?? ''}`).join(', ')}
          </Text>
          <Text style={local.total}>{formatEuros(total)}</Text>
        </View>
        <BigButton label="Esborra" tone="ghost" onPress={clear} disabled={busy || lines.length === 0} style={{ minWidth: 96 }} />
        <BigButton label="Cobra" tone="accent" onPress={() => setReading({ purpose: 'sale' })} disabled={lines.length === 0} busy={busy} style={{ minWidth: 130 }} />
      </View>

      <WristbandReader
        visible={reading !== null}
        title={reading?.purpose === 'sale' ? `Cobrar ${formatEuros(total)}` : 'Consulta de saldo'}
        onCancel={() => setReading(null)}
        onRead={(ref) => void (reading?.purpose === 'sale' ? charge(ref) : checkBalance(ref))}
      />

      {showVoids && <VoidsModal api={api} uncertain={uncertainVoids} onClose={() => setShowVoids(false)} onResult={setResult} />}
      {showRejected && <RejectedModal queue={queue} onClose={() => setShowRejected(false)} />}
      <WaitOverlay title={charging === null ? null : `Cobrant ${formatEuros(charging)}…`} />
      <ResultOverlay result={result} onDismiss={() => setResult(null)} />
    </Screen>
  );
}

/** Vendes sense connexió que el servidor no ha acceptat: s'han de comunicar a l'organització. */
function RejectedModal({ queue, onClose }: { queue: QueueState; onClose: () => void }) {
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <Screen>
        <Header title="Vendes no acceptades" right={<BigButton label="Tanca" tone="ghost" onPress={onClose} style={local.headerButton} />} />
        <Text style={[ui.muted, { padding: 16 }]}>
          Aquestes vendes es van cobrar sense connexió però el servidor no les ha acceptat. Fes una foto d’aquesta pantalla i
          passa-la a l’organització.
        </Text>
        <FlatList
          data={queue.rejected}
          keyExtractor={(s) => s.id}
          contentContainerStyle={{ padding: 16, gap: 10 }}
          renderItem={({ item }) => (
            <View style={local.row}>
              <View style={{ flex: 1 }}>
                <Text style={ui.text}>
                  {formatEuros(item.totalCents)} · {new Date(item.clientCreatedAt).toLocaleTimeString('ca-ES', { hour: '2-digit', minute: '2-digit' })}
                </Text>
                <Text style={ui.muted}>{item.message}</Text>
                <Text style={ui.muted}>Polsera {item.wristband.uid ?? item.wristband.code}</Text>
              </View>
            </View>
          )}
        />
        <View style={{ padding: 16 }}>
          <BigButton
            label="Ja ho he comunicat: esborra la llista"
            tone="ghost"
            onPress={() => {
              void offlineQueue.clearRejected().then(onClose);
            }}
          />
        </View>
      </Screen>
    </Modal>
  );
}

/** Llista de les últimes vendes d'aquest terminal perquè el cap de barra en pugui anul·lar una. */
function VoidsModal({
  api,
  uncertain,
  onClose,
  onResult,
}: {
  api: TpvApi;
  uncertain: UncertainVoids<Movement>;
  onClose: () => void;
  onResult: (r: ResultState) => void;
}) {
  const [items, setItems] = useState<Movement[] | null>(null);
  // Errors independents: la llista pot fallar mentre ja es confirma una anul·lació.
  const [listError, setListError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Movement | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .recent()
      .then((list) => {
        settleVoids(list, uncertain);
        setItems(list);
        // Si la que s'estava confirmant ja consta anul·lada, es torna a la llista, que ho mostra.
        setConfirming((c) => (list.some((m) => m.id === c?.id && m.voidedByMovementId) ? null : c));
      })
      .catch((e: Error) => setListError(e.message));
  }, [api, uncertain]);

  async function voidSale(m: Movement) {
    const id = uncertain.get(m.id)?.id ?? newOperationId();
    setBusy(true);
    setError(null);
    try {
      const res = await api.void(id, m.id, 'Anul·lada pel cap de barra');
      uncertain.delete(m.id);
      onClose();
      onResult({ ok: true, title: 'Venda anul·lada', detail: `Retornats ${formatEuros(m.amountCents)} · saldo ${formatEuros(res.balance.availableCents)}` });
    } catch (e) {
      const failure = voidFailure(e, m, uncertain.has(m.id));
      if (failure.done) {
        uncertain.delete(m.id);
        onClose();
        onResult(failure.done);
        return;
      }
      if (failure.uncertain) uncertain.set(m.id, { id, sale: m });
      else uncertain.delete(m.id);
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  // Mentre s'anul·la no es pot tancar: el resultat sortiria damunt d'una altra venda.
  const close = () => {
    if (!busy) onClose();
  };
  const choose = (m: Movement | null) => {
    setError(m && uncertain.has(m.id) ? VOID_UNCERTAIN_TEXT : null);
    setConfirming(m);
  };

  if (confirming) {
    const goBack = () => {
      if (!busy) choose(null);
    };
    return (
      <Modal visible animationType="slide" onRequestClose={goBack}>
        <Screen>
          <Header title="Vols anul·lar aquesta venda?" />
          <ScrollView contentContainerStyle={local.confirm}>
            <Text style={local.confirmAmount}>{formatEuros(confirming.amountCents)}</Text>
            <Text style={ui.title}>{new Date(confirming.createdAt).toLocaleTimeString('ca-ES', { hour: '2-digit', minute: '2-digit' })}</Text>
            <Text style={[ui.title, { textAlign: 'center' }]}>{confirming.lines.map((l) => `${l.quantity}× ${l.name}`).join(', ')}</Text>
            <Text style={[ui.text, { textAlign: 'center' }]}>Els diners tornaran al saldo de la polsera.</Text>
          </ScrollView>
          <ErrorText message={error} />
          <View style={{ padding: 16, gap: sizes.gap }}>
            <BigButton label="Sí, anul·la la venda" tone="danger" busy={busy} onPress={() => void voidSale(confirming)} />
            <BigButton label="No, torna enrere" disabled={busy} onPress={goBack} />
          </View>
        </Screen>
      </Modal>
    );
  }

  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <Screen>
        <Header title="Últimes operacions" right={<BigButton label="Tanca" tone="ghost" onPress={close} style={local.headerButton} />} />
        <ErrorText message={listError} />
        <FlatList
          data={withUncertainVoids(items ?? [], uncertain)}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16, gap: 10 }}
          ListEmptyComponent={<Text style={ui.muted}>{items ? 'Encara no hi ha operacions.' : listError ? 'No s’han pogut carregar. Tanca i torna-ho a provar.' : 'Carregant…'}</Text>}
          renderItem={({ item }) => {
            const canVoid = item.type === 'sale' && !item.voidedByMovementId;
            return (
              <View style={local.row}>
                <View style={{ flex: 1 }}>
                  <Text style={ui.text}>
                    {MOVEMENT_TYPE_LABELS[item.type]} · {formatEuros(item.amountCents)}
                    {item.voidedByMovementId ? ' · anul·lada' : uncertain.has(item.id) ? ' · anul·lació sense confirmar' : ''}
                  </Text>
                  <Text style={ui.muted} numberOfLines={1}>
                    {new Date(item.createdAt).toLocaleTimeString('ca-ES', { hour: '2-digit', minute: '2-digit' })} ·{' '}
                    {item.lines.map((l) => `${l.quantity}× ${l.name}`).join(', ')}
                  </Text>
                </View>
                {canVoid && <BigButton label={uncertain.has(item.id) ? 'Repeteix' : 'Anul·la'} tone="danger" disabled={busy} onPress={() => choose(item)} style={{ minWidth: 110 }} />}
              </View>
            );
          }}
        />
      </Screen>
    </Modal>
  );
}

const local = StyleSheet.create({
  headerButton: { minHeight: 44, paddingHorizontal: 12 },
  product: {
    flex: 1,
    minHeight: 110,
    borderRadius: sizes.radius,
    padding: 12,
    justifyContent: 'space-between',
  },
  productName: { color: '#fff', fontSize: 20, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 3 },
  productPrice: { color: '#fff', fontSize: 18, fontWeight: '600', textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 3 },
  qty: {
    position: 'absolute',
    top: 8,
    right: 8,
    minWidth: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  // Al costat del botó d'afegir i no a dins: un lector de pantalla no arriba als botons niats.
  minus: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    width: 56,
    height: 52,
    borderRadius: sizes.radius,
    borderWidth: 1,
    borderColor: colors.ink,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  besideMinus: { marginRight: 56 },
  minusText: { color: colors.ink, fontSize: 32, lineHeight: 36, fontWeight: '800' },
  confirm: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: sizes.gap, padding: 20 },
  confirmAmount: { color: colors.ink, fontSize: sizes.huge, fontWeight: '800' },
  qtyText: { color: colors.ink, fontSize: 18, fontWeight: '800' },
  cart: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: sizes.gap,
    padding: sizes.gap,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.surface,
  },
  total: { color: colors.ink, fontSize: 30, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: sizes.radius, padding: 12 },
});
