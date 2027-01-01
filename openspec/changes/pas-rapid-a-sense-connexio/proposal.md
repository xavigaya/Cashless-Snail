# Proposal

## Why

Si la xarxa no respon, el TPV fa 3 intents de fins a 10 segons abans d’oferir la venda sense connexió: uns 32 segons per client, i es repeteix a cada venda. Afecta caixers i cambrers amb cua, just quan la cobertura falla.

## What Changes

- Limitar a 6 segons l’espera total abans d’aplicar el flux sense connexió.
- Mentre el servidor continuï sense respondre, no repetir tota l’espera a cada venda.
- Mostrar l’estat de la connexió i una pantalla d’espera durant el cobrament.

## Capabilities

### New Capabilities

Cap.

### Modified Capabilities

- `vendes`: temps i reintents d’una venda sense resposta

## Impact

`apps/tpv/src/api.ts` i `SellScreen.tsx`. Depèn de `reintents-segurs-errors-servidor`. El valor de 6 segons és una proposta que cal validar amb cobertura real.
