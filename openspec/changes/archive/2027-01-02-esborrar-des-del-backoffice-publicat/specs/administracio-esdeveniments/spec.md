## ADDED Requirements

### Requirement: Backoffice en un altre domini
L’API SHALL permetre, als orígens configurats, tots els mètodes que fa servir el backoffice: `GET`, `POST`, `PATCH` i `DELETE`.

#### Scenario: Esborrar des de GitHub Pages
- **WHEN** el navegador fa la petició prèvia per a `DELETE` des d’un origen autoritzat
- **THEN** la resposta inclou `DELETE` entre els mètodes permesos

#### Scenario: Origen no autoritzat
- **WHEN** la petició prèvia ve d’un origen que no està configurat
- **THEN** la resposta no autoritza aquell origen
