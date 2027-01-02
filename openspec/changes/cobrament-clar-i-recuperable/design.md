# Design

## Context

`readWristbandUid` retorna `null` tant si es cancel·la com si falla, i el bucle torna a començar en silenci. Els contrastos actuals del text blanc són 3,4:1 (verd), 2,2:1 (taronja) i 4,5:1 (vermell).

## Goals / Non-Goals

**Goals:** que l’operador sàpiga què passa i pugui corregir-ho. **Non-Goals:** redisseny visual o canvi de flux.

## Decisions

- **Distingir cancel·lació, error i UID no vàlid** en el resultat de la lectura.
- **Mantenir els colors amb significat** (verd, taronja, vermell) i ajustar-ne el to o el color del text.
- Els 8 segons són una proposta que s’ha de validar a l’assaig.

- **Botó − a la casella del producte**, al costat i no dins del botó d’afegir: un lector de pantalla no arriba als botons niats.
- **La pantalla taronja fa servir text fosc**; la verda i la vermella, un to més fosc amb text blanc. La proporció es calcula en una prova.
- **Cada lectura espera que s’hagi tancat l’anterior**: la llibreria triga fins a un segon a deixar l’antena, i podria deixar sorda la lectura següent.

- **Buidar la cistella és començar una altra venda**, amb «Esborra» o amb el botó −. Mentre hi quedi algun producte, corregir-la conserva els intents sense confirmar.

## Risks / Trade-offs

- [Una confirmació alenteix l’anul·lació] → és una acció poc freqüent i mou diners.
- [Si es decideix una PWA, part d’aquest codi es reescriurà] → els requisits continuen sent vàlids.
- [A iOS, la llibreria dona la sessió NFC per tancada abans que el sistema ho confirmi, i una lectura immediata podria quedar aturada. A més, si la polsera s’aparta massa aviat, hi torna a provar sense avisar l’app] → acceptat: ara només es distribueix la versió d’Android. Abans de publicar-ne una per a iOS cal esperar l’esdeveniment de tancament, rebre l’avís d’interrupció de la capa nativa i provar-ho en un iPhone. El codi d’iOS només s’ha provat amb el lector simulat.
