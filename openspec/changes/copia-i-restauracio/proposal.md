# Proposal

## Why

El pla gratuït de Supabase no fa còpies automàtiques. `docs/supabase.md` explica com fer-ne una, però no com restaurar-la, i no s’ha assajat mai. Si es perdessin les dades durant un esdeveniment, no hi hauria cap garantia de recuperar els saldos.

## What Changes

- Documentar el procediment de còpia i de restauració.
- Assajar la restauració en una base de dades buida i comprovar-ne els saldos.

## Capabilities

### New Capabilities

- `copia-i-restauracio`: còpia, restauració i comprovació de les dades

### Modified Capabilities

Cap.

## Impact

`docs/supabase.md`. Cal un ordinador amb Docker o amb les eines de PostgreSQL. Ha d’estar fet abans del pilot.
