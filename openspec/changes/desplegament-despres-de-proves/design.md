# Design

## Context

Repositori públic a GitHub, amb Supabase gratuït i GitHub Pages.

## Goals / Non-Goals

**Goals:** cap desplegament sense proves ni aprovació. **Non-Goals:** entorn de preproducció o canvi de pla de Supabase.

## Decisions

- **Entorn protegit de GitHub** amb aprovació per al desplegament. Alternativa: només llançament manual; és més simple, però no lliga el desplegament amb el resultat de les proves.
- **Les proves es criden com a workflow reutilitzable** des del desplegament, perquè la dependència sigui explícita.

## Risks / Trade-offs

- [Un pas manual més] → és volgut: evita canvis en ple esdeveniment.
- [Les còpies contenen dades personals i econòmiques] → es desen fora del repositori, que és públic.
