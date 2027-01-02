## ADDED Requirements

### Requirement: Desplegament condicionat a les proves
El sistema de desplegament SHALL publicar l’API i aplicar migracions només si totes les proves del mateix commit han acabat correctament i una persona autoritzada ho ha aprovat.

#### Scenario: Proves fallides
- **WHEN** falla una prova d’un commit a `main`
- **THEN** no s’aplica cap migració ni es publica l’API

#### Scenario: Durant un esdeveniment
- **WHEN** es puja un canvi a `main` i ningú n’aprova el desplegament
- **THEN** la versió en producció no canvia

### Requirement: Còpia restaurable
L’organització SHALL disposar d’un procediment de còpia i restauració provat abans de cada esdeveniment.

#### Scenario: Assaig de restauració
- **WHEN** es restaura la còpia en una base de dades buida
- **THEN** el nombre de moviments coincideix i cada saldo és igual a la suma dels seus moviments
