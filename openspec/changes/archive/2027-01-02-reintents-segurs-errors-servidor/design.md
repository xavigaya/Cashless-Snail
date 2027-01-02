# Design

## Context

El servidor ja és idempotent per identificador i dona el mateix hash a la venda amb connexió i sense. El problema és només al client, que considera incerta únicament l’absència de resposta (`statusCode === 0`).

## Goals / Non-Goals

**Goals:** cap cobrament duplicat després d’un resultat incert; continuïtat de la barra si el servei no respon.

**Non-Goals:** taquilla sense connexió, canvis a l’API o al límit.

## Decisions

- **Tres classes de resultat al client:** confirmat (2xx), rebutjat (4xx) i incert (sense resposta o 5xx). Només els dos primers alliberen l’identificador. Alternativa descartada: consultar l’estat abans de cada reintent, perquè afegeix una crida que també pot fallar.
- **Només 502, 503 i 504 passen a sense connexió.** Un 500 pot ser un error del programa i es podria repetir en totes les vendes: es mostra com a incert.
- **A la taquilla, la clau de l’operació inclou la polsera.** Avui l’identificador s’esborra en llegir qualsevol polsera.

- **Un 4xx no sempre resol un intent incert.** Un 401 o un 429 en un reintent es responen abans de mirar l’identificador: només 409, 422 i `WRISTBAND_NOT_FOUND` demostren que l’operació no estava registrada.
- **Les operacions de taquilla es desen al mòbil abans d’enviar-les**, i bloquegen altres cobraments d’aquella polsera fins que es repeteixen o es descarten. Les vendes incertes es conserven mentre no canviï la cistella ni se surti de la sessió.
- **L’obertura de l’app i el catàleg** també fan servir les dades desades amb 502, 503 i 504.
- **Sense desar, no s’envia.** Si el mòbil no pot desar l’operació de taquilla, no es cobra. Si no pot llegir o interpretar les pendents, es torna a provar a la lectura següent i mentrestant no s’opera.
- **Una venda incerta només es repeteix amb el mateix tipus de lectura.** Sense servidor, el terminal no pot saber si un UID i un codi són la mateixa polsera, i la referència forma part del `request_hash`. Alternativa descartada: consultar el saldo per relacionar-los, perquè afegeix una crida que també pot fallar.

## Risks / Trade-offs

- [Dues recàrregues iguals i volgudes a la mateixa polsera després d’un error] → el resultat repetit s’ha d’indicar a la pantalla (`replayed`), i es pot descartar l’operació incerta.
- [Més vendes sense connexió durant una incidència] → el límit per polsera no canvia.
