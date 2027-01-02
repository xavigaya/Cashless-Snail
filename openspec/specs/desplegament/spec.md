# desplegament Specification

## Purpose

Condicions per publicar l’API i el backoffice: proves correctes, aprovació d’una persona i versió vigent. Com s’aprova i com es congela és a `docs/supabase.md`.

## Requirements

### Requirement: Desplegament condicionat a les proves
El sistema de desplegament SHALL aplicar migracions i publicar l’API o el backoffice només si totes les proves del mateix commit han acabat correctament i una persona autoritzada ho ha aprovat.

#### Scenario: Proves fallides
- **GIVEN** un commit a `main` que canvia l’API o el backoffice
- **WHEN** en falla una prova
- **THEN** no s’aplica cap migració, no es publica l’API ni el backoffice, i no es demana cap aprovació

#### Scenario: Durant un esdeveniment
- **WHEN** es puja un canvi a `main` i ningú n’aprova el desplegament
- **THEN** la versió en producció de l’API i del backoffice no canvia

#### Scenario: Execució manual
- **WHEN** s’inicia un desplegament a mà des de `main`
- **THEN** també ha de passar les proves i esperar l’aprovació

#### Scenario: Execució manual des d’una altra branca
- **WHEN** s’inicia un desplegament a mà des d’una branca que no és `main`
- **THEN** s’atura sense demanar aprovació ni publicar res

#### Scenario: Aprovació al cap de dies
- **GIVEN** un desplegament del backoffice que espera aprovació durant un esdeveniment de diversos dies
- **WHEN** s’aprova dins dels 30 dies que GitHub manté l’espera
- **THEN** es publica sense haver de tornar a començar

#### Scenario: Repetició d’un desplegament que ha fallat
- **GIVEN** un desplegament aprovat que ha fallat
- **WHEN** es repeteix des de GitHub
- **THEN** no es publica res sense una aprovació nova

### Requirement: Aprovació configurada
El sistema de desplegament MUST aturar-se si no pot comprovar que l’entorn de GitHub demana l’aprovació d’una persona.

#### Scenario: Entorn inexistent o sense aprovadors
- **GIVEN** un entorn que no existeix o que no té cap aprovador
- **WHEN** acaben bé les proves
- **THEN** el desplegament s’atura amb un error que indica quin entorn cal configurar

### Requirement: Només la versió vigent
El sistema de desplegament MUST NOT publicar un commit si a `main` n’hi ha un de més nou que canvia els fitxers que es despleguen.

#### Scenario: Aprovació d’un desplegament antic
- **GIVEN** un desplegament pendent d’aprovar i un canvi posterior de l’API a `main`
- **WHEN** s’aprova l’antic
- **THEN** s’atura sense aplicar migracions ni publicar res, i indica que cal aprovar el més nou

#### Scenario: Antic i nou aprovats alhora
- **GIVEN** un desplegament de l’API en curs i un de més nou, ja aprovat, a la cua
- **WHEN** s’aprova un desplegament antic
- **THEN** l’antic es descarta i el més nou es publica quan li toca

#### Scenario: Repetició d’una execució antiga
- **GIVEN** un desplegament vigent pendent d’aprovar
- **WHEN** es repeteix una execució anterior
- **THEN** el desplegament vigent continua pendent i es pot aprovar

#### Scenario: Canvi posterior que no afecta el desplegament
- **GIVEN** un desplegament pendent d’aprovar i un canvi posterior a `main` només de documentació
- **WHEN** s’aprova el desplegament pendent
- **THEN** es publica
