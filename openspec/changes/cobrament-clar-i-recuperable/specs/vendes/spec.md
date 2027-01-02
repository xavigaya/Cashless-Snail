## ADDED Requirements

### Requirement: Correcció de la cistella
El terminal SHALL permetre treure una unitat d’un producte sense buidar la cistella, amb un botó a la casella del producte que només es mostra si n’hi ha a la cistella.

#### Scenario: Una cervesa de més
- **WHEN** hi ha 3 cerveses i 1 aigua i l’operador treu una cervesa
- **THEN** queden 2 cerveses i 1 aigua, i el total s’actualitza

#### Scenario: Correcció després d’una venda sense confirmar
- **GIVEN** una venda sense confirmar que el servidor havia registrat
- **WHEN** l’operador treu un producte sense buidar la cistella, el torna a afegir i cobra la mateixa polsera
- **THEN** la venda conserva l’identificador i no es cobra dues vegades

#### Scenario: Cistella buidada unitat per unitat
- **GIVEN** una venda sense confirmar
- **WHEN** l’operador treu totes les unitats de la cistella
- **THEN** la venda següent és una altra i té un identificador nou, igual que amb «Esborra»

### Requirement: Confirmació d’anul·lació
El terminal SHALL demanar confirmació abans d’anul·lar una venda, mostrant-ne l’import, l’hora i els productes.

#### Scenario: Toc accidental
- **WHEN** el cap de barra toca «Anul·la» i després cancel·la
- **THEN** no s’envia cap anul·lació

### Requirement: Anul·lació sense resposta
Si no se sap si una anul·lació s’ha registrat, el terminal SHALL indicar-ho i permetre repetir-la. Si el servidor respon que la venda ja estava anul·lada, MUST mostrar-ho com a fet.

#### Scenario: Resposta perduda
- **WHEN** el servidor registra l’anul·lació però la resposta no arriba
- **THEN** el terminal mostra que l’anul·lació està sense confirmar i no diu que no s’hagi fet
- **AND** ho continua indicant a la llista d’operacions fins que se’n confirmi el resultat

#### Scenario: Repetició
- **GIVEN** una anul·lació sense confirmar que el servidor havia registrat
- **WHEN** es repeteix
- **THEN** el terminal la mostra com a feta i els diners només s’han retornat una vegada

### Requirement: Resultats llegibles
El text dels resultats SHALL tenir un contrast mínim de 4,5:1 amb el fons. Els resultats amb avís (pantalla taronja) MUST quedar visibles fins que l’operador els toqui.

#### Scenario: Venda sense connexió
- **WHEN** es mostra la pantalla taronja
- **THEN** el text és llegible i la pantalla no es tanca sola

#### Scenario: Activació amb el preu canviat
- **WHEN** el servidor registra un import diferent del que mostrava l’app
- **THEN** l’avís queda visible fins que l’operador el toca
