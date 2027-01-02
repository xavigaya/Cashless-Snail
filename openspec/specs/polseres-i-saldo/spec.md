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
