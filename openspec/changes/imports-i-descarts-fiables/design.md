# Design

## Context

Amplia `reintents-segurs-errors-servidor`, ja arxivat. El servidor ja retorna els moviments de cada activació, també quan en reconeix una de repetida.

## Goals / Non-Goals

**Goals:** que el que es cobra, el que es descarta i el que es dona per no registrat coincideixi amb el llibre. **Non-Goals:** canviar l’API, impedir canvis de preu durant un esdeveniment, recuperar dades malmeses del mòbil.

## Decisions

- **L’import d’una activació és la suma dels seus moviments** (`wristband_fee` i `deposit`) a la resposta. Alternativa: enviar l’import esperat i que el servidor rebutgi l’activació si ha canviat; permetria avisar el client abans de registrar, però canvia l’API i les versions antigues de l’app no ho farien.
- **Si l’import no és l’esperat, s’avisa i es torna a llegir el context del terminal**, perquè la pròxima activació ja mostri el preu nou. Mentrestant els botons queden bloquejats, com a màxim els 10 segons d’espera d’una petició. Si aquesta lectura falla, no afecta l’activació feta.
- **Llista tancada de codis que demostren que no s’ha registrat**: `INSUFFICIENT_BALANCE`, `WRISTBAND_BLOCKED`, `WRISTBAND_NOT_FOUND`, `WRISTBAND_NOT_ACTIVATED`, `WRISTBAND_IN_DEBT`, `EVENT_NOT_ACTIVE`, `PRODUCT_UNAVAILABLE`, `MAX_BALANCE_EXCEEDED`, `ALREADY_ACTIVATED` i `SHIFT_NOT_OPEN`. En vendes, recàrregues i activacions, el llibre els retorna després de mirar l’identificador. Qualsevol altre codi, o un de nou, manté la incertesa: és l’error menys perjudicial.
- **`MOVEMENT_CONFLICT` té un missatge propi.** Repetir no el resoldrà mai: cal mirar els moviments i avisar el responsable.
- **Esborrar després d’una confirmació continua tolerant errors d’escriptura**, perquè repetir una operació confirmada no la duplica. Un descart o un rebuig, en canvi, primer es desa i després es treu de la memòria: repetir-los sí que la podria registrar.
- **Les operacions que només es poden descartar s’anoten a `SecureStore`**, independent del magatzem de les operacions: cal anotar-les justament quan aquest no deixa escriure. Així el bloqueig sobreviu a un reinici.

## Risks / Trade-offs

- [El client pot haver pagat l’import antic abans de veure l’avís] → l’avís mostra els dos imports perquè es pugui regularitzar al moment. Es recomana no canviar preus durant l’esdeveniment.
- [Més casos queden com a incerts] → a la taquilla es poden descartar; a la barra, buidant la cistella.
- [Un mòbil que no pot escriure no pot descartar] → la polsera queda bloquejada en aquell mòbil, que ja no podia operar: cal fer-ne servir un altre.
- [Si fallen alhora els dos magatzems del mòbil i es reinicia l’app, una operació rebutjada torna a oferir «Repeteix»] → acceptat: no queda cap lloc on anotar-ho. En repetir-la, la pantalla indica què cal cobrar, i coincideix amb el que es registra.
- [Si falla només `SecureStore` i es reinicia l’app, una operació en conflicte torna a oferir «Repeteix»] → acceptat: el servidor respon sempre el mateix conflicte, sense registrar ni cobrar res, i l’app la torna a bloquejar.
