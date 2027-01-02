# Inici de la revisió i especificació de Cashless Snail

## Propòsit

Revisar el repositori existent de Cashless Snail i documentar amb OpenSpec què
ha de fer el sistema, abans de plantejar canvis de comportament o implementar
millores. El projecte va començar amb vibe coding; les especificacions han de
passar a ser una referència clara, verificable i compartida entre el producte i
el codi.

El propòsit del producte es manté: oferir pagaments cashless per a
esdeveniments, principalment amb les polseres NFC que ja tenim i aplicacions en
terminals Android i iOS. Les operacions disponibles —com ara identificar una
polsera, cobrar o recarregar saldo— depenen del perfil i dels permisos de
l'usuari.

## Punt de partida i límits

- La branca `main` es considera una base funcional que cal entendre i
  preservar; no s'ha autoritzat substituir-la ni fer-hi canvis directament.
- La revisió ha de separar el comportament que ja existeix del comportament
  desitjat, les mancances observades, les hipòtesis i les decisions pendents.
- No s'han d'inventar protocols NFC, rols, fluxos de pagament, requisits legals
  ni garanties de funcionament sense trobar-ne evidència o validar-los amb la
  persona responsable.
- Aquesta fase és de descoberta, especificació i revisió. No implementis
  funcionalitats ni facis una refactorització general sense una proposta
  OpenSpec aprovada.
- L'objectiu inclou preparar el sistema per a una prova en un esdeveniment
  real, però no assumir que aquesta prova ja s'ha fet ni que el sistema hi està
  llest.

## Abans de començar

1. Localitza el clon Git correcte de `github.com/xavigaya/cashless-snail` i
   comprova que conté el codi del projecte. No tractis una carpeta sense
   metadades Git com si fos el repositori.
2. Comprova l'estat de Git, les branques disponibles, l'origen remot i la
   situació de `main`. No descartis ni sobrescriguis canvis locals.
3. Crea la branca de treball `cashless-snail-spec` a partir de `main`, només
   després de confirmar que el repositori i l'estat de partida són correctes.
   Mantén `main` intacta.
4. Examina la configuració i la versió d'OpenSpec del projecte. Si encara no
   està inicialitzat, proposa la inicialització a la branca de treball i
   demana confirmació abans de crear o modificar fitxers d'OpenSpec.

## Feina de descoberta

Revisa el codi, la documentació, les proves, la configuració i els fluxos
existents. Basa les conclusions en evidències concretes del repositori i
indica'n els fitxers o proves rellevants.

Documenta, com a mínim:

- usuaris, perfils, permisos i operacions disponibles per a cada perfil;
- cicle de vida del compte, la polsera, el saldo i les recàrregues;
- flux de cobrament, confirmació, errors, anul·lacions i possibles reintents;
- comportament de les aplicacions Android i iOS i diferències entre terminals;
- integració NFC real, dispositius compatibles i limitacions observades;
- requisits de xarxa, comportament sense connexió i sincronització, si existeix;
- dades personals i financeres tractades, registres, control d'accés i
  proteccions implementades;
- desplegament, configuració, observabilitat i recuperació davant d'errors;
- cobertura i resultats de proves, i riscos per a un pilot en un esdeveniment.

Per cada àrea, etiqueta les conclusions com a **verificades**, **inferides**,
**desconegudes** o **pendents de decisió**. No presentis una inferència com si
fos un requisit confirmat.

## UX i UI

Avalua l'experiència de les tasques principals segons cada perfil: rapidesa i
claredat del cobrament, recàrrega, consulta de saldo i gestió d'errors.
Identifica friccions, accessibilitat, estats de càrrega i confirmació, prevenció
de cobraments duplicats i recuperació davant d'una lectura NFC fallida.

Prioritza les millores per impacte en l'usuari i risc operatiu. Per cada
proposta, descriu el problema observat, qui n'és afectat, el resultat desitjat
i com es podria verificar. No canviïs fluxos ni assumeixis un disseny visual
nou abans de validar els requisits.

## Ús d'OpenSpec i resultats esperats

Després de la descoberta i de confirmar la configuració d'OpenSpec:

1. Defineix a `openspec/specs/` les especificacions de referència del
   comportament actual que s'hagi pogut verificar. Mantén explícita qualsevol
   incertesa o decisió pendent.
2. Separa les millores proposades —especialment UX/UI i preparació del pilot—
   en canvis OpenSpec petits, prioritzats i revisables. Cada canvi ha de tenir
   criteris d'acceptació observables i proves adequades.
3. No incorporis una proposta a les especificacions vigents ni implementis-la
   fins que s'hagi revisat i aprovat.
4. Acaba la revisió amb un resum de l'arquitectura i els fluxos actuals,
   riscos, preguntes pendents, prioritats recomanades i una proposta de pla de
   prova per a un esdeveniment real.

## Criteris per considerar acabada aquesta revisió

- La branca `cashless-snail-spec` parteix de `main` i `main` no s'ha modificat.
- Les especificacions inicials distingeixen clarament els fets del codi de les
  decisions de producte que falten.
- Els fluxos crítics i els seus errors tenen criteris verificables, o consten
  com a desconeguts quan no hi ha prou evidència.
- Les recomanacions UX/UI estan prioritzades i vinculades a problemes
  identificats, no a preferències estètiques sense justificació.
- Els riscos i les comprovacions necessàries abans d'un pilot real són visibles.
- No s'ha implementat cap canvi de producte fora d'una proposta aprovada.