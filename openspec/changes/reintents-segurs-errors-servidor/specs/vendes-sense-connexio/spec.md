## ADDED Requirements

### Requirement: Servidor no disponible
El terminal SHALL aplicar el flux de venda sense connexió, amb el mateix identificador i el mateix límit, quan rebi 502, 503 o 504.

#### Scenario: Servei en pausa
- **WHEN** el proveïdor respon 503 i l’import és dins del límit
- **THEN** la venda es desa com a pendent i es mostra la pantalla taronja

#### Scenario: Error de negoci
- **WHEN** el servidor respon amb saldo insuficient o polsera bloquejada
- **THEN** la venda no passa mai al flux sense connexió
