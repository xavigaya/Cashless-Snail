# Proposal

## Why

Cada canvi a `main` que toca el servidor aplica migracions i desplega a Supabase sense esperar que acabin les proves: `supabase.yml` i `ci.yml` són independents. El mateix passa amb el backoffice. Un canvi defectuós podria arribar a producció, també durant un esdeveniment.

## What Changes

- Desplegar l’API i el backoffice només si les proves del mateix commit han passat.
- Exigir una aprovació manual a cada desplegament, també als que s’inicien a mà.
- Aturar el desplegament si l’aprovació no està configurada a GitHub, si no és des de `main` o si n’hi ha un de més nou.
- Documentar com s’aprova i com es congelen els desplegaments.

La còpia i la restauració van al canvi `copia-i-restauracio`.

## Capabilities

### New Capabilities

- `desplegament`: condicions per publicar l’API i el backoffice

### Modified Capabilities

Cap.

## Impact

`.github/workflows/`, `.github/scripts/` i `docs/supabase.md`. No canvia l’API, la base de dades ni les aplicacions. La persona propietària ha de configurar dos entorns protegits a GitHub **abans** de fusionar el canvi; si no, els desplegaments s’aturen.
