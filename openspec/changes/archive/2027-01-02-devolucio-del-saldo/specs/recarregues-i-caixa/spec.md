## ADDED Requirements

### Requirement: Devolució a taquilla
Només un `box_office`, en un terminal de taquilla, amb connexió i amb la caixa oberta pel mateix operador, SHALL poder retornar saldo, en efectiu i dins del període. L’esdeveniment pot estar actiu o tancat.

#### Scenario: Import clar abans d’acceptar
- **GIVEN** una polsera amb 8 € pagats, un cost d’1 € i el període obert
- **WHEN** l’operador tria retornar el saldo
- **THEN** la pantalla mostra 8 € de saldo, 1 € de cost i 7 € a lliurar, i demana confirmació

#### Scenario: Esdeveniment tancat
- **GIVEN** un esdeveniment tancat i el període de devolució obert
- **WHEN** un taquiller obre la caixa i retorna un saldo
- **THEN** la devolució es registra, però les recàrregues continuen responent `EVENT_NOT_ACTIVE`

#### Scenario: Fora del període
- **WHEN** es demana una devolució abans de l’inici o després del final del període
- **THEN** l’API respon `REFUNDS_NOT_OPEN` i la pantalla indica les dates

#### Scenario: Condicions o saldo canviats
- **GIVEN** una pantalla que mostra 7 € a lliurar
- **WHEN** abans de confirmar canvia el saldo o el cost
- **THEN** l’API respon `REFUND_CHANGED`, no es registra res i es mostra l’import nou

### Requirement: Devolució amb resultat incert
El terminal SHALL indicar que es lliuri l’efectiu només quan el servidor ha confirmat la devolució. Una devolució sense confirmar MUST conservar-se i repetir-se amb el mateix identificador.

#### Scenario: Resposta perduda
- **GIVEN** una devolució de 7 € registrada sense que el terminal en rebi la resposta
- **WHEN** l’operador la repeteix, encara que el període ja s’hagi acabat
- **THEN** es retorna el resultat original i la pantalla indica lliurar 7 € només si encara no s’havien lliurat

#### Scenario: L’app es tanca abans de llegir l’import
- **GIVEN** una devolució confirmada i l’app que es tanca amb el missatge de lliurar l’efectiu encara a la pantalla
- **WHEN** es torna a llegir la polsera
- **THEN** la devolució consta sense confirmar i, en repetir-la, es retorna el resultat original

#### Scenario: Anul·lada abans de repetir-la
- **GIVEN** una devolució registrada sense resposta que un administrador ja ha anul·lat
- **WHEN** l’operador la repeteix
- **THEN** la pantalla indica que no es lliurin diners i que el saldo ha tornat a la polsera

#### Scenario: Caixa diferent
- **GIVEN** una devolució registrada sense resposta en un torn que ja s’ha tancat
- **WHEN** es repeteix en un altre torn
- **THEN** la pantalla indica que no es lliurin diners d’aquest calaix i que s’avisi el responsable

#### Scenario: Sense connexió
- **WHEN** es demana una devolució i el servidor no respon
- **THEN** la pantalla indica que encara no es lliurin diners

### Requirement: Devolucions a la caixa
L’efectiu esperat del torn SHALL restar l’efectiu retornat i tornar-lo a sumar si la devolució s’anul·la mentre el torn és obert.

#### Scenario: Tancament amb una devolució
- **GIVEN** un fons de 50 €, una recàrrega de 20 € en efectiu i una devolució de 7 €
- **WHEN** es tanca la caixa
- **THEN** l’efectiu esperat és de 63 €

#### Scenario: Devolució anul·lada
- **GIVEN** el mateix torn encara obert
- **WHEN** s’anul·la la devolució
- **THEN** l’efectiu esperat és de 70 €
