import { useState } from 'react';
import { EVENT_STATUS_LABELS, EVENT_STATUSES, type EventStatus } from '@cashless/shared';
import { api } from '../../api';
import { Field, Form, fromLocalInput, MoneyInput, Section, toLocalInput, useAction } from '../../ui';
import { useEventContext } from './EventLayout';

/** Data del camp, o null si és buit. Si no s'ha editat, es conserva l'original: el camp no té segons ni zona horària. */
const periodDate = (value: string, original: string | null): string | null => {
  if (original && value === toLocalInput(original)) return original;
  return value ? fromLocalInput(value) : null;
};

export function SettingsTab() {
  const { event, reloadEvent } = useEventContext();
  const [name, setName] = useState(event.name);
  const [status, setStatus] = useState<EventStatus>(event.status);
  const [startsAt, setStartsAt] = useState(toLocalInput(event.startsAt));
  const [endsAt, setEndsAt] = useState(toLocalInput(event.endsAt));
  const [price, setPrice] = useState<number | null>(event.wristbandPriceCents);
  const [deposit, setDeposit] = useState<number | null>(event.wristbandDepositCents);
  const [maxBalance, setMaxBalance] = useState<number | null>(event.maxBalanceCents);
  const [offlineLimit, setOfflineLimit] = useState<number | null>(event.offlineSaleLimitCents);
  const [refundsFrom, setRefundsFrom] = useState(event.refundsFrom ? toLocalInput(event.refundsFrom) : '');
  const [refundsUntil, setRefundsUntil] = useState(event.refundsUntil ? toLocalInput(event.refundsUntil) : '');
  const [refundFee, setRefundFee] = useState<number | null>(event.refundFeeCents);
  const [saved, setSaved] = useState(false);
  const { error, busy, run } = useAction();

  return (
    <Section title="Configuració de l’esdeveniment">
      <Form
        submitLabel="Desa els canvis"
        busy={busy}
        error={error}
        onSubmit={async () => {
          setSaved(false);
          const ok = await run(() =>
            api.patch(`/events/${event.id}`, {
              name,
              status,
              startsAt: fromLocalInput(startsAt),
              endsAt: fromLocalInput(endsAt),
              wristbandPriceCents: price ?? 0,
              wristbandDepositCents: deposit ?? 0,
              maxBalanceCents: maxBalance ?? event.maxBalanceCents,
              offlineSaleLimitCents: offlineLimit ?? 0,
              refundsFrom: periodDate(refundsFrom, event.refundsFrom),
              refundsUntil: periodDate(refundsUntil, event.refundsUntil),
              refundFeeCents: refundFee ?? 0,
            }),
          );
          if (ok) {
            setSaved(true);
            await reloadEvent();
          }
        }}
      >
        <Field label="Nom">
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Field label="Estat" hint="Només en estat «Actiu» es pot vendre i recarregar. Amb «Tancat» es pot continuar retornant saldo, dins del període.">
          <select value={status} onChange={(e) => setStatus(e.target.value as EventStatus)}>
            {EVENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {EVENT_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Inici">
          <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required />
        </Field>
        <Field label="Final">
          <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} required />
        </Field>
        <Field label="Preu de la polsera (€)">
          <MoneyInput cents={price} onChange={setPrice} />
        </Field>
        <Field label="Fiança (€)">
          <MoneyInput cents={deposit} onChange={setDeposit} />
        </Field>
        <Field label="Saldo màxim per polsera (€)">
          <MoneyInput cents={maxBalance} onChange={setMaxBalance} required />
        </Field>
        <Field
          label="Límit sense connexió (€)"
          hint="Si una barra perd la xarxa, pot cobrar fins a aquest import per venda i per polsera. Si el saldo no arribava, la polsera queda amb deute. 0 = no es cobra sense connexió."
        >
          <MoneyInput cents={offlineLimit} onChange={setOfflineLimit} />
        </Field>
        <Field
          label="Devolució del saldo: inici"
          hint="Sense dates, la taquilla no retorna saldo. Abans de l’inici, comprova que cap mòbil tingui vendes pendents d’enviar: si arriben després, la polsera quedaria amb deute."
        >
          <input type="datetime-local" value={refundsFrom} onChange={(e) => setRefundsFrom(e.target.value)} required={refundsUntil !== ''} />
        </Field>
        <Field label="Devolució del saldo: final">
          <input type="datetime-local" value={refundsUntil} onChange={(e) => setRefundsUntil(e.target.value)} required={refundsFrom !== ''} />
        </Field>
        <Field label="Cost de cada devolució (€)" hint="Es descompta de l’efectiu que es lliura. Si el saldo no el supera, no es retorna res.">
          <MoneyInput cents={refundFee} onChange={setRefundFee} />
        </Field>
      </Form>
      {saved && <p className="muted">Canvis desats.</p>}
    </Section>
  );
}
