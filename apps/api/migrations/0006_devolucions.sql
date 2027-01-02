-- Devolució del saldo pagat a la taquilla.

-- Sense període definit no hi ha devolucions: els esdeveniments existents queden igual.
ALTER TABLE events
  ADD COLUMN refunds_from timestamptz,
  ADD COLUMN refunds_until timestamptz,
  ADD COLUMN refund_fee_cents integer NOT NULL DEFAULT 0 CHECK (refund_fee_cents BETWEEN 0 AND 100000),
  ADD CONSTRAINT events_refund_period_check CHECK (
    (refunds_from IS NULL) = (refunds_until IS NULL) AND (refunds_until IS NULL OR refunds_until > refunds_from)
  );

-- En un moviment 'refund', amount_cents és l'efectiu lliurat i paid_delta_cents, tot el saldo que surt de la polsera.
-- La diferència és el cost de gestió.
ALTER TABLE movements
  ADD CONSTRAINT movements_refund_check CHECK (type <> 'refund' OR (amount_cents > 0 AND amount_cents <= -paid_delta_cents));
