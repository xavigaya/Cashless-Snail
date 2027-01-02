# Proposal

## Why

La revisió amb Codex del TPV va trobar tres casos en què la pantalla pot no correspondre al que ha registrat el servidor:

1. **Import d’una activació.** El servidor cobra el preu i la fiança vigents, però la pantalla diu de cobrar els que l’app va llegir en arrencar o en canviar d’operador. Si es canvien durant un torn, totes les activacions següents poden indicar un import equivocat i la caixa no quadra.
2. **Operació incerta oblidada.** En repetir una operació incerta, l’app dona per fet que qualsevol error 409 o 422 vol dir que no estava registrada. No és cert per a `MOVEMENT_CONFLICT`, que vol dir el contrari, ni per a una resposta que no és de la nostra API. Llavors es podria tornar a cobrar amb un identificador nou.
3. **Descart que no es desa.** Si el mòbil no pot escriure, *Descarta* sembla que funciona, però en reiniciar l’app l’operació reapareix i es pot repetir.

Són lectures del codi; la tasca 1 les ha de reproduir amb proves que fallin.

## What Changes

- La pantalla indica l’import registrat pel servidor i avisa si no és el que s’esperava.
- Una operació incerta només es dona per no registrada amb els codis d’error que el llibre retorna després de mirar l’identificador.
- Un descart que no es pot desar no es dona per fet.

## Capabilities

### New Capabilities

Cap.

### Modified Capabilities

- `recarregues-i-caixa`: import de l’activació, descart i errors en repetir
- `vendes`: errors en repetir una venda incerta

## Impact

Només el TPV: `api.ts`, `attempts.ts`, `feedback.ts`, `App.tsx` i `BoxOfficeScreen.tsx`. No canvia l’API ni la base de dades. Cal distribuir una versió nova de l’app.
