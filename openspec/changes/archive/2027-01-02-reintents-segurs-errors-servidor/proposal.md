# Proposal

## Why

Quan el servidor respon amb un error 5xx, el TPV descarta l’identificador de l’operació i no ofereix la venda sense connexió (`apps/tpv/src/api.ts`, `SellScreen.tsx`, `BoxOfficeScreen.tsx`). Si el servidor ja havia registrat l’operació, el reintent manual podria cobrar-la dues vegades. I si el servidor falla amb 503, la barra no pot cobrar, encara que el mode sense connexió existeixi.

## What Changes

- Conservar l’identificador després d’un error 5xx, a vendes, recàrregues i activacions.
- Tractar 502, 503 i 504 com a servidor no disponible: la venda pot continuar sense connexió amb el mateix identificador.
- Mostrar que el resultat és incert, en lloc de dir que no s’ha cobrat.
- No canvia el límit sense connexió ni l’API.

## Capabilities

### New Capabilities

Cap.

### Modified Capabilities

- `vendes`: reintents després d’errors del servidor
- `recarregues-i-caixa`: reintents de recàrregues i activacions
- `vendes-sense-connexio`: pas a mode sense connexió quan el servidor no està disponible

## Impact

`apps/tpv` (client de l’API, pantalles de venda i taquilla). Sense canvis de base de dades ni d’API. Cal distribuir una versió nova de l’app.
