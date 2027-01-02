# Proposal

## Why

El pla gratuït de Supabase no fa còpies automàtiques. `docs/supabase.md` explica com fer-ne una, però no com restaurar-la, i no s’ha assajat mai. Si es perdessin les dades durant un esdeveniment, no hi hauria cap garantia de recuperar els saldos.

## What Changes

- Documentar el procediment de còpia i de restauració.
- Afegir una ordre que fa la còpia xifrada i la comprova restaurant-la.
- Assajar la restauració en una base de dades buida i comprovar-ne els saldos.

## Capabilities

### New Capabilities

- `copia-i-restauracio`: còpia, restauració i comprovació de les dades

### Modified Capabilities

Cap.

## Impact

`scripts/copia/`, `docs/supabase.md`, `.gitignore` i la CI. Cal un ordinador amb PostgreSQL 17 (portàtil a Windows). Ha d’estar fet abans del pilot.
