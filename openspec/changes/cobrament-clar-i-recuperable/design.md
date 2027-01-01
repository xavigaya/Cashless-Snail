# Design

## Context

`readWristbandUid` retorna `null` tant si es cancel·la com si falla, i el bucle torna a començar en silenci. Els contrastos actuals del text blanc són 3,4:1 (verd), 2,2:1 (taronja) i 4,5:1 (vermell).

## Goals / Non-Goals

**Goals:** que l’operador sàpiga què passa i pugui corregir-ho. **Non-Goals:** redisseny visual o canvi de flux.

## Decisions

- **Distingir cancel·lació, error i UID no vàlid** en el resultat de la lectura.
- **Mantenir els colors amb significat** (verd, taronja, vermell) i ajustar-ne el to o el color del text.
- Els 8 segons són una proposta que s’ha de validar a l’assaig.

## Risks / Trade-offs

- [Una confirmació alenteix l’anul·lació] → és una acció poc freqüent i mou diners.
- [Si es decideix una PWA, part d’aquest codi es reescriurà] → els requisits continuen sent vàlids.
