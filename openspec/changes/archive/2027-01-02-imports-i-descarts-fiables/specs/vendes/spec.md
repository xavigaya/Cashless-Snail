## ADDED Requirements

### Requirement: Errors en repetir una venda incerta
En repetir una venda incerta, el terminal SHALL oblidar-ne l’identificador només si la resposta és un error de negoci que l’API retorna després de comprovar-lo.

#### Scenario: Saldo insuficient en repetir
- **GIVEN** una venda incerta
- **WHEN** es repeteix i l’API respon `INSUFFICIENT_BALANCE`
- **THEN** es mostra «Saldo insuficient» i un cobrament posterior fa servir un identificador nou

#### Scenario: Resposta que no és de l’API
- **GIVEN** una venda incerta
- **WHEN** es repeteix i arriba un 409 o un 422 sense el format de l’API
- **THEN** la venda continua incerta i el cobrament següent porta el mateix identificador

#### Scenario: Identificador ja registrat amb altres dades
- **GIVEN** una venda incerta
- **WHEN** es repeteix i l’API respon `MOVEMENT_CONFLICT`
- **THEN** la venda continua incerta, i la pantalla demana no tornar a cobrar i avisar el responsable
