## ADDED Requirements

### Requirement: Recàrrega i activació amb resultat incert
El terminal SHALL conservar l’identificador d’una recàrrega o activació després d’una fallada de xarxa o d’un error 5xx, encara que l’operador torni a llegir la mateixa polsera, fins que l’operació es confirmi o l’operador la descarti explícitament.

#### Scenario: Recàrrega registrada sense resposta
- **WHEN** el servidor registra una recàrrega de 10 €, el terminal no en rep la resposta i l’operador torna a llegir la polsera i repeteix la recàrrega
- **THEN** es retorna el resultat original i la polsera rep 10 €, no 20 €

#### Scenario: El mòbil no pot desar l’operació
- **GIVEN** un mòbil que no pot escriure al seu emmagatzematge
- **WHEN** l’operador prem recarregar o activar
- **THEN** no s’envia cap petició i la pantalla indica que no s’ha cobrat res

#### Scenario: El mòbil no pot llegir les operacions pendents
- **GIVEN** operacions sense confirmar desades i una lectura de l’emmagatzematge que falla
- **WHEN** l’operador llegeix una polsera
- **THEN** no es pot operar fins que una lectura posterior funcioni, i les operacions desades es conserven

#### Scenario: Operacions pendents malmeses
- **GIVEN** operacions desades que no es poden interpretar
- **WHEN** l’operador llegeix una polsera
- **THEN** no es pot operar, les dades no se sobreescriuen i la pantalla demana avisar el responsable

#### Scenario: Canvi de polsera durant l’enviament
- **GIVEN** una recàrrega de la polsera A que espera resposta
- **WHEN** l’operador intenta passar a una altra polsera
- **THEN** no és possible fins que arribi el resultat de la polsera A
