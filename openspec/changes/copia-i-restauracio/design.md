# Design

## Context

Separat de `desplegament-despres-de-proves` perquè toca dades personals i econòmiques i no depèn dels workflows.

## Goals / Non-Goals

**Goals:** poder recuperar les dades amb un procediment provat. **Non-Goals:** còpies automàtiques o canvi de pla de Supabase.

## Decisions

- **Restaurar sempre en una base de dades nova**, mai sobre la de producció.
- **Comprovar el resultat amb el llibre de moviments**: cada saldo ha de ser la suma dels seus moviments.

- **Cada còpia es comprova en crear-la**, i no només a l’assaig: una còpia que no s’ha restaurat mai no és garantia.
- **Es compara el contingut de cada taula**, a més dels recomptes i els saldos. Bolcat i resum surten del mateix instant (`pg_export_snapshot`), encara que s’estigui venent.
- **Xifratge amb el mòdul de Node** (scrypt i AES-256-GCM): no cal instal·lar res més, i detecta qualsevol alteració.
- **La comprovació es fa a l’ordinador**, amb un PostgreSQL portàtil: les dades no van a cap altre servei.
- **Custòdia** (aprovada el 2027-01-02): ordinador i USB; dues persones; les diàries fins a tancar comptes i la final segons la gestoria.

## Risks / Trade-offs

- [Les còpies contenen dades personals i econòmiques] → es desen fora del repositori, que és públic.

- [Sense la clau, una còpia no es pot recuperar] → la tenen dues persones, i es demana dues vegades en crear-la.
- [Durant la comprovació, les dades són uns segons sense xifrar al disc de l’ordinador] → el servidor temporal només escolta en aquest ordinador, té una contrasenya d’un sol ús i s’esborra en acabar.
- [La còpia es processa sencera a la memòria] → acceptat: la base de dades ocupa 12 MB i el pla gratuït la limita a 500 MB. Amb un pla superior caldria processar-la per parts.
- [Si l’ordinador s’apaga de cop durant la comprovació, les dades temporals queden al disc] → s’esborren a mà: carpetes `cashless-pg-*` de la carpeta temporal.
- [Dues còpies simultànies podrien tenir el mateix nom] → acceptat: haurien de coincidir el segon i una part aleatòria.
- [Els binaris de PostgreSQL per a Windows no porten signatura digital] → es baixen per HTTPS de la web de distribució oficial.
