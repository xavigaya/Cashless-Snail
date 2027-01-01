# terminals-i-lectura Specification

## Purpose

Vinculació de terminals i lectura de polseres. Comportament verificat a `main` (commit f249ceb). Les mancances i decisions pendents són a `docs/revisio/estat-actual.md`, no aquí.

## Requirements

### Requirement: Vinculació amb un codi d’un sol ús

Un terminal SHALL vincular-se amb un codi de 8 caràcters, vàlid 30 minuts i d’un sol ús, escanejat en QR o escrit a mà. El servidor MUST desar només el hash del token.

**Evidència:** prova «rebutja un codi de vinculació incorrecte o ja utilitzat»; `routes/staff.ts`, `routes/tpv.ts`.

#### Scenario: Codi reutilitzat
- **WHEN** un segon dispositiu usa el mateix codi
- **THEN** l’API respon `INVALID_PAIRING_CODE`

### Requirement: Desactivació

Un terminal desactivat al backoffice SHALL perdre l’accés immediatament.

**Evidència:** prova «desactivar un terminal el deixa sense accés».

#### Scenario: Petició d’un terminal desactivat
- **WHEN** el terminal fa qualsevol petició autenticada
- **THEN** l’API respon `TERMINAL_DISABLED`

### Requirement: Lectura NFC per UID

L’app SHALL llegir només l’UID del xip, i MUST NOT escriure a la polsera. La lectura en Android ha estat confirmada per la persona responsable (1/1/2027, sense model ni xip identificats); en iPhone no s’ha provat.

**Evidència:** `apps/tpv/src/nfc.ts`; `docs/revisio/decisions.md`.

#### Scenario: Polsera llegida
- **WHEN** s’apropa una polsera amb un UID vàlid
- **THEN** l’app continua l’operació sense cap més toc

#### Scenario: Lectura fallida
- **WHEN** la lectura falla o l’UID no és vàlid
- **THEN** l’app torna a esperar una polsera sense cobrar res

### Requirement: Alternatives a l’NFC

L’app SHALL permetre identificar la polsera escanejant el QR o escrivint el codi imprès, i MUST obrir la càmera directament si l’NFC no està disponible.

**Evidència:** `apps/tpv/src/WristbandReader.tsx`; prova «activa una polsera pel codi imprès (QR)».

#### Scenario: Mòbil sense NFC
- **WHEN** s’obre la lectura en un mòbil sense NFC actiu
- **THEN** es mostra el lector de QR

### Requirement: Lector USB al backoffice

El programa pont SHALL enviar al backoffice l’UID de les polseres llegides amb un lector PC/SC, i només a orígens web autoritzats. Serveix per consultar i registrar polseres, no per cobrar.

**Evidència:** `apps/lector-nfc/main_test.go` (CI correcte); sense prova real confirmada amb el lector.

#### Scenario: Origen no autoritzat
- **WHEN** una altra pàgina web s’hi vol connectar
- **THEN** el pont respon 403
