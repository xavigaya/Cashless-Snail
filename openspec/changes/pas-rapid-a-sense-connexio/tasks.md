# Tasks

## 1. Client

- [x] 1.1 Afegir proves amb temps simulat per a la primera venda, la segona, la que supera el límit, la recuperació i la taquilla
- [x] 1.2 Aplicar el temps total i l’estat de connexió a `api.ts`

## 2. Pantalla

- [x] 2.1 Afegir la pantalla d’espera i l’indicador de connexió a `SellScreen.tsx`

## 3. Verificació

- [x] 3.1 Mesurar en un Android el temps amb mode avió, wifi sense internet i xarxa lenta

  Mesurat el 2027-01-02 amb la versió `593b109` i un servidor intermedi que simula la xarxa (el cas «wifi sense internet» és un servidor que no respon mai):

  | Cas | Espera del mòbil |
  |---|---|
  | Xarxa lenta | 3,5 s, cobrada amb connexió |
  | Primera venda sense resposta | 6,0 s |
  | Venda següent | 2,0 s |
  | Venda per sobre del límit | 6,0 s, no cobrada |
  | Venda registrada sense que arribi la resposta | 6,0 s, no duplicada |
  | Mode avió | 2 s o menys, a ull |

- [ ] 3.2 Validar els 6 i 2 segons amb la persona responsable després de l’assaig
