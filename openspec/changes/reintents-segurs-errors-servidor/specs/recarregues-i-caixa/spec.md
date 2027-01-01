## ADDED Requirements

### Requirement: Recàrrega i activació amb resultat incert
El terminal SHALL conservar l’identificador d’una recàrrega o activació després d’una fallada de xarxa o d’un error 5xx, encara que l’operador torni a llegir la mateixa polsera, fins que l’operació es confirmi o l’operador la descarti explícitament.

#### Scenario: Recàrrega registrada sense resposta
- **WHEN** el servidor registra una recàrrega de 10 €, el terminal no en rep la resposta i l’operador torna a llegir la polsera i repeteix la recàrrega
- **THEN** es retorna el resultat original i la polsera rep 10 €, no 20 €
