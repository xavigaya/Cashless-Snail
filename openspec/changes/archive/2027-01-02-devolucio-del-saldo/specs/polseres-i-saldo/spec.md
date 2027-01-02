## ADDED Requirements

### Requirement: Saldo retornable
Una devolució SHALL treure tot el saldo pagat de la polsera i lliurar-ne l’import menys el cost de gestió. El saldo regal MUST no retornar-se ni modificar-se. La polsera ha d’estar activada en l’esdeveniment i no estar bloquejada.

#### Scenario: Saldo pagat i regal
- **GIVEN** una polsera amb 8 € pagats i 3 € de regal, i un cost d’1 €
- **WHEN** es retorna el saldo
- **THEN** es lliuren 7 €, el saldo pagat queda a 0 € i el regal continua en 3 €

#### Scenario: Saldo que no supera el cost
- **GIVEN** un cost d’1 € i una polsera amb 1 € o menys de saldo pagat, o amb deute
- **WHEN** es demana la devolució
- **THEN** l’API respon `NOTHING_TO_REFUND` i el saldo no canvia

#### Scenario: Polsera bloquejada
- **WHEN** es demana la devolució d’una polsera bloquejada
- **THEN** l’API respon `WRISTBAND_BLOCKED` i el saldo no canvia

#### Scenario: Dues taquilles alhora
- **WHEN** dues taquilles demanen alhora la devolució de la mateixa polsera
- **THEN** només se’n registra una

### Requirement: Anul·lació d’una devolució
Només un administrador de l’esdeveniment SHALL poder anul·lar una devolució, amb un moviment invers que torna a la polsera tot el saldo, inclòs el cost.

#### Scenario: Devolució feta per error
- **GIVEN** una devolució de 8 € de saldo amb 1 € de cost
- **WHEN** un administrador l’anul·la
- **THEN** la polsera torna a tenir 8 € i la devolució original es conserva al llibre
