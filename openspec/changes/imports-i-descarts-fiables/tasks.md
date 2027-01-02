# Tasks

## 1. Proves (han de fallar abans dels canvis)

- [x] 1.1 Import de l’activació: preu canviat, repetida sense haver arribat i repetida ja registrada
- [x] 1.2 Errors en repetir: cada codi de la llista, `MOVEMENT_CONFLICT`, un codi desconegut i 409/422 sense format, per a venda i taquilla
- [x] 1.3 Descart i rebuig amb l’escriptura fallida, i reinici posterior

## 2. Client

- [x] 2.1 Calcular l’import a partir dels moviments, avisar si ha canviat i tornar a llegir el context
- [x] 2.2 Substituir la regla dels estats 409 i 422 per la llista de codis, amb missatge propi per a `MOVEMENT_CONFLICT`
- [x] 2.3 Separar el descart i el rebuig de la neteja després d’una confirmació

## 3. Verificació

- [x] 3.1 Proves noves i de regressió, i tipus de tots els paquets
- [x] 3.2 Revisió independent amb Codex, amb les troballes resoltes o acceptades a `design.md`
- [ ] 3.3 Comprovar en un Android amb polseres el canvi de preu durant un torn i un descart
