# vendes-sense-connexio Specification

## Purpose

Vendes que una barra o cuina cobra sense resposta del servidor, i la seva sincronització. Comportament verificat a `main` (commit f249ceb). Les mancances i decisions pendents són a `docs/revisio/estat-actual.md`, no aquí.

## Requirements

### Requirement: Límit sense connexió

El terminal SHALL cobrar sense connexió només si l’import, sumat al pendent d’aquella polsera en aquell terminal, no supera el límit de l’esdeveniment (20 € per defecte; 0 ho desactiva). El servidor MUST rebutjar una venda que per si sola superi el límit.

**Evidència:** `chargeOffline` a `SellScreen.tsx`; prova «rebutja (i deixa a l’auditoria) les vendes per sobre del límit…».

#### Scenario: Límit superat
- **WHEN** una polsera té 15 € pendents i vol gastar-ne 10 més amb un límit de 20 €
- **THEN** el terminal no cobra i n’explica el motiu

### Requirement: Persistència abans de confirmar

El terminal SHALL desar la venda al dispositiu abans de mostrar-la com a cobrada.

**Evidència:** `OfflineQueue.add` a `apps/tpv/src/offline.ts` (lectura de codi, sense prova automàtica).

#### Scenario: App tancada
- **WHEN** l’app es tanca després de la pantalla taronja
- **THEN** la venda continua pendent quan es torna a obrir

### Requirement: Sincronització automàtica

Amb el terminal vinculat i l’app activa, el terminal SHALL enviar les vendes pendents cada 15 segons i en tornar a primer pla, sense necessitar cap operador amb sessió.

**Evidència:** `apps/tpv/src/App.tsx`, `OfflineQueue.sync`.

#### Scenario: Venda ja rebuda
- **WHEN** el servidor ja havia registrat la venda amb el mateix identificador
- **THEN** no es duplica i surt de la cua

#### Scenario: Venda rebutjada
- **WHEN** el servidor rebutja una venda pendent
- **THEN** es mou a la llista de no acceptades i es continua amb les altres

### Requirement: Registre amb incidències

El servidor SHALL registrar la venda sense connexió al preu cobrat encara que falti saldo, la polsera estigui bloquejada o no activada, el preu hagi canviat o l’operador ja no existeixi, i n’anota les incidències. El saldo pagat pot quedar negatiu.

**Evidència:** proves del bloc «vendes sense connexió».

#### Scenario: Sense saldo
- **WHEN** el saldo no arriba
- **THEN** la venda es registra amb `INSUFFICIENT_BALANCE` i la polsera queda amb deute

#### Scenario: Compra amb deute
- **WHEN** una polsera amb deute vol comprar amb connexió
- **THEN** l’API respon `WRISTBAND_IN_DEBT`

### Requirement: Termini i rebuig

El servidor SHALL rebutjar vendes sense connexió amb productes d’un altre esdeveniment o enviades més de 7 dies després del final. El rebuig MUST quedar a l’auditoria.

**Evidència:** prova «rebutja (i deixa a l’auditoria)…»; `OFFLINE_SYNC_GRACE_DAYS` (termini: lectura de codi).

#### Scenario: Producte aliè
- **WHEN** una venda porta un producte d’un altre esdeveniment
- **THEN** es rebutja i apareix al recompte de rebutjades del resum

### Requirement: Continuïtat després de reiniciar

Sense xarxa, el terminal SHALL obrir-se amb el context, el catàleg i la sessió desats, si la sessió no ha caducat. Entrar amb un altre operador MUST exigir connexió.

**Evidència:** `App.tsx`, `storage.ts` (lectura de codi).

#### Scenario: Canvi d’operador
- **WHEN** l’operador surt mentre no hi ha xarxa
- **THEN** ningú pot tornar a entrar fins que torni la connexió

### Requirement: Protecció de vendes pendents

El terminal MUST NOT deixar-se desvincular mentre tingui vendes pendents.

**Evidència:** `unpair` a `App.tsx`.

#### Scenario: Desvinculació
- **WHEN** es prem «Desvincula» amb vendes pendents
- **THEN** es mostra un avís i el terminal continua vinculat

### Requirement: Servidor no disponible
El terminal SHALL aplicar el flux de venda sense connexió, amb el mateix identificador i el mateix límit, quan rebi 502, 503 o 504.

#### Scenario: Servei en pausa
- **WHEN** el proveïdor respon 503 i l’import és dins del límit
- **THEN** la venda es desa com a pendent i es mostra la pantalla taronja

#### Scenario: Error de negoci
- **WHEN** el servidor respon amb saldo insuficient o polsera bloquejada
- **THEN** la venda no passa mai al flux sense connexió
