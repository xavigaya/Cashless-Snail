## ADDED Requirements

### Requirement: Correcció de la cistella
El terminal SHALL permetre treure una unitat d’un producte sense buidar la cistella.

#### Scenario: Una cervesa de més
- **WHEN** hi ha 3 cerveses i 1 aigua i l’operador treu una cervesa
- **THEN** queden 2 cerveses i 1 aigua, i el total s’actualitza

### Requirement: Confirmació d’anul·lació
El terminal SHALL demanar confirmació abans d’anul·lar una venda, mostrant-ne l’import, l’hora i els productes.

#### Scenario: Toc accidental
- **WHEN** el cap de barra toca «Anul·la» i després cancel·la
- **THEN** no s’envia cap anul·lació

### Requirement: Resultats llegibles
El text dels resultats SHALL tenir un contrast mínim de 4,5:1 amb el fons. El resultat d’una venda sense connexió MUST quedar visible fins que l’operador el toqui.

#### Scenario: Venda sense connexió
- **WHEN** es mostra la pantalla taronja
- **THEN** el text és llegible i la pantalla no es tanca sola
