# Proposal

## Why

L’organització ha decidit que el saldo que sobra s’ha de poder retornar, amb un possible cost i dins d’un període concret. Avui el tipus de moviment `refund` existeix, però cap ruta ni pantalla el crea (M3 de `docs/revisio/estat-actual.md`).

## What Changes

- Cada esdeveniment defineix el període de devolució i el cost de gestió. Sense període, no hi ha devolucions.
- La taquilla pot retornar en efectiu tot el saldo pagat d’una polsera, menys el cost, dins d’un torn de caixa.
- El backoffice mostra el que s’ha retornat i els costos cobrats, i pot anul·lar una devolució feta per error.

## Capabilities

### New Capabilities

Cap.

### Modified Capabilities

- `administracio-esdeveniments`: condicions de devolució i resum
- `recarregues-i-caixa`: devolució a taquilla, efectiu esperat i resultat incert
- `polseres-i-saldo`: què es pot retornar i com queda al llibre

## Impact

- Base de dades: migració nova amb tres columnes a `events`.
- API: `LedgerService`, `CashService`, configuració i resum de l’esdeveniment, i una ruta nova per al terminal.
- Backoffice: configuració, resum i moviments. TPV: pantalla de taquilla; cal distribuir una versió nova de l’app.
- Les condicions (cost, termini i què passa amb el saldo no reclamat) les ha de validar la gestoria o assessoria abans de cobrar diners reals.
