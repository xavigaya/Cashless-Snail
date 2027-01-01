# recarregues-i-caixa Specification

## Purpose

Recàrregues a taquilla i torns de caixa. Comportament verificat a `main` (commit f249ceb). Les mancances i decisions pendents són a `docs/revisio/estat-actual.md`, no aquí.

## Requirements

### Requirement: Recàrrega a taquilla

Només un `box_office`, en un terminal de taquilla i amb la caixa oberta pel mateix operador, SHALL poder recarregar una polsera activada, en efectiu o amb targeta. El cobrament amb targeta es fa fora del sistema i l’operador en tria el mètode.

**Evidència:** proves «cal obrir la caixa abans de cobrar a la taquilla», «no es pot recarregar des d’una barra» i «un altre taquiller no pot cobrar dins del torn d’un company».

#### Scenario: Caixa tancada
- **WHEN** es recarrega sense torn obert
- **THEN** l’API respon `SHIFT_NOT_OPEN`

#### Scenario: Reintent amb la caixa tancada
- **WHEN** es reenvia una recàrrega ja registrada després de tancar la caixa
- **THEN** l’API en retorna el resultat original sense tornar-la a cobrar

### Requirement: Límits de recàrrega

Una recàrrega SHALL ser de com a màxim 1.000 € i no pot fer superar el saldo màxim configurat a l’esdeveniment.

**Evidència:** prova «respecta el saldo màxim per polsera»; `topupSchema`.

#### Scenario: Saldo màxim
- **WHEN** la recàrrega superaria el saldo màxim
- **THEN** l’API respon `MAX_BALANCE_EXCEEDED`

### Requirement: La recàrrega paga el deute

Si la polsera té deute, la recàrrega SHALL compensar-lo primer i la resta queda com a saldo.

**Evidència:** prova «amb deute no es pot comprar fins que es recarrega».

#### Scenario: Recàrrega amb deute
- **WHEN** una polsera amb 3 € de deute recarrega 10 €
- **THEN** el saldo pagat queda en 7 €

### Requirement: Recàrregues només amb connexió

El terminal SHALL exigir connexió per consultar el saldo, activar una polsera, recarregar i obrir o tancar la caixa.

**Evidència:** `apps/tpv/src/screens/BoxOfficeScreen.tsx` (no hi ha cua sense connexió a la taquilla).

#### Scenario: Taquilla sense xarxa
- **WHEN** es recarrega sense connexió
- **THEN** la pantalla mostra «Sense connexió» i no es desa cap operació pendent al dispositiu

### Requirement: Torn de caixa únic per terminal

Cada taquilla SHALL tenir com a màxim un torn obert, amb fons inicial i efectiu declarat en tancar. L’efectiu esperat és el fons més els cobraments en efectiu, menys les anul·lacions que compten en el torn.

**Evidència:** prova «tanca el torn comparant l’efectiu declarat amb l’esperat»; índex `cash_shifts_one_open_per_terminal`.

#### Scenario: Tancament
- **WHEN** l’operador declara l’efectiu comptat
- **THEN** es desa l’esperat i la diferència

#### Scenario: Relleu
- **WHEN** un altre taquiller troba la caixa oberta
- **THEN** ha de comptar i tancar aquell torn abans d’obrir el seu

### Requirement: Recompte a cegues a la pantalla

L’app SHALL demanar l’efectiu comptat sense mostrar abans l’esperat.

**Evidència:** `ShiftGate` a `apps/tpv/src/screens/BoxOfficeScreen.tsx`.

#### Scenario: Abans de declarar
- **WHEN** l’operador obre la pantalla de tancament
- **THEN** la pantalla no mostra l’efectiu esperat

### Requirement: Tancament i resum des del backoffice

Un administrador SHALL poder tancar un torn oblidat i veure els totals per terminal i jornada. Una jornada va de les 6.00 a les 6.00 h, hora de Madrid.

**Evidència:** prova «el backoffice veu els torns, el resum per jornada i pot tancar un torn oblidat».

#### Scenario: Venda a la 1 de la matinada
- **WHEN** es fa una venda a la 1.00 h de diumenge
- **THEN** compta a la jornada de dissabte
