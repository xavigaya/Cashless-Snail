# Pla de prova per a un pilot petit

Referència: menys de 200 persones, una barra, una taquilla i Supabase gratuït. Sense data. **Cap etapa s'ha fet encara.** Cada etapa comença quan l'anterior ha complert la seva condició.

## 1. Material

- [ ] Identificar el xip amb una app de lectura NFC, com NFC TagInfo, i anotar-ne el tipus i la mida de l'UID.
- [ ] Llegir 20 polseres amb cada model d'Android: totes donen sempre el mateix UID, i cap UID es repeteix.
- [ ] Comprovar si porten QR o codi imprès. Si en porten, importar UID i codi junts.
- [ ] Anotar model, versió d'Android i versió de l'app de cada mòbil.

**Condició:** totes les lectures són estables, o les polseres que fallen s'han retirat.

## 2. Assaig tècnic, amb saldo fictici

| Prova | Resultat esperat |
| --- | --- |
| Activar, recarregar 10 €, comprar i anul·lar | El saldo i el llibre coincideixen a cada pas |
| Cobrar més del saldo disponible | Pantalla vermella i saldo intacte |
| Dos mòbils cobren alhora la mateixa polsera amb saldo per a una sola venda | Només se n'accepta una |
| Mode avió a la barra: cobrar, reiniciar l'app i recuperar la xarxa | La venda s'envia una sola vegada |
| Wifi sense internet | Es mesura el temps fins a la pantalla taronja |
| El servidor respon 503 o 504 | Cap duplicat (necessita `reintents-segurs-errors-servidor`) |
| Taquilla sense xarxa | No es registra cap cobrament i el taquiller sap què ha de dir |
| Bloquejar una polsera i cobrar-hi | Es rebutja amb connexió |
| Relleu i tancament de caixa amb una diferència provocada | La diferència surt exacta |
| Fer una còpia i restaurar-la en una base buida (fet el 2027-01-02 amb les dades de prova) | Mateixos moviments i saldos |
| 4 hores d'ús continuat | La bateria i la sessió aguanten |

**Condició:** cap diferència de saldo, cap duplicat i cap venda perduda.

## 3. Assaig amb persones

Entre 10 i 20 persones de confiança i dos voluntaris que no coneguin l'app, encara sense diners reals.

Per als dos voluntaris, imprimeix la [guia de l'assaig](guia-assaig.html) (una pàgina; obre-la amb el navegador).

- [ ] Mesurar el temps per venda, les lectures fallides i les vegades que demanen ajuda.
- [ ] Simular un tall de xarxa de 10 minuts sense avisar.
- [ ] Fer el tancament complet i quadrar-lo amb el backoffice.

**Condició:** els voluntaris cobren i recarreguen sense ajuda després d'una explicació de 10 minuts. El temps objectiu per venda es fixa amb les dades d'aquest assaig.

## 4. Abans de cobrar diners reals

- [x] Devolució del saldo aplicada i provada (2027-01-02), i fiança a 0 €.
- [ ] Preu de la polsera i període i cost de la devolució definits a l’esdeveniment.
- [ ] Condicions de devolució, fiscalitat i protecció de dades validades per la gestoria o assessoria.
- [ ] Aplicats i provats els canvis prioritaris aprovats.
- [ ] Límit sense connexió i saldo màxim decidits. Proposta inicial: 10 € i 50 €.
- [ ] Desplegaments aturats i còpia feta el mateix dia.
- [ ] Mòbil de reserva vinculat, carregadors i una segona connexió a internet.
- [ ] Procediment en paper per passar a efectiu si el sistema falla.
- [ ] Una persona responsable de dir «parem».

## 5. Dia del pilot

**S'atura el cobrament amb polsera i es passa a efectiu si** apareix un cobrament duplicat, un saldo que no quadra amb el llibre, o la taquilla està més de 15 minuts sense servei.

Cada hora es revisen el resum, les incidències sense connexió i les vendes pendents de cada mòbil.

## 6. Tancament

- [ ] Cap venda pendent ni rebutjada en cap mòbil, abans de desvincular-los.
- [ ] Recàrregues = vendes + saldo pendent − deute (comptant només saldo pagat i nets d'anul·lacions).
- [ ] Caixa i datàfon quadrats per torn.
- [ ] Còpia final, retorn del saldo segons la decisió presa i reunió de revisió.

**Èxit:** diferència de 0,00 € entre el llibre i els saldos, totes les diferències de caixa explicades i cap cobrament duplicat.
