# administracio-esdeveniments Specification

## Purpose

Configuració d’esdeveniments, catàleg, equip, importacions i resum. Comportament verificat a `main` (commit f249ceb). Les mancances i decisions pendents són a `docs/revisio/estat-actual.md`, no aquí.

## Requirements

### Requirement: Configuració de l’esdeveniment

Un administrador amb permís SHALL poder definir dates, estat (`draft`, `active`, `closed`), preu i fiança de la polsera, saldo màxim i límit sense connexió. Només l’estat `active` MUST permetre vendes amb connexió, recàrregues i activacions.

**Evidència:** `routes/events.ts`, `LedgerService.assertEventActive`.

#### Scenario: Esdeveniment tancat
- **WHEN** es cobra amb connexió en un esdeveniment tancat
- **THEN** l’API respon `EVENT_NOT_ACTIVE`

### Requirement: Catàleg per venedor

Cada barra o cuina SHALL pertànyer a un venedor i mostrar només els seus productes actius. Una taquilla no ven productes.

**Evidència:** `routes/catalog.ts`; prova «edita el venedor d’una barra, però no el d’una taquilla».

#### Scenario: Catàleg del terminal
- **WHEN** un terminal de barra demana el catàleg
- **THEN** rep els productes actius del seu venedor

### Requirement: Esborrar només sense història

L’API SHALL rebutjar esborrar venedors, punts de venda, productes, operadors o terminals que tinguin moviments o dades que en depenen.

**Evidència:** prova «esborra el que no té moviments, i refusa esborrar el que en té».

#### Scenario: Producte venut
- **WHEN** s’esborra un producte amb vendes
- **THEN** l’API ho rebutja i les dades es conserven

### Requirement: Importació completa o cap

Les importacions CSV SHALL relacionar els elements pel nom i desar-se senceres o no desar res.

**Evidència:** proves «importa en bloc…» i «una importació amb errors no deixa res a mitges».

#### Scenario: Fila errònia
- **WHEN** una fila del fitxer falla
- **THEN** no es desa cap fila

### Requirement: Resum quadrat amb el llibre

El resum SHALL calcular vendes, recàrregues, saldo pendent, deute i incidències a partir dels moviments, nets d’anul·lacions, i actualitzar-se cada 15 segons mentre l’esdeveniment estigui actiu.

**Evidència:** prova «el resum quadra amb el llibre de moviments»; `SummaryTab.tsx`.

#### Scenario: Venda anul·lada
- **WHEN** s’anul·la una venda
- **THEN** les vendes i els tiquets del resum disminueixen

### Requirement: Backoffice en un altre domini
L’API SHALL permetre, als orígens configurats, tots els mètodes que fa servir el backoffice: `GET`, `POST`, `PATCH` i `DELETE`.

#### Scenario: Esborrar des de GitHub Pages
- **WHEN** el navegador fa la petició prèvia per a `DELETE` des d’un origen autoritzat
- **THEN** la resposta inclou `DELETE` entre els mètodes permesos

#### Scenario: Origen no autoritzat
- **WHEN** la petició prèvia ve d’un origen que no està configurat
- **THEN** la resposta no autoritza aquell origen
