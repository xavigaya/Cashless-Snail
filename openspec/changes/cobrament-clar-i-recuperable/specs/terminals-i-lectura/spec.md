## ADDED Requirements

### Requirement: Resposta a una lectura NFC fallida
L’app SHALL avisar amb text i vibració quan una lectura NFC falli, i MUST destacar el QR i el codi imprès si passen 8 segons sense cap lectura vàlida.

#### Scenario: Polsera retirada massa aviat
- **WHEN** la lectura s’interromp
- **THEN** l’app demana tornar a apropar la polsera i no cobra res

#### Scenario: Polsera retirada amb l’identificador ja llegit
- **WHEN** la polsera s’aparta després que el mòbil n’hagi rebut l’identificador complet
- **THEN** la lectura és vàlida

#### Scenario: Xip que no és vàlid
- **WHEN** s’apropa un xip sense un identificador vàlid
- **THEN** l’app ho indica i continua esperant una polsera

#### Scenario: Polsera que no es llegeix
- **WHEN** passen 8 segons sense cap lectura vàlida
- **THEN** l’app destaca «Escaneja QR» i «Escriu el codi», i continua llegint per NFC
