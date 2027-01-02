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

### Requirement: Recàrrega i activació amb resultat incert
El terminal SHALL conservar l’identificador d’una recàrrega o activació després d’una fallada de xarxa o d’un error 5xx, encara que l’operador torni a llegir la mateixa polsera, fins que l’operació es confirmi o l’operador la descarti explícitament.

#### Scenario: Recàrrega registrada sense resposta
- **WHEN** el servidor registra una recàrrega de 10 €, el terminal no en rep la resposta i l’operador torna a llegir la polsera i repeteix la recàrrega
- **THEN** es retorna el resultat original i la polsera rep 10 €, no 20 €

#### Scenario: El mòbil no pot desar l’operació
- **GIVEN** un mòbil que no pot escriure al seu emmagatzematge
- **WHEN** l’operador prem recarregar o activar
- **THEN** no s’envia cap petició i la pantalla indica que no s’ha cobrat res

#### Scenario: El mòbil no pot llegir les operacions pendents
- **GIVEN** operacions sense confirmar desades i una lectura de l’emmagatzematge que falla
- **WHEN** l’operador llegeix una polsera
- **THEN** no es pot operar fins que una lectura posterior funcioni, i les operacions desades es conserven

#### Scenario: Operacions pendents malmeses
- **GIVEN** operacions desades que no es poden interpretar
- **WHEN** l’operador llegeix una polsera
- **THEN** no es pot operar, les dades no se sobreescriuen i la pantalla demana avisar el responsable

#### Scenario: Canvi de polsera durant l’enviament
- **GIVEN** una recàrrega de la polsera A que espera resposta
- **WHEN** l’operador intenta passar a una altra polsera
- **THEN** no és possible fins que arribi el resultat de la polsera A

### Requirement: Import registrat d’una activació
En confirmar una activació, el terminal SHALL indicar que es cobri la suma del preu i la fiança registrats pel servidor, i MUST avisar quan no coincideix amb l’import que mostrava.

#### Scenario: Preu canviat durant el torn
- **GIVEN** un terminal que mostra una activació de 3 € i un administrador que ha canviat el preu a 5 €
- **WHEN** s’activa una polsera
- **THEN** la pantalla indica que es cobrin 5 € i avisa que l’import ha canviat de 3 € a 5 €

#### Scenario: Activació següent
- **GIVEN** un avís de canvi d’import i connexió amb el servidor
- **WHEN** es llegeix una altra polsera nova
- **THEN** el botó d’activar ja mostra 5 €

#### Scenario: Activació incerta que no havia arribat
- **GIVEN** una activació de 3 € sense confirmar que no va arribar al servidor, i el preu canviat a 5 €
- **WHEN** es repeteix
- **THEN** la pantalla indica que es cobrin 5 € i avisa del canvi

#### Scenario: Activació incerta ja registrada
- **GIVEN** una activació registrada per 3 € sense resposta, i el preu canviat després a 5 €
- **WHEN** es repeteix
- **THEN** la pantalla indica 3 €, només si encara no s’havien cobrat

### Requirement: Descart desat al mòbil
El terminal MUST NOT donar per descartada una operació sense confirmar si no ha pogut desar el descart.

#### Scenario: El mòbil no pot desar el descart
- **GIVEN** una recàrrega sense confirmar i un mòbil que no pot escriure al seu emmagatzematge
- **WHEN** l’operador prem «Descarta» i ho confirma
- **THEN** la recàrrega continua sense confirmar i la pantalla indica que no s’ha pogut descartar

#### Scenario: Reinici després d’un descart
- **GIVEN** una recàrrega descartada correctament
- **WHEN** es reinicia l’app i es torna a llegir la polsera
- **THEN** la recàrrega no reapareix

#### Scenario: El mòbil no pot esborrar una operació rebutjada
- **GIVEN** una recàrrega que el servidor rebutja i un mòbil que no pot escriure
- **WHEN** arriba el rebuig
- **THEN** es mostra el motiu del rebuig, i la recàrrega queda pendent només per descartar-la: no es pot repetir, tampoc després de reiniciar l’app

### Requirement: Errors en repetir una operació de taquilla incerta
En repetir una recàrrega o activació incerta, el terminal SHALL donar-la per no registrada només si la resposta és un error de negoci que l’API retorna després de comprovar-ne l’identificador.

