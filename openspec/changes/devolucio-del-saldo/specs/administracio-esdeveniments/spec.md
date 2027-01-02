## ADDED Requirements

### Requirement: Condicions de devolució
Un administrador amb permís SHALL poder definir l’inici i el final del període de devolució i un cost fix per devolució. Sense període definit, MUST no haver-hi devolucions.

#### Scenario: Esdeveniment sense període
- **GIVEN** un esdeveniment sense període de devolució
- **WHEN** es demana una devolució
- **THEN** l’API respon `REFUNDS_NOT_OPEN` i el saldo no canvia

#### Scenario: Període incorrecte
- **WHEN** es desa un període amb només una de les dues dates, o amb el final anterior a l’inici
- **THEN** l’API respon amb un error de validació

### Requirement: Devolucions al resum
El resum de l’esdeveniment SHALL mostrar l’efectiu retornat i els costos de gestió cobrats, nets d’anul·lacions.

#### Scenario: Devolució amb cost
- **GIVEN** una devolució de 8 € de saldo amb 1 € de cost
- **WHEN** es consulta el resum
- **THEN** hi consten 7 € retornats i 1 € de costos, i el saldo pendent ha baixat 8 €

#### Scenario: Devolució anul·lada
- **WHEN** s’anul·la aquella devolució
- **THEN** el resum deixa de comptar els 7 € i l’1 €
