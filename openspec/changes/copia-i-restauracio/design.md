# Design

## Context

Separat de `desplegament-despres-de-proves` perquè toca dades personals i econòmiques i no depèn dels workflows.

## Goals / Non-Goals

**Goals:** poder recuperar les dades amb un procediment provat. **Non-Goals:** còpies automàtiques o canvi de pla de Supabase.

## Decisions

- **Restaurar sempre en una base de dades nova**, mai sobre la de producció.
- **Comprovar el resultat amb el llibre de moviments**: cada saldo ha de ser la suma dels seus moviments.

## Risks / Trade-offs

- [Les còpies contenen dades personals i econòmiques] → es desen fora del repositori, que és públic.

## Open Questions

- On es desen les còpies, qui hi té accés i quant de temps es conserven.
