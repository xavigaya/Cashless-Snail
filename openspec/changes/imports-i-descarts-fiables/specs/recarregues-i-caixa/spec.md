## ADDED Requirements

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
