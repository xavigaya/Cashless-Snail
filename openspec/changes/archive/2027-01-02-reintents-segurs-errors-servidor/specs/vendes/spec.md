## ADDED Requirements

### Requirement: Identificador conservat amb resultat incert
El terminal SHALL conservar l’identificador d’una venda quan la resposta sigui un error 5xx, i MUST reutilitzar-lo si es repeteix la mateixa venda amb la mateixa polsera.

#### Scenario: Venda registrada amb resposta 504
- **WHEN** el servidor registra la venda però el terminal rep un 504, i l’operador repeteix la mateixa venda
- **THEN** la petició porta el mateix identificador i el saldo es descompta una sola vegada

#### Scenario: Error 500
- **WHEN** el servidor respon 500
- **THEN** la pantalla indica que el resultat no s’ha pogut confirmar i demana repetir el cobrament amb la mateixa polsera

#### Scenario: Canvi entre NFC i codi amb resultat incert
- **GIVEN** una venda incerta feta llegint la polsera per NFC
- **WHEN** l’operador repeteix la mateixa cistella llegint un QR o un codi
- **THEN** no s’envia cap venda i la pantalla demana llegir la polsera com la primera vegada, o buidar la cistella si és una altra persona
