# Design

## Context

Decisions de l’organització (2027-01-02): el saldo sobrant es pot retornar, amb possibles costos i un termini; la polsera es compra i no hi ha fiança; una gestoria o assessoria valida les condicions.

## Goals / Non-Goals

**Goals:** retornar el saldo a la taquilla sense pagar-lo dues vegades i amb la caixa quadrada.

**Non-Goals:** transferències bancàries o devolucions a la targeta, devolucions parcials, sol·licituds per internet, retorn de fiances, traspàs del saldo d’una polsera perduda.

## Decisions

- **Es retorna tot el saldo pagat de cop.** Una devolució parcial obligaria a decidir si el cost es cobra cada vegada.
- **Cost fix per devolució, en euros.** És més fàcil d’explicar que un percentatge i no cal arrodonir. Si el saldo no supera el cost, no es fa cap devolució i el saldo no canvia.
- **Un sol moviment `refund`.** `amount_cents` és l’efectiu lliurat i `paid_delta_cents`, tot el saldo que surt de la polsera; la diferència és el cost. Així anul·lar-lo ho desfà tot alhora. Alternativa: un segon moviment per al cost, que obligaria a anul·lar-ne dos.
- **El terminal envia el saldo i el cost que ha mostrat.** Si han canviat, el servidor rebutja l’operació (`REFUND_CHANGED`) i es torna a llegir la polsera: la persona ha d’acceptar l’import abans.
- **Només en efectiu.** El sistema no està connectat al datàfon i no pot saber a quina targeta tornar els diners.
- **També amb l’esdeveniment tancat**, dins del període. Permet aturar les vendes i continuar retornant saldo.
- **L’efectiu es lliura només després de la confirmació del servidor.** Una devolució incerta es repeteix amb el mateix identificador, com una recàrrega.
- **Només un administrador pot anul·lar una devolució**, quan la persona ha tornat l’efectiu.
- **Es retorna el saldo de l’entitat**, encara que una part vingui d’un esdeveniment anterior, perquè el saldo és per polsera i entitat. S’apliquen les condicions de l’esdeveniment on es retorna.

## Risks / Trade-offs

- [Una venda sense connexió arriba després de la devolució i deixa deute] → el servidor no pot saber què té pendent un mòbil. Abans d’obrir el període, cal comprovar que cap mòbil té vendes pendents; la documentació i la configuració ho diran.
- [Una recàrrega amb targeta es retorna en efectiu] → acceptat per al pilot si la gestoria ho valida.
- [No hi ha prou efectiu al calaix] → el tancament mostra la diferència, però el sistema no ho impedeix: cal preveure el fons de canvi.
- [Saldo d’un esdeveniment anterior] → el saldo pendent del resum d’un esdeveniment pot quedar per sota del real o negatiu; el total per entitat continua quadrant.
- [Qui troba una polsera en pot cobrar el saldo] → igual que avui en pot comprar; la polsera perduda s’ha de bloquejar, i bloquejada no es retorna.

## Migration Plan

1. Còpia de la base de dades, migració i desplegament de l’API i del backoffice, amb aprovació. Les columnes noves deixen les devolucions desactivades.
2. Versió nova de l’app a les taquilles.
3. Definir el període quan la gestoria hagi validat les condicions.
