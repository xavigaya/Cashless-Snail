# Tasks

## 1. Client

- [x] 1.1 Afegir proves del client del TPV amb `fetch` simulat (sense resposta, 500, 502, 503, 504 i 4xx), que avui no existeixen
- [x] 1.2 Classificar els resultats en confirmat, rebutjat i incert a `apps/tpv/src/api.ts`

## 2. Pantalles

- [x] 2.1 Conservar l’identificador i aplicar el flux sense connexió a `SellScreen.tsx`
- [x] 2.2 Conservar l’identificador per polsera a `BoxOfficeScreen.tsx`, amb opció de descartar l’operació incerta
- [x] 2.3 Afegir el missatge de resultat incert a `feedback.ts`

## 3. Verificació

- [x] 3.1 Provar contra l’API real el cas «registrada però resposta 504» per a venda, recàrrega i activació
- [ ] 3.2 Repetir-ho en un Android amb polseres i comprovar el llibre de moviments

## 4. Correccions de la revisió amb Codex

- [x] 4.1 No enviar operacions de taquilla que no s’han pogut desar
- [x] 4.2 Reintentar la lectura de les operacions pendents sense sobreescriure-les
- [x] 4.3 Impedir el canvi entre NFC i codi en repetir una venda incerta
- [x] 4.4 Bloquejar el canvi de polsera a la taquilla mentre s’espera una resposta
