# Tasks

## 1. Comprovacions prèvies

- [x] 1.1 Escriure les proves de l’entorn protegit, de la versió vigent i de l’ordre de les etapes, i veure-les fallar
- [x] 1.2 Implementar `.github/scripts/desplegament.mjs`

## 2. Flux de desplegament

- [x] 2.1 Fer reutilitzable `ci.yml` i exigir-lo a `supabase.yml` i `backoffice-pages.yml`
- [x] 2.2 Encadenar proves, comprovacions, aprovació i desplegament
- [x] 2.3 Documentar a `docs/supabase.md` la configuració, l’aprovació i la congelació

## 3. Verificació

- [x] 3.1 Comprovar en una branca de prova que una prova fallida atura el desplegament
- [x] 3.2 Comprovar que una execució manual des d’una branca s’atura amb les proves correctes
- [x] 3.3 Revisió independent amb Codex, amb les troballes resoltes o acceptades a `design.md`
- [x] 3.4 Configurar els entorns `supabase` i `github-pages` a GitHub (persona propietària), abans de fusionar
- [x] 3.5 Comprovar a `main` que el primer desplegament espera l’aprovació
