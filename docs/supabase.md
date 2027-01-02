# Versió 100% online i gratuïta: Supabase + GitHub Pages

Amb aquesta configuració no cal cap ordinador ni servidor propi, i no té cap cost:

| Peça | On s’executa |
| --- | --- |
| Base de dades | PostgreSQL de [Supabase](https://supabase.com), a la regió de la UE del projecte (l’actual és a Irlanda, `eu-west-1`) |
| API (servidor) | Una Edge Function de Supabase anomenada `api` |
| Backoffice | [GitHub Pages](https://pages.github.com), a `https://<usuari>.github.io/Cashless-Snail/` |
| App TPV | La mateixa APK de sempre: només canvia l’adreça del QR de vinculació |
| Desplegament | GitHub Actions: a cada canvi passa les proves i espera la teva aprovació |

El codi de l’API és el mateix que el de la versió local: es pot fer servir una versió, l’altra o totes dues.

## Limitacions del pla gratuït de Supabase

Abans de fer-hi un esdeveniment real, tingues en compte:

- **Pausa per inactivitat.** Supabase posa en pausa el projecte si passa una setmana sense activitat. El workflow «Manté Supabase actiu» consulta la base de dades cada dia (amb diversos reintents) per evitar-ho, i es torna a activar a si mateix perquè GitHub no el desactivi si el repositori passa 60 dies sense canvis. Si falla, GitHub envia un correu al propietari. Si tot i així es posa en pausa, les dades no es perden: al panell de Supabase, obre el projecte i prem **Resume project**.
- **Sense còpies de seguretat automàtiques.** Cal fer-les a mà (vegeu [Còpies de seguretat](#còpies-de-seguretat)).
- **500 MB de base de dades i 2 projectes actius.** És molt més del que necessita aquest sistema.
- **GitHub desactiva les tasques programades** d’un repositori que fa 60 dies que no té canvis, i avisa per correu. Si passa, torna-la a activar a la pestanya **Actions**.

El pla Pro de Supabase (uns 25 $/mes) treu la pausa i inclou còpies de seguretat diàries.

## 1. Crea el projecte a Supabase

1. Crea un compte a https://supabase.com.
2. **New project**:
   - Nom: `cashless-snail`, o el que vulguis.
   - Contrasenya de la base de dades: genera’n una de llarga i **desa-la**, perquè la necessitaràs al pas 2.
   - Regió: una de la Unió Europea, com **West EU (Ireland)** o **Central EU (Frankfurt)**.
3. Quan el projecte estigui a punt, copia’n l’identificador (*Project ref*). És la part de l’adreça del panell que va després de `/project/`, una cadena de 20 lletres, per exemple `abcdefghijklmnopqrst`.

## 2. Recull les dades que necessita GitHub

**Cadena de connexió.** Al projecte, prem **Connect**, a dalt de tot, i copia la de **Session pooler**. Té aquest format:

```
postgresql://postgres.<project-ref>:[YOUR-PASSWORD]@aws-<n>-<regió>.pooler.supabase.com:5432/postgres
```

Substitueix `[YOUR-PASSWORD]` per la contrasenya del pas 1. Ha de ser la de **Session pooler** i no la *Direct connection*, perquè GitHub Actions només es pot connectar per IPv4.

**Token d’accés.** Ves a https://supabase.com/dashboard/account/tokens i crea un token limitat al teu projecte amb aquests permisos:
- **Edge Functions**: *Read-write*
- **Edge Function Secrets**: *Read-write*

**Clau de sessions.** És una cadena aleatòria d’almenys 32 caràcters. La pots generar amb:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## 3. Configura el repositori de GitHub

Al repositori, ves a **Settings → Secrets and variables → Actions**.

A la pestanya **Secrets**, crea:

| Secret | Valor |
| --- | --- |
| `SUPABASE_ACCESS_TOKEN` | El token d’accés |
| `SUPABASE_DB_URL` | La cadena de connexió *Session pooler*, amb la contrasenya |
| `CASHLESS_JWT_SECRET` | La clau de sessions |
| `BOOTSTRAP_ADMIN_EMAIL` | El teu correu (serà l’administrador de plataforma) |
| `BOOTSTRAP_ADMIN_PASSWORD` | La teva contrasenya inicial (mínim 12 caràcters) |

A la pestanya **Variables**, crea:

| Variable | Valor |
| --- | --- |
| `SUPABASE_PROJECT_REF` | L’identificador del projecte |

Si publiques el backoffice en una altra adreça (un domini propi, per exemple), afegeix també la variable `CORS_ORIGINS` amb aquella adreça. Per defecte s’accepta `https://<usuari>.github.io`.

**Activa GitHub Pages:** ves a **Settings → Pages → Build and deployment → Source** i tria **GitHub Actions**.

**Crea els entorns protegits.** Fan que cap desplegament no surti sense la teva aprovació. Ves a **Settings → Environments** i configura’n dos: `supabase` (amb **New environment**) i `github-pages` (ja existeix si has activat GitHub Pages; si no, crea’l). A cadascun:

1. Marca **Required reviewers**, afegeix-t’hi i **desa** amb *Save protection rules*.
2. Deixa desmarcat **Prevent self-review**: si no, no podràs aprovar els teus canvis.
3. A **Deployment branches and tags**, tria *Selected branches and tags* i deixa-hi només `main`.

Si falta un entorn o no té aprovadors, el desplegament s’atura amb un error.

## 4. Desplega

A la pestanya **Actions** del repositori:

1. **Desplega a Supabase → Run workflow.** Aplica les migracions, crea el teu usuari administrador, desplega l’API i comprova que respon. Triga uns 2 minuts.
2. **Backoffice a GitHub Pages → Run workflow.** Compila el backoffice i el publica.

Tots dos passen primer les proves i després esperen l’aprovació (vegeu el punt següent). A partir d’aquí, es tornen a executar sols quan es puja a `main` un canvi que els afecta.

### Aprovar o congelar un desplegament

Quan les proves han passat, GitHub t’avisa. A la pestanya **Actions**, obre l’execució i prem **Review deployments → Approve and deploy**. Si un canvi afecta l’API i el backoffice, són dues aprovacions: fes-les seguides, perquè no quedin en versions diferents.

- **Per congelar els desplegaments** durant un esdeveniment, no n’aprovis cap. Producció no canvia. L’opció d’administrador de saltar-se l’espera (*Start all waiting jobs*) també desplega: no la facis servir.
- **Si n’hi ha diversos de pendents**, aprova només el més nou. Els antics s’aturen sols si els aproves.
- **Si una aprovació caduca** (al cap de 30 dies), torna a iniciar el workflow amb *Run workflow* des de `main`.
- **Si un desplegament falla**, repeteix-lo amb **Re-run all jobs** i torna a aprovar-lo. Amb *Re-run failed jobs*, l’API no es desplega (la tasca surt com a *skipped*), perquè l’aprovació anterior no es reaprofita.
- **Si canvies `SUPABASE_PROJECT_REF`**, rebutja els desplegaments pendents del backoffice i torna a iniciar el workflow: els pendents porten l’adreça antiga.
- **Per tornar a una versió anterior**, desfés el canvi a `main` i aprova’n el desplegament. Repetir una execució antiga no funciona, i les migracions ja aplicades no es desfan.

Obre `https://<usuari>.github.io/Cashless-Snail/` (per exemple, https://xavigaya.github.io/Cashless-Snail/) i entra amb el correu i la contrasenya de `BOOTSTRAP_ADMIN_EMAIL` i `BOOTSTRAP_ADMIN_PASSWORD`.

L’API queda a `https://<project-ref>.supabase.co/functions/v1/api`. Per comprovar que funciona, obre `…/functions/v1/api/health`.

## 5. Terminals

Fes servir la mateixa APK de l’app TPV. Al backoffice, crea un terminal i escaneja’n el QR: ja porta l’adreça de Supabase.

Els mòbils necessiten connexió a internet durant l’esdeveniment, per dades mòbils o per wifi. Si la cobertura és dolenta, és millor la versió local amb el router propi.

## Còpies de seguretat

El pla gratuït no en fa. L’ordre `scripts/copia/copia.mjs` en fa una de xifrada, la restaura en una base de dades temporal del teu ordinador i comprova que sigui idèntica a l’original. Si l’última línia no diu **CORRECTE**, la còpia no val.

### Quan cal fer-ne

- Abans d’obrir, el mateix dia de l’esdeveniment.
- En tancar cada jornada.
- Abans d’aprovar un desplegament que canviï la base de dades (un fitxer nou a `apps/api/migrations`).

### Preparació (una sola vegada)

Cal Node 22 o posterior, aquest repositori i PostgreSQL 17, la mateixa versió que Supabase o una de posterior. A Windows no cal instal·lar-lo:

1. Baixa el ZIP «Binaries» de PostgreSQL 17 de https://www.enterprisedb.com/download-postgresql-binaries.
2. Extreu-ne el contingut de la carpeta `pgsql` a `%LOCALAPPDATA%\cashless-eines\postgresql-17`.

Amb un altre sistema o una altra carpeta, posa la ruta de la carpeta `bin` de PostgreSQL a la variable `COPIA_PG_BIN`.

### Fer una còpia

En una finestra de PowerShell, dins de la carpeta del repositori i amb l’USB connectat (aquí, la unitat `E:`):

```powershell
node scripts/copia/copia.mjs fes --segona E:\
```

- **La primera vegada demana la cadena de connexió.** A Supabase, **Connect → Session pooler**: enganxa-la tal com surt, amb `[YOUR-PASSWORD]`, i prem Retorn encara que no es vegi res. Es desa sense la contrasenya.
- **Cada vegada demana la contrasenya de la base de dades i la clau de xifratge.** No es veuen ni es desen enlloc.
- **Sense la clau, la còpia no es pot recuperar.** Guarda-la en un gestor de contrasenyes, i que la tingui també l’altra persona responsable. No la desis al mateix USB.

La còpia queda a la carpeta `Cashless-copies` del teu usuari, i la segona, a l’USB. L’ordre no deixa desar-la dins d’un repositori, perquè aquest és públic.

### Comprovar una còpia antiga

```powershell
node scripts/copia/copia.mjs comprova E:\cashless-2027-08-14-093000-a1b2.copia
```

### Recuperar les dades

Es restaura sempre en un projecte **nou**, mai sobre el de producció:

1. Crea un projecte nou a Supabase ([pas 1](#1-crea-el-projecte-a-supabase)). El pla gratuït en permet dos d’actius. Ha de fer servir PostgreSQL 17 o posterior, com l’original: en una versió anterior, la restauració falla sense modificar res.
2. Restaura-hi la còpia. L’ordre demana la cadena i la contrasenya del projecte **nou**, i rebutja una base de dades que ja tingui taules:

   ```powershell
   node scripts/copia/copia.mjs restaura E:\cashless-2027-08-14-093000-a1b2.copia
   ```

3. Espera que digui **CORRECTE**.
4. A GitHub, canvia `SUPABASE_PROJECT_REF`, `SUPABASE_DB_URL` i, si cal, `SUPABASE_ACCESS_TOKEN` pels del projecte nou ([pas 3](#3-configura-el-repositori-de-github)), i torna a executar els dos desplegaments.
5. Esborra el fitxer `connexio.json` de la carpeta `Cashless-copies` i fes una còpia nova: demanarà la cadena del projecte **nou**. Si no, les còpies següents es farien del projecte antic.
6. Torna a vincular cada mòbil amb el QR del backoffice: l’adreça de l’API ha canviat. Abans, els mòbils amb vendes pendents les han d’haver enviat; si l’API antiga ja no respon, **no els desvinculis** i apunta’n les vendes.

Les operacions fetes després de la còpia no hi són: cal refer-les a partir dels tancaments de caixa.

### Qui hi té accés i quant es conserven

Les còpies contenen correus dels administradors, contrasenyes i PIN xifrats i tots els moviments.

- Hi tenen accés dues persones: la responsable del sistema i una altra de l’organització.
- Les diàries es conserven fins que es tanquen els comptes de l’esdeveniment. Després s’esborren de l’ordinador i de l’USB.
- La final es conserva el temps que indiqui la gestoria.

## Seguretat

- **API de Supabase tancada.** Supabase publica automàticament una API REST de les taules amb una clau pública. La migració `0003_tancar_api_publica.sql` activa *Row Level Security* a totes les taules i retira els permisos als rols públics, de manera que només l’Edge Function hi té accés. Al panell, *Advisors → Security* no ha de mostrar cap avís de taules exposades.
- **Autenticació pròpia.** L’Edge Function no fa servir l’autenticació de Supabase (`verify_jwt = false`): els administradors, els terminals i els operadors s’autentiquen amb el sistema de l’API, igual que a la versió local.
- **Límit d’intents.** Per adreça i minut: 10 inicis de sessió al backoffice, 60 entrades amb PIN i 30 vinculacions de terminal. A Supabase el comptador és per instància de la funció; per això els bloquejos importants es guarden a la base de dades i són exactes: un compte del backoffice es bloqueja 15 minuts després de 10 contrasenyes errònies, i un operador després de 5 PIN erronis.
- **Mida de les peticions.** L’API rebutja els cossos de més de 100 KB i només llegeix els que són `application/json`.
- **Tot va per HTTPS**, i les dades es guarden a la UE (el projecte actual, a Irlanda).

## Si alguna cosa no funciona

| Problema | Solució |
| --- | --- |
| Els workflows apareixen com a *skipped* | Falta la variable `SUPABASE_PROJECT_REF` (ha de ser una variable, no un secret) |
| «L’entorn … no existeix» o «no demana l’aprovació de ningú» | Configura l’entorn (pas 3) i torna a executar el workflow |
| «A main hi ha una versió més nova» | Aprova l’execució més recent |
| «Falten secrets del repositori» | Revisa els noms dels secrets del pas 3 |
| `Invalid access token` en desplegar | El token ha caducat o no té els permisos de *Edge Functions* i *Edge Function Secrets* |
| La migració no es pot connectar | Fes servir la cadena *Session pooler* (port 5432, usuari `postgres.<project-ref>`), amb la contrasenya |
| El backoffice diu «No es pot connectar amb el servidor» | Mira si el projecte està en pausa, i si `CORS_ORIGINS` coincideix amb l’adreça del backoffice |
| El projecte està en pausa | Al panell de Supabase, **Resume project** |
