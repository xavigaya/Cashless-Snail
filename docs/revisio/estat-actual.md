# Estat actual de Cashless Snail

Revisió de `main` (`f249ceb`, 11/11/2026), feta l'1/1/2027. El comportament verificat és a `openspec/specs/`; aquí hi ha el resum, les mancances i els riscos.

**Etiquetes:** **V** verificada (prova executada o codi llegit) · **I** inferida · **D** desconeguda · **P** pendent de decisió. Els números P remeten a [decisions.md](decisions.md).

## Conclusió

El nucli de saldos és sòlid: és transaccional, resisteix duplicats i vendes simultànies, i està ben provat. **Encara no està llest per a diners reals.** Abans del pilot cal resoldre els reintents després d'errors del servidor, decidir què passa amb el saldo sobrant i assajar-ho amb dispositius.

## Arquitectura

```
App TPV (Expo, Android/iOS) ──┐
                              ├─ API (Hono) ── PostgreSQL
Backoffice (React) ───────────┘
   └─ Lector USB (programa Go a l'ordinador)
```

- La mateixa API funciona a Supabase (Edge Function), a Render o en un ordinador local, sempre amb una sola base de dades. No hi ha sincronització entre servidors. **V**
- Supabase està desplegat i la comprovació diària responia correctament l'1/1/2027. **V**

## Perfils i operacions

| Perfil | On | Pot fer |
| --- | --- | --- |
| Administrador de plataforma | Backoffice | Tot, incloses les entitats |
| Administrador d'entitat | Backoffice | Esdeveniments i usuaris de la seva entitat |
| Responsable d'esdeveniment | Backoffice | Configuració, catàleg, equip, polseres, anul·lacions i caixa del seu esdeveniment |
| Cap de barra | Barra o cuina | Vendre, consultar saldo i anul·lar vendes |
| Caixer i cambrer | Barra o cuina | Vendre i consultar saldo (permisos idèntics, P7) |
| Taquiller | Taquilla | Activar, recarregar i portar la caixa |
| Assistent | — | No té compte ni cap pantalla pròpia |

## Fluxos actuals

1. **Activació:** la taquilla llegeix la polsera i en cobra el preu i la fiança, un cop per esdeveniment.
2. **Recàrrega:** en efectiu o amb targeta cobrada fora del sistema, dins d'un torn de caixa.
3. **Venda:** productes → *Cobra* → polsera → resultat verd o vermell.
4. **Sense resposta del servidor:** la barra cobra fins al límit i ho envia després. La taquilla no pot operar.
5. **Anul·lació:** moviment invers. Al terminal només vendes; al backoffice, també recàrregues.

## Proves

| Comprovació | Resultat |
| --- | --- |
| Proves de l'API contra PostgreSQL 16, executades en aquesta revisió | 48 de 48 correctes (el README encara diu 27) |
| Lògica compartida i comprovació de tipus | 8 de 8, i tipus correctes |
| CI de `f249ceb`, inclosos l'Edge Function i el lector USB | Correcte |
| App TPV | Cap prova automàtica |
| Backoffice | Cap prova automàtica de navegador |
| Android amb polseres | Confirmat per la persona responsable; model, xip i versió de l'app **D** |
| iPhone, lector USB, càrrega i autonomia de bateria | Sense proves **D** |

## Mancances

M1 i M2 estan corregides a `main` i provades en un Android amb polseres; cada mòbil necessita la versió nova de l'app. M4 i M6 estan corregides i desplegades.

