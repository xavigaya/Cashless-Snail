# Decisions de la revisió

## Preses (1/1/2027)

| Tema | Decisió |
| --- | --- |
| Treball | Branca local `cashless-snail-spec`, a partir de `main` (`f249ceb`). `main` no es toca |
| OpenSpec | Inicialitzat en català, per a Claude i Codex |
| [Especificació del 18/10/2026](https://claude.ai/code/artifact/3aa0b93d-498a-463a-8499-5ca9f2c67308) | És orientació a revisar: cada diferència amb el codi és una decisió pendent |
| Pilot de referència | Petit (menys de 200 persones, una barra i una taquilla), sense data |
| Servidor del pilot | Supabase gratuït, amb les vendes sense connexió actuals i còpies manuals |
| Servidor local sincronitzat amb Supabase | Es vol, però després del pilot |
| Proves reals fetes | Android amb les polseres actuals. Ni iPhone ni lector USB |

## Pendents

| # | Pregunta | Per què importa | Recomanació |
| --- | --- | --- | --- |
| 1 | Com s'inclou l'iPhone? | Es volia una PWA per a tots dos sistemes, però Safari no admet Web NFC | Vegeu la comparació de sota |
| 2 | Quin xip porten les polseres, i tenen QR o codi imprès? | En depenen la resistència a còpies i l'alternativa a l'NFC | Comprovar-ho amb un mòbil (pas 1 del pla de pilot) |
| 3 | Què es fa amb el saldo que sobra? | No hi ha cap flux de devolució | Decidir-ho i comunicar-ho abans de la primera recàrrega amb diners reals |
| 4 | Es farà servir fiança? | Es pot cobrar, però no retornar | Fiança a 0 € al pilot |
| 5 | La recàrrega ha de pagar el deute o s'ha de bloquejar? | El codi el paga; l'especificació inicial deia de bloquejar-la | Mantenir el codi: és més simple per a la taquilla |
| 6 | L'anul·lació necessita el PIN del cap de barra? | Avui cal que el cap de barra hi entri amb la seva sessió | Mantenir-ho al pilot i observar si fa nosa |
| 7 | Caixer i cambrer són perfils diferents? | Avui tenen els mateixos permisos | Unificar-los si no hi ha cap diferència real |
| 8 | Com es corregeix una activació feta per error? | No es pot anul·lar | Definir-ho amb la política de devolucions |
| 9 | Qui valida la part legal, fiscal i de protecció de dades? | L'especificació inicial ho deixa pendent d'un assessor | Fer-ho abans de cobrar diners reals |
| 10 | Calen la impressora de cuina i els informes PDF o Excel? | La documentació els posa a la fase 1 i no existeixen | Deixar-los fora d'un pilot amb una sola barra |

### iPhone: opcions

| Opció | NFC a Android | NFC a iPhone | Cost principal |
| --- | --- | --- | --- |
| **App Android actual i PWA amb QR a l'iPhone** (recomanada) | Sí | No: QR o codi | Fer la PWA, i que cada polsera tingui el QR lligat a l'UID |
| PWA per a tots dos | Amb Chrome, per verificar amb les polseres | No: QR o codi | Refer l'app, inclòs el mode sense connexió |
| App nativa a tots dos | Sí | Sí, per provar | Compte d'Apple de pagament, distribució i proves |

Per a un pilot petit, la via més curta és fer-lo només amb Android.

Font: [Can I use, Web NFC](https://caniuse.com/webnfc) (Safari per a iOS no l'admet i la postura d'Apple hi és contrària; Chrome per a Android sí).
