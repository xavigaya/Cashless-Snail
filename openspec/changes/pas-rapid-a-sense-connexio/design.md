# Design

## Context

El càlcul actual és 3 × 10 s, més pauses de 0,4, 0,8 i 1,2 s. Sense cobertura evident la fallada pot ser immediata; el cas dolent és la xarxa saturada.

## Goals / Non-Goals

**Goals:** temps màxim previsible per client. **Non-Goals:** cobrar sense connexió a la taquilla.

## Decisions

- **Temps total i no per intent**, perquè és el que nota la cua.
- **Detecció pel resultat de les peticions** i no per l’estat de la xarxa del mòbil: pot haver-hi wifi sense internet.

- **Qualsevol resposta del servidor, també un rebuig, vol dir que torna a respondre.** L’enviament de les vendes pendents, cada 15 segons, serveix per detectar-ho sense esperar una altra venda.
- **Les vendes que superen el límit sense connexió sempre esperen 6 segons**: amb 2, en una xarxa lenta potser no es podrien cobrar mai.
- **Una fallada d’una petició començada abans de l’última resposta correcta no compta**: pot arribar tard.

## Risks / Trade-offs

- [Una espera curta augmenta les vendes sense connexió i, per tant, el risc de deute] → mesurar-ho a l’assaig i ajustar el valor.
