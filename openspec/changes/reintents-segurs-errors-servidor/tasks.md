# Tasks

## 1. Client

- [ ] 1.1 Afegir proves del client del TPV amb `fetch` simulat (sense resposta, 500, 502, 503, 504 i 4xx), que avui no existeixen
- [ ] 1.2 Classificar els resultats en confirmat, rebutjat i incert a `apps/tpv/src/api.ts`

## 2. Pantalles

- [ ] 2.1 Conservar l’identificador i aplicar el flux sense connexió a `SellScreen.tsx`
- [ ] 2.2 Conservar l’identificador per polsera a `BoxOfficeScreen.tsx`, amb opció de descartar l’operació incerta
- [ ] 2.3 Afegir el missatge de resultat incert a `feedback.ts`

## 3. Verificació

- [ ] 3.1 Provar contra l’API real el cas «registrada però resposta 504» per a venda, recàrrega i activació
- [ ] 3.2 Repetir-ho en un Android amb polseres i comprovar el llibre de moviments
