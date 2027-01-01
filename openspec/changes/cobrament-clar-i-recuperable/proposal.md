# Proposal

## Why

En una barra amb pressa hi ha errors difícils de veure o corregir: una lectura NFC fallida no dona cap avís, no es pot treure una sola unitat de la cistella, **Anul·la** actua amb un sol toc, i el text blanc sobre la pantalla taronja té un contrast de 2,2:1.

## What Changes

- Avisar quan una lectura NFC falla o tarda, i oferir el QR o el codi.
- Permetre treure una unitat de la cistella.
- Demanar confirmació abans d’anul·lar, amb l’import i els productes.
- Millorar el contrast dels resultats i no tancar sol l’avís de venda sense connexió.

## Capabilities

### New Capabilities

Cap.

### Modified Capabilities

- `vendes`: cistella, confirmació d’anul·lació i llegibilitat
- `terminals-i-lectura`: resposta a una lectura fallida

## Impact

`apps/tpv`: `SellScreen.tsx`, `WristbandReader.tsx`, `components.tsx` i `theme.ts`. Sense canvis a l’API.
