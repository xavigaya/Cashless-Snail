# copia-i-restauracio Specification

## Purpose

Còpies xifrades de la base de dades, comprovades restaurant-les, i recuperació en una base de dades nova. El procediment és a `docs/supabase.md`.

## Requirements

### Requirement: Còpia restaurable
L’organització SHALL disposar d’un procediment de còpia i restauració provat abans de cada esdeveniment. Cada còpia MUST restaurar-se en una base de dades temporal i comparar-se amb l’original abans de donar-la per bona.

#### Scenario: Assaig de restauració
- **GIVEN** una còpia de la base de dades
- **WHEN** es restaura en una base de dades buida
- **THEN** el contingut de cada taula coincideix amb el de l’original i cada saldo és igual a la suma dels seus moviments

#### Scenario: Còpia diferent de l’original
- **WHEN** el contingut restaurat no coincideix amb el de l’original
- **THEN** l’ordre indica quines taules són diferents i no dona la còpia per bona

#### Scenario: Vendes durant la còpia
- **WHEN** es registra una venda mentre es fa la còpia
- **THEN** la còpia i les dades de comparació corresponen al mateix instant

### Requirement: Moment de les còpies
L’organització SHALL fer una còpia abans d’obrir, en tancar cada jornada i abans de cada desplegament que canviï la base de dades.

#### Scenario: Canvi de la base de dades
- **WHEN** s’ha d’aprovar un desplegament amb una migració nova
- **THEN** abans es fa una còpia i es comprova

### Requirement: Còpies protegides
Les còpies SHALL desar-se xifrades i fora de qualsevol repositori. Ni la contrasenya de la base de dades ni la clau de xifratge MUST quedar desades o visibles en pantalla.

#### Scenario: Carpeta d’un repositori
- **WHEN** s’intenta desar una còpia dins d’un repositori Git
- **THEN** l’ordre ho rebutja abans de connectar-se a la base de dades

#### Scenario: Clau incorrecta o fitxer malmès
- **WHEN** s’obre una còpia amb una altra clau o amb el fitxer alterat
- **THEN** l’ordre ho indica i no restaura res

#### Scenario: Còpia pujada per error
- **WHEN** un fitxer de còpia entra al repositori
- **THEN** les proves automàtiques fallen

### Requirement: Recuperació en una base de dades nova
La restauració SHALL fer-se només en una base de dades sense taules, i mai sobre la de producció.

#### Scenario: Base de dades amb dades
- **WHEN** es demana restaurar en una base de dades que ja té taules
- **THEN** l’ordre ho rebutja sense modificar-la

#### Scenario: Còpia que no és bona
- **WHEN** la còpia no es pot verificar o té saldos que no són la suma dels seus moviments
- **THEN** la base de dades nova no es modifica, i els saldos incoherents només s’accepten si es demana expressament

#### Scenario: Projecte nou de Supabase
- **WHEN** es restaura en un projecte nou
- **THEN** les taules conserven la seguretat per files, els moviments continuen sent immutables i els rols públics no hi tenen accés
