# Proposal

## Why

Cada canvi a `main` que toca el servidor aplica migracions i desplega a Supabase sense esperar que acabin les proves: `supabase.yml` i `ci.yml` són independents. Un canvi defectuós podria arribar a producció, també durant un esdeveniment, i el pla gratuït no té còpies automàtiques.

## What Changes

- Desplegar només si les proves del mateix commit han passat.
- Exigir una aprovació manual abans d’aplicar migracions i desplegar.
- Documentar com es congelen els desplegaments i com es fa i es restaura una còpia.

## Capabilities

### New Capabilities

- `desplegament`: condicions per publicar l’API i el backoffice, i recuperació

### Modified Capabilities

Cap.

## Impact

`.github/workflows/supabase.yml`, `backoffice-pages.yml` i `docs/supabase.md`. Cal crear un entorn protegit al repositori de GitHub, cosa que ha de fer la persona propietària.
