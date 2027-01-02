# Design

## Context

Repositori públic a GitHub, amb Supabase gratuït i GitHub Pages. Una sola persona puja els canvis i els aprova.

## Goals / Non-Goals

**Goals:** cap desplegament sense proves ni aprovació. **Non-Goals:** entorn de preproducció, canvi de pla de Supabase, còpies de seguretat (canvi `copia-i-restauracio`).

## Decisions

- **Les proves es criden com a workflow reutilitzable** des de cada desplegament, perquè la dependència sigui explícita. Les etapes van en cadena: proves → comprovacions → aprovació → desplegament.
- **Dos entorns protegits de GitHub**, `supabase` i `github-pages`, amb aprovació. Alternativa: només llançament manual; és més simple, però no lliga el desplegament amb el resultat de les proves.
- **El workflow comprova que l’entorn demana aprovació** abans de fer-lo servir, perquè GitHub crea sense protecció els entorns que no existeixen. Si no ho pot comprovar, s’atura.
- **Un commit antic es detecta comparant els fitxers**, no el número de commit: si `main` ha avançat però no ha canviat res del que es desplega, el desplegament pendent continua sent vàlid.
- **A Supabase, l’aprovació és una tasca a part del desplegament**: així un desplegament que espera aprovació no bloqueja el següent, i un de començat no s’interromp a mitja migració. L’aprovació només val per a l’intent en què s’ha donat.
- **Al backoffice no hi ha cua ni cancel·lació**: així una execució antiga no en pot treure una de vigent. Les antigues es descarten en comparar la versió.

## Risks / Trade-offs

- [Un pas manual més, i dos si canvien l’API i el backoffice] → és volgut: evita canvis en ple esdeveniment.
- [Les proves es passen més d’una vegada per commit] → un parell de minuts, sense cost en un repositori públic.
- [Qui pot escriure al repositori pot canviar els workflows o saltar-se l’aprovació com a administrador] → avui només hi té accés la persona propietària. Si s’hi afegeix algú, cal passar els secrets a l’entorn `supabase`.
- [Per tornar a una versió anterior no n’hi ha prou de repetir un desplegament antic] → cal desfer el canvi a `main` i aprovar-lo.
- [Sense cua al backoffice, dues publicacions aprovades es podrien encavalcar] → acceptat: publicar dura uns segons, i una versió més nova ha de passar abans les proves, que duren més d’un minut. Una cua demanaria una segona aprovació, perquè GitHub Pages exigeix l’entorn a la tasca que publica.
- [El backoffice pendent porta l’adreça de Supabase de quan es va compilar] → acceptat i documentat: si es canvia de projecte, cal rebutjar els pendents i tornar a iniciar el workflow.
