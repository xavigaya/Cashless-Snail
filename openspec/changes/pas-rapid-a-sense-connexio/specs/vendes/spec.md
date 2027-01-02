## MODIFIED Requirements

### Requirement: Reintents del terminal per fallada de xarxa
El terminal SHALL reintentar una venda sense resposta amb el mateix identificador, amb una espera total màxima de 6 segons abans d’aplicar el flux de venda sense connexió. Després d’una venda sense resposta, i fins que una petició torni a tenir èxit, l’espera màxima SHALL ser de 2 segons.

**Evidència:** pendent d’implementar.

#### Scenario: Xarxa caiguda
- **WHEN** cap intent rep resposta
- **THEN** el terminal passa al flux de venda sense connexió abans de 6 segons

#### Scenario: Segona venda sense xarxa
- **WHEN** la venda anterior tampoc no va rebre resposta
- **THEN** el terminal passa al flux sense connexió abans de 2 segons

#### Scenario: Resposta tardana
- **WHEN** el servidor registra la venda després que el terminal l’hagi desada com a pendent
- **THEN** la sincronització no la duplica

## ADDED Requirements

### Requirement: Estat durant el cobrament
El terminal SHALL mostrar una pantalla d’espera des que llegeix la polsera fins al resultat, i MUST indicar si l’última comunicació amb el servidor ha fallat.

#### Scenario: Cobrament en curs
- **WHEN** la polsera s’ha llegit i encara no hi ha resultat
- **THEN** la pantalla mostra que s’està cobrant i no permet tocar productes
