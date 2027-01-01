# acces-i-permisos Specification

## Purpose

Qui pot entrar al backoffice i als terminals, i què hi pot fer cada perfil. Comportament verificat a `main` (commit f249ceb). Les mancances i decisions pendents són a `docs/revisio/estat-actual.md`, no aquí.

## Requirements

### Requirement: Rols del backoffice per àmbit

El sistema SHALL limitar cada usuari del backoffice al seu àmbit: `platform_admin` a tota la plataforma, `org_admin` a la seva entitat i `event_manager` al seu esdeveniment.

**Evidència:** prova «un administrador d’una altra entitat no hi té accés»; `apps/api/src/auth/principals.ts`.

#### Scenario: Accés a una altra entitat
- **WHEN** un `org_admin` demana un esdeveniment d’una altra entitat
- **THEN** l’API respon 403

#### Scenario: Alta d’una entitat
- **WHEN** un usuari que no és `platform_admin` intenta crear una entitat
- **THEN** l’API ho rebutja amb 403

### Requirement: Alta de responsables

Només qui gestiona l’entitat SHALL poder nomenar responsables d’esdeveniment. Si el correu ja existeix, només un `platform_admin` SHALL poder assignar-li un rol.

**Evidència:** `apps/api/src/http/routes/events.ts`, `apps/api/src/admin/admin-access.ts` (lectura de codi, sense prova específica).

#### Scenario: Correu existent
- **WHEN** un `org_admin` dona d’alta un correu que ja té compte
- **THEN** l’API respon 409 i no assigna cap rol

### Requirement: Bloqueig per contrasenyes errònies

El sistema SHALL bloquejar un compte del backoffice durant 15 minuts després de 10 contrasenyes errònies.

**Evidència:** prova «bloqueja el compte després de massa contrasenyes errònies».

#### Scenario: Compte bloquejat
- **WHEN** s’intenta entrar amb el compte bloquejat
- **THEN** l’API respon 429 amb `ACCOUNT_LOCKED`, encara que la contrasenya sigui correcta

### Requirement: Entrada d’operadors amb PIN

Un operador SHALL entrar amb un PIN de 4 a 6 xifres en un terminal vinculat del seu esdeveniment. La sessió SHALL valer 12 hores i només en aquell terminal. Després de 5 errors, l’operador queda bloquejat 5 minuts.

**Evidència:** proves «rebutja un PIN incorrecte» i «exigeix terminal i sessió per operar»; `apps/api/src/http/routes/tpv.ts` (bloqueig: lectura de codi).

#### Scenario: PIN incorrecte
- **WHEN** l’operador escriu un PIN incorrecte
- **THEN** l’API respon 401 amb `INVALID_PIN`

#### Scenario: Sessió d’un altre terminal
- **WHEN** s’usa el token d’operador en un altre terminal
- **THEN** l’API respon 401

### Requirement: Rols d’operador per punt de venda

Les taquilles SHALL admetre només el rol `box_office`. Les barres i cuines SHALL admetre `cashier`, `waiter` i `bar_lead`. Els rols `cashier` i `waiter` tenen avui els mateixos permisos.

**Evidència:** prova «no deixa entrar un taquiller en una barra»; `SALE_ROLES`, `BOX_OFFICE_ROLES`, `VOID_ROLES`.

#### Scenario: Taquiller en una barra
- **WHEN** un `box_office` entra en un terminal de barra
- **THEN** l’API respon `FORBIDDEN_FOR_ROLE`

### Requirement: Auditoria d’accions administratives

El sistema SHALL registrar a `audit_log` els canvis d’esdeveniment, els canvis de preu d’un producte, les anul·lacions i els tancaments de caixa del backoffice, els canvis d’estat de polseres, els esborraments, les importacions i les vendes sense connexió rebutjades.

**Evidència:** crides a `access.audit` a `apps/api/src/http/routes/`.

#### Scenario: Canvi de preu
- **WHEN** un administrador canvia el preu d’un producte des del formulari d’edició
- **THEN** queda registrat el preu anterior i el nou
