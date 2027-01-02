# Proposal

## Why

El backoffice publicat a GitHub Pages i l’API de Supabase són en dominis diferents, i l’API no inclou `DELETE` als mètodes CORS permesos (`apps/api/src/http/app.ts:55`). El navegador bloqueja els botons **Esborra** i l’usuari hi veu «No es pot connectar amb el servidor». Les proves no ho detecten perquè no passen per un navegador.

## What Changes

- Permetre `DELETE` als orígens ja autoritzats.
- Afegir una prova de la petició prèvia (preflight) per a cada mètode que fa servir el backoffice.

## Capabilities

### New Capabilities

Cap.

### Modified Capabilities

- `administracio-esdeveniments`: ús del backoffice des d’un altre domini

## Impact

Una línia de configuració a `apps/api` i una prova. Cap canvi de permisos: esborrar continua exigint sessió i permís sobre l’esdeveniment.
