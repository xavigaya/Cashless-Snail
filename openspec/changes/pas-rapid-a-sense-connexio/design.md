# Design

## Context

El càlcul actual és 3 × 10 s, més pauses de 0,4, 0,8 i 1,2 s. Sense cobertura evident la fallada pot ser immediata; el cas dolent és la xarxa saturada.

## Goals / Non-Goals

**Goals:** temps màxim previsible per client. **Non-Goals:** cobrar sense connexió a la taquilla.

## Decisions

- **Temps total i no per intent**, perquè és el que nota la cua.
- **Detecció pel resultat de les peticions** i no per l’estat de la xarxa del mòbil: pot haver-hi wifi sense internet.

## Risks / Trade-offs

- [Una espera curta augmenta les vendes sense connexió i, per tant, el risc de deute] → mesurar-ho a l’assaig i ajustar el valor.
