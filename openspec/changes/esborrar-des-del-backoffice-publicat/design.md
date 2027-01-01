# Design

## Context

Amb Render o amb el servidor local que serveix el backoffice, tot és al mateix domini i el problema no es veu.

## Goals / Non-Goals

**Goals:** que el backoffice publicat pugui esborrar. **Non-Goals:** canviar orígens o permisos.

## Decisions

- Afegir `DELETE` a la llista existent. Alternativa descartada: permetre qualsevol mètode, perquè és més obert del que cal.

## Risks / Trade-offs

- [S’habilita una acció destructiva que ara no funciona en producció] → l’API ja refusa esborrar elements amb història i exigeix permisos; el backoffice demana confirmació.
