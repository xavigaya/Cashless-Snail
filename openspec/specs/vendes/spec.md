# vendes Specification

## Purpose

Cobrament amb connexió a barres i cuines, reintents i anul·lacions. Comportament verificat a `main` (commit f249ceb). Les mancances i decisions pendents són a `docs/revisio/estat-actual.md`, no aquí.

## Requirements

### Requirement: Preu calculat al servidor

En una venda amb connexió, el servidor SHALL calcular l’import amb els preus vigents i només acceptar productes actius del venedor del punt de venda.

**Evidència:** proves «ven calculant els preus al servidor» i «no ven productes d’un altre venedor».

#### Scenario: Producte d’un altre venedor
- **WHEN** una barra envia un producte d’un altre venedor
- **THEN** l’API respon `PRODUCT_UNAVAILABLE`

### Requirement: Venda amb saldo suficient

El servidor SHALL rebutjar la venda sencera si el saldo no arriba, si la polsera té deute o si l’esdeveniment no està actiu.

**Evidència:** proves «rebutja una venda sense saldo suficient» i «no permet gastar més del saldo amb vendes simultànies».

#### Scenario: Saldo insuficient
- **WHEN** l’import supera el saldo disponible
- **THEN** l’API respon `INSUFFICIENT_BALANCE` amb l’import i el saldo disponible

#### Scenario: Vendes simultànies
- **WHEN** dos terminals cobren alhora un saldo que només arriba per a una venda
- **THEN** només se n’accepta una

### Requirement: Idempotència per identificador

Cada operació econòmica SHALL portar un identificador generat pel client. Repetir-la amb les mateixes dades MUST retornar el resultat original; amb dades diferents, MUST respondre `MOVEMENT_CONFLICT`.

**Evidència:** proves «una mateixa petició repetida alhora només es comptabilitza una vegada» i «un duplicat simultani amb el saldo just…».

#### Scenario: Resposta perduda
- **WHEN** el terminal reenvia la mateixa venda amb el mateix identificador
- **THEN** el saldo es descompta una sola vegada

### Requirement: Reintents del terminal per fallada de xarxa

El terminal SHALL fer fins a 3 intents d’una venda, amb el mateix identificador i 10 segons d’espera màxima per intent, quan no rep cap resposta HTTP.

**Evidència:** `apps/tpv/src/api.ts`; comprovació executada amb el client del TPV.

#### Scenario: Xarxa caiguda
- **WHEN** cap dels tres intents rep resposta
- **THEN** el terminal passa al flux de venda sense connexió

### Requirement: Resultat visible

El terminal SHALL mostrar el resultat a pantalla completa: verd si s’ha cobrat, taronja si s’ha cobrat sense connexió i vermell si no s’ha cobrat, amb vibració.

**Evidència:** `ResultOverlay` a `apps/tpv/src/components.tsx` (lectura de codi).

#### Scenario: Venda correcta
- **WHEN** el servidor accepta la venda
- **THEN** es mostra l’import i el saldo restant, i la pantalla es tanca sola al cap de 2,5 segons

#### Scenario: Venda rebutjada
- **WHEN** el servidor rebutja la venda
- **THEN** es mostra el motiu fins que l’operador toca la pantalla i la cistella es conserva

### Requirement: Anul·lació de vendes al terminal

Només un `bar_lead` SHALL poder anul·lar una venda al terminal, i només del seu punt de venda. L’anul·lació MUST ser un moviment invers i es pot fer una sola vegada.

**Evidència:** prova «només el cap de barra pot anul·lar, i una sola vegada».

#### Scenario: Anul·lació correcta
- **WHEN** un `bar_lead` anul·la una venda
- **THEN** l’import torna al saldo d’on havia sortit

#### Scenario: Segona anul·lació
- **WHEN** es torna a anul·lar la mateixa venda
- **THEN** l’API respon `ALREADY_VOIDED`

### Requirement: Anul·lació des del backoffice

Un administrador amb permís sobre l’esdeveniment SHALL poder anul·lar vendes i recàrregues amb un motiu de 3 a 200 caràcters. Una recàrrega ja gastada MUST NOT poder-se anul·lar.

**Evidència:** `apps/api/src/http/routes/events.ts`, `LedgerService.void`.

#### Scenario: Recàrrega gastada
- **WHEN** s’anul·la una recàrrega i el saldo pagat no arriba
- **THEN** l’API respon `INSUFFICIENT_BALANCE` i no canvia res

#### Scenario: Activació
- **WHEN** s’intenta anul·lar el preu de la polsera
- **THEN** l’API respon `NOT_VOIDABLE`

### Requirement: Identificador conservat amb resultat incert
El terminal SHALL conservar l’identificador d’una venda quan la resposta sigui un error 5xx, i MUST reutilitzar-lo si es repeteix la mateixa venda amb la mateixa polsera.

#### Scenario: Venda registrada amb resposta 504
- **WHEN** el servidor registra la venda però el terminal rep un 504, i l’operador repeteix la mateixa venda
- **THEN** la petició porta el mateix identificador i el saldo es descompta una sola vegada

#### Scenario: Error 500
- **WHEN** el servidor respon 500
- **THEN** la pantalla indica que el resultat no s’ha pogut confirmar i demana repetir el cobrament amb la mateixa polsera

#### Scenario: Canvi entre NFC i codi amb resultat incert
- **GIVEN** una venda incerta feta llegint la polsera per NFC
- **WHEN** l’operador repeteix la mateixa cistella llegint un QR o un codi
- **THEN** no s’envia cap venda i la pantalla demana llegir la polsera com la primera vegada, o buidar la cistella si és una altra persona

### Requirement: Errors en repetir una venda incerta
En repetir una venda incerta, el terminal SHALL oblidar-ne l’identificador només si la resposta és un error de negoci que l’API retorna després de comprovar-lo.

#### Scenario: Saldo insuficient en repetir
- **GIVEN** una venda incerta
- **WHEN** es repeteix i l’API respon `INSUFFICIENT_BALANCE`
- **THEN** es mostra «Saldo insuficient» i un cobrament posterior fa servir un identificador nou

#### Scenario: Resposta que no és de l’API
- **GIVEN** una venda incerta
- **WHEN** es repeteix i arriba un 409 o un 422 sense el format de l’API
- **THEN** la venda continua incerta i el cobrament següent porta el mateix identificador

#### Scenario: Identificador ja registrat amb altres dades
- **GIVEN** una venda incerta
- **WHEN** es repeteix i l’API respon `MOVEMENT_CONFLICT`
- **THEN** la venda continua incerta, i la pantalla demana no tornar a cobrar i avisar el responsable
