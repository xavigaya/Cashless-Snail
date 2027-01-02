## ADDED Requirements

### Requirement: Còpia restaurable
L’organització SHALL disposar d’un procediment de còpia i restauració provat abans de cada esdeveniment.

#### Scenario: Assaig de restauració
- **GIVEN** una còpia de la base de dades
- **WHEN** es restaura en una base de dades buida
- **THEN** el nombre de moviments coincideix i cada saldo és igual a la suma dels seus moviments