#### Scenario: Rebuig del llibre
- **GIVEN** una recàrrega sense confirmar
- **WHEN** es repeteix i l’API respon `MAX_BALANCE_EXCEEDED`
- **THEN** deixa d’estar pendent i es mostra el motiu

#### Scenario: Identificador ja registrat amb altres dades
- **GIVEN** una recàrrega sense confirmar
- **WHEN** es repeteix i l’API respon `MOVEMENT_CONFLICT`
- **THEN** continua pendent, no es pot tornar a repetir, i la pantalla demana no tornar a cobrar, mirar els moviments i avisar el responsable

#### Scenario: Resposta que no és de l’API
- **GIVEN** una recàrrega sense confirmar
- **WHEN** es repeteix i arriba un 409 o un 422 sense el format de l’API
- **THEN** continua sense confirmar amb el mateix identificador

### Requirement: Devolució a taquilla
Només un `box_office`, en un terminal de taquilla, amb connexió i amb la caixa oberta pel mateix operador, SHALL poder retornar saldo, en efectiu i dins del període. L’esdeveniment pot estar actiu o tancat.

#### Scenario: Import clar abans d’acceptar
- **GIVEN** una polsera amb 8 € pagats, un cost d’1 € i el període obert
- **WHEN** l’operador tria retornar el saldo
- **THEN** la pantalla mostra 8 € de saldo, 1 € de cost i 7 € a lliurar, i demana confirmació

#### Scenario: Esdeveniment tancat
- **GIVEN** un esdeveniment tancat i el període de devolució obert
- **WHEN** un taquiller obre la caixa i retorna un saldo
- **THEN** la devolució es registra, però les recàrregues continuen responent `EVENT_NOT_ACTIVE`

#### Scenario: Fora del període
- **WHEN** es demana una devolució abans de l’inici o després del final del període
- **THEN** l’API respon `REFUNDS_NOT_OPEN` i la pantalla indica les dates

#### Scenario: Condicions o saldo canviats
- **GIVEN** una pantalla que mostra 7 € a lliurar
- **WHEN** abans de confirmar canvia el saldo o el cost
- **THEN** l’API respon `REFUND_CHANGED`, no es registra res i es mostra l’import nou

### Requirement: Devolució amb resultat incert
El terminal SHALL indicar que es lliuri l’efectiu només quan el servidor ha confirmat la devolució. Una devolució sense confirmar MUST conservar-se i repetir-se amb el mateix identificador.

#### Scenario: Resposta perduda
- **GIVEN** una devolució de 7 € registrada sense que el terminal en rebi la resposta
- **WHEN** l’operador la repeteix, encara que el període ja s’hagi acabat
- **THEN** es retorna el resultat original i la pantalla indica lliurar 7 € només si encara no s’havien lliurat

#### Scenario: L’app es tanca abans de llegir l’import
- **GIVEN** una devolució confirmada i l’app que es tanca amb el missatge de lliurar l’efectiu encara a la pantalla
- **WHEN** es torna a llegir la polsera
- **THEN** la devolució consta sense confirmar i, en repetir-la, es retorna el resultat original

#### Scenario: Anul·lada abans de repetir-la
- **GIVEN** una devolució registrada sense resposta que un administrador ja ha anul·lat
- **WHEN** l’operador la repeteix
- **THEN** la pantalla indica que no es lliurin diners i que el saldo ha tornat a la polsera

#### Scenario: Caixa diferent
- **GIVEN** una devolució registrada sense resposta en un torn que ja s’ha tancat
- **WHEN** es repeteix en un altre torn
- **THEN** la pantalla indica que no es lliurin diners d’aquest calaix i que s’avisi el responsable

#### Scenario: Sense connexió
- **WHEN** es demana una devolució i el servidor no respon
- **THEN** la pantalla indica que encara no es lliurin diners

### Requirement: Devolucions a la caixa
L’efectiu esperat del torn SHALL restar l’efectiu retornat i tornar-lo a sumar si la devolució s’anul·la mentre el torn és obert.

#### Scenario: Tancament amb una devolució
- **GIVEN** un fons de 50 €, una recàrrega de 20 € en efectiu i una devolució de 7 €
- **WHEN** es tanca la caixa
- **THEN** l’efectiu esperat és de 63 €

#### Scenario: Devolució anul·lada
- **GIVEN** el mateix torn encara obert
- **WHEN** s’anul·la la devolució
- **THEN** l’efectiu esperat és de 70 €