| # | Gravetat | Mancança | Evidència | Resposta |
| --- | --- | --- | --- | --- |
| M1 | Alta | Després d'un error 5xx, el TPV canvia l'identificador: si l'operació ja s'havia registrat, repetir-la la pot duplicar | Canvi d'identificador **V**; duplicat **I** · `SellScreen.tsx`, `BoxOfficeScreen.tsx` | `reintents-segurs-errors-servidor` |
| M2 | Alta | Amb un error 502, 503 o 504 no s'activa la venda sense connexió | **V**, simulat amb el client del TPV | `reintents-segurs-errors-servidor` |
| M3 | Alta | No es pot retornar la fiança ni donar saldo promocional: els tipus de moviment existeixen, però cap ruta els crea. Corregit en part: el saldo pagat es retorna a la taquilla (`devolucio-del-saldo`) | **V** · `enums.ts`, `routes/` | P3, P4 |
| M4 | Alta | El desplegament i les migracions no esperen les proves | **V** · `supabase.yml` | `desplegament-despres-de-proves` |
| M5 | Alta | Sense còpies automàtiques. Corregit en part: les còpies són manuals, xifrades i comprovades, i la restauració s'ha assajat el 2027-01-02 | **V** · `docs/supabase.md` | `copia-i-restauracio` |
| M6 | Mitjana | El backoffice publicat no pot esborrar res: el CORS no permet `DELETE` | **V**, petició prèvia executada | `esborrar-des-del-backoffice-publicat` |
| M7 | Mitjana | Fins a uns 32 segons d'espera abans de cobrar sense connexió, a cada venda | **V** pel codi · `api.ts` | `pas-rapid-a-sense-connexio` |
| M8 | Mitjana | Una polsera llegida per NFC i pel codi imprès pot quedar com dues polseres amb saldos separats, si no s'han importat junts l'UID i el codi | **V** pel codi · `findOrCreateWristband` | P1, P2 |
| M9 | Mitjana | L'UID i el QR no demostren que la polsera sigui autèntica. `docs/lector-nfc.md` diu que l'UID «no es pot copiar fàcilment», però hi ha targetes que l'imiten | Falta de verificació **V**; facilitat de còpia **I** | P2 |
| M10 | Mitjana | El backoffice no pot canviar contrasenyes ni desactivar administradors | **V** · cap ruta | Proposta posterior |
| M11 | Mitjana | Crear operadors o canviar-los el PIN o el rol no queda a l'auditoria | **V** · `routes/staff.ts` | Proposta posterior |
| M12 | Mitjana | Les línies de venda i l'auditoria no tenen la protecció contra modificacions que sí que tenen els moviments | **V** · migració `0001` | Proposta posterior |
| M13 | Baixa | Les vendes pendents es desen al mòbil sense xifrar; l'especificació inicial les volia xifrades | **V** · `offline.ts` | P, després del pilot |
| M14 | Baixa | L'app accepta servidors sense HTTPS, necessari per al mode local | **V** · `app.json` | Revisar-ho amb el servidor local |

## Dades i seguretat

- Les polseres són anònimes. Es tracten noms d'operadors, noms i correus d'administradors, i tots els moviments econòmics. **V**
- Contrasenyes i PIN amb scrypt, tokens de terminal amb hash, bloqueig per intents i taules tancades a l'API pública de Supabase. **V** pel codi; la configuració real de Supabase no s'ha inspeccionat. **D**
- No hi ha doble factor, termini de conservació ni procediment d'esborrament de dades. **V**
- El repositori és públic: cap còpia ni dada real no s'hi ha de pujar. **V**

## Observabilitat

Hi ha `/health`, una comprovació diària i l'última connexió de cada terminal. No hi ha alertes durant l'esdeveniment, i el backoffice no sap quantes vendes pendents té cada mòbil. **V**

## UX i accessibilitat

Ordenat per impacte. Basat en el codi; no s'ha observat cap usuari real.

| Prioritat | Problema | Afecta | Resultat desitjat | Com es verifica |
| --- | --- | --- | --- | --- |
| 1 | Un error del servidor es mostra com a «No s'ha pogut cobrar», encara que no se sap (M1) | Barra, taquilla, client | Dir que és incert i repetir sense duplicar | Simular un 504 després de registrar la venda |
| 2 | Espera llarga amb mala xarxa i sense pantalla d'espera (M7) | Barra i cua | Resultat en 6 segons o menys | Cronometrar amb wifi sense internet |
| 3 | Lectura NFC fallida sense avís | Tots els operadors | Avís i alternativa visible | Retirar la polsera abans d'hora |
| 4 | Es poden tocar productes mentre es cobra, i es perden quan la venda acaba bé | Barra | Cistella bloquejada mentre es cobra | Tocar un producte durant el cobrament |
| 5 | *Anul·la* actua amb un sol toc | Cap de barra, client | Confirmació amb import i productes | Toc accidental i cancel·lació |
| 6 | Cal buidar la cistella per treure una unitat | Barra | Treure una sola unitat | Corregir una comanda de 4 productes |
| 7 | Contrast del text blanc: 2,2:1 sobre taronja i 3,4:1 sobre verd | Tothom, sobretot a l'exterior | 4,5:1 o més | Càlcul i prova al sol |
| 8 | *Surt* sense xarxa deixa la barra sense poder entrar, i no avisa | Barra | Avís abans de sortir | Prémer *Surt* en mode avió |
| 9 | La caixa s'escriu en cèntims i la recàrrega en euros | Taquilla | Un sol criteri | Un taquiller nou obre la caixa amb 50 € |
| 10 | Només hi ha vibració, sense so | Barra sorollosa o amb el mòbil fixat | Validar si cal so | Assaig amb soroll |

Els punts 1 a 7 tenen un canvi OpenSpec proposat. Els punts 8 a 10 s'han de validar primer a l'assaig.

## Prioritats recomanades

1. `reintents-segurs-errors-servidor`: toca diners.
2. `desplegament-despres-de-proves`: protegeix el pilot.
3. `esborrar-des-del-backoffice-publicat`: petit i independent.
4. `pas-rapid-a-sense-connexio`: depèn del primer.
5. `cobrament-clar-i-recuperable`.
6. `copia-i-restauracio`: abans del pilot; no depèn de cap altre.

El servidor local sincronitzat queda per després del pilot. Haurà de garantir que mai hi hagi dos servidors acceptant cobraments alhora.
