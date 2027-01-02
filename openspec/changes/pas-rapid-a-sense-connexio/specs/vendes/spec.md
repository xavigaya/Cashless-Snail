## MODIFIED Requirements

### Requirement: Reintents del terminal per fallada de xarxa
El terminal SHALL reintentar una venda sense resposta amb el mateix identificador, amb una espera total màxima de 6 segons abans d’aplicar el flux de venda sense connexió. Després d’una venda sense resposta, i fins que el servidor torni a respondre, l’espera màxima SHALL ser de 2 segons, excepte per a les vendes que no es poden cobrar sense connexió.

**Evidència:** `apps/tpv/src/api.ts`; proves amb temps simulat a `apps/tpv/test/wait.test.ts`.

#### Scenario: Xarxa caiguda
- **WHEN** cap intent rep resposta
- **THEN** el terminal passa al flux de venda sense connexió al cap de 6 segons com a màxim

#### Scenario: Segona venda sense xarxa
- **GIVEN** una venda que no ha rebut resposta
- **WHEN** es fa la venda següent i el servidor continua sense respondre
- **THEN** el terminal passa al flux sense connexió al cap de 2 segons com a màxim

#### Scenario: Resposta tardana
- **WHEN** el servidor registra la venda després que el terminal l’hagi desada com a pendent
- **THEN** la sincronització no la duplica

#### Scenario: Venda per sobre del límit sense connexió
- **GIVEN** una venda anterior sense resposta
- **WHEN** es cobra un import que, sol o amb les vendes pendents de la polsera, supera el límit sense connexió
- **THEN** el terminal espera la resposta fins a 6 segons

#### Scenario: Recuperació en enviar les vendes pendents
- **GIVEN** una venda sense resposta desada com a pendent
- **WHEN** el terminal l’envia en segon pla i el servidor respon
- **THEN** la venda següent torna a tenir una espera màxima de 6 segons

#### Scenario: Taquilla
- **WHEN** una recàrrega o una activació no rep resposta
- **THEN** es mantenen fins a 3 intents de 10 segons, perquè no es poden fer sense connexió

## ADDED Requirements

### Requirement: Estat durant el cobrament
El terminal de barra SHALL mostrar una pantalla d’espera des que llegeix la polsera fins al resultat, i MUST indicar si l’última comunicació amb el servidor ha fallat.

#### Scenario: Cobrament en curs
- **WHEN** la polsera s’ha llegit i encara no hi ha resultat
- **THEN** la pantalla mostra que s’està cobrant i no permet tocar productes

#### Scenario: Sense comunicació
- **GIVEN** una petició que no ha pogut arribar al servidor
- **WHEN** es torna a la pantalla de venda
- **THEN** s’hi indica que no hi ha connexió, fins que el servidor torni a respondre
