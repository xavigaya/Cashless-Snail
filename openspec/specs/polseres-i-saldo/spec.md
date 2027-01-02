# polseres-i-saldo Specification

## Purpose

Identitat de la polsera, activació, saldo i llibre de moviments. Comportament verificat a `main` (commit f249ceb). Les mancances i decisions pendents són a `docs/revisio/estat-actual.md`, no aquí.

## Requirements

### Requirement: Identificació de la polsera

El sistema SHALL identificar una polsera per l’UID del xip o pel codi imprès de 10 caràcters, mai per tots dos en una mateixa petició. El saldo MUST ser al servidor i no al xip.

**Evidència:** `wristbandRefSchema`; prova unitària «identificació de polseres».

#### Scenario: Dues referències
- **WHEN** una petició porta UID i codi alhora
- **THEN** l’API respon amb un error de validació

### Requirement: Saldo per entitat

El saldo SHALL pertànyer a la parella polsera i entitat organitzadora, amb imports enters en cèntims i separació entre saldo pagat, promocional i fiança.

**Evidència:** `apps/api/migrations/0001_init.sql` (`wallets`).

#### Scenario: Mateixa polsera en dues entitats
- **WHEN** una polsera s’usa en esdeveniments de dues entitats
- **THEN** cada entitat en veu només el seu saldo

### Requirement: Moviments immutables

Tota operació econòmica SHALL escriure un moviment dins de la transacció que bloqueja el saldo. La base de dades MUST rebutjar que es modifiqui o s’esborri una fila de `movements`.

**Evidència:** prova «els saldos coincideixen amb la suma dels moviments»; disparador `movements_no_update`.

#### Scenario: Coherència
- **WHEN** es comparen els saldos amb el llibre
- **THEN** cada saldo és igual a la suma dels seus moviments

### Requirement: Activació per esdeveniment

Una polsera SHALL activar-se a la taquilla un sol cop per esdeveniment abans de recarregar o comprar. L’activació cobra el preu de la polsera i, si n’hi ha, la fiança.

**Evidència:** proves del bloc «activació per esdeveniment» i «activa la polsera cobrant-ne el preu, una sola vegada».

#### Scenario: Polsera d’un altre esdeveniment
- **WHEN** es vol recarregar una polsera activada només en un altre esdeveniment
- **THEN** l’API respon `WRISTBAND_NOT_ACTIVATED`

#### Scenario: Segona activació
- **WHEN** es torna a activar en el mateix esdeveniment amb un identificador nou
- **THEN** l’API respon `ALREADY_ACTIVATED`

### Requirement: Ordre de despesa

Una venda SHALL gastar primer el saldo promocional i després el pagat.

**Evidència:** prova unitària «splitDebit gasta primer el saldo promocional».

#### Scenario: Saldo mixt
- **WHEN** una polsera amb promocional i pagat fa una compra
- **THEN** el promocional s’esgota abans de tocar el pagat

### Requirement: Bloqueig per entitat

Un administrador de l’esdeveniment SHALL poder marcar una polsera com a bloquejada o perduda, i tornar-la a activar. L’efecte es limita a la seva entitat.

**Evidència:** prova «bloqueja i desbloqueja una polsera»; migració `0002_wallet_status.sql`.

#### Scenario: Compra amb polsera bloquejada
- **WHEN** es cobra amb connexió una polsera bloquejada
- **THEN** l’API respon `WRISTBAND_BLOCKED` i el saldo no canvia
