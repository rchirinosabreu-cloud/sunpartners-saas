# Matriz de permisos

Este documento se genera solo (`npm run permisos:matriz`) a partir de `server/src/permissions.js` y de las rutas que Express tiene registradas. No se edita a mano.

## Cómo funciona

- Cada persona tiene un **rol** (Administrador, Editor o Consultor) y unas **casillas** por módulo que se marcan en Equipo.
- El **administrador** entra a todo, siempre. Solo un administrador crea o edita personas y cambia los ajustes generales.
- Al elegir un rol, Equipo propone las casillas de la tabla de abajo. Después se pueden marcar o desmarcar persona por persona.
- Una persona sin casillas guardadas tiene las que propone su rol.
- El servidor lee el rol y las casillas de la base en cada petición: un cambio en Equipo vale de inmediato.
- Quien tiene Cotizaciones puede leer clientes, bodega y catálogo aunque no tenga esos módulos, porque los necesita para cotizar.

## Lo que propone cada rol

| Casilla | Clave | Administrador | Editor | Consultor |
|---|---|---|---|---|
| Cotizaciones | `cotizaciones` | Sí | Sí | No |
| Tasks | `tareas` | Sí | Sí | Sí |
| Bodega | `inventario` | Sí | Sí | Sí |
| Catálogo | `comercial` | Sí | Sí | Sí |
| Clientes | `clientes` | Sí | Sí | Sí |
| CRM | `crm` | Sí | No | No |
| Equipo | `equipo` | Sí | Sí | No |
| Tesorería | `tesoreria` | Sí | No | No |
| Editar y archivar cotizaciones de cualquier persona | `cotizaciones-todas` | Sí | No | No |
| Borrar productos de bodega y catálogo | `inventario-borrar` | Sí | Sí | No |
| Borrar clientes | `clientes-borrar` | Sí | No | No |
| Borrar tareas | `tareas-borrar` | Sí | Sí | No |
| Registrar y editar en Tesorería | `tesoreria-registrar` | Sí | No | No |
| Anular, cerrar y deshacer en Tesorería | `tesoreria-anular` | Sí | No | No |

## Reglas que dependen del registro

- **Cotizaciones.** Editar el contenido o el estado de una cotización exige ser quien la creó, o tener `cotizaciones-todas`. Un consultor con Cotizaciones ve solo las suyas, salvo que tenga `cotizaciones-todas`.
- **Anuncios.** Los borra su autor o un administrador.
- **Foto de perfil.** Cada persona cambia la suya; la de otra persona, solo un administrador.
- **Rol propio.** Un administrador no puede quitarse a sí mismo el rol de administrador.

## Rutas de la API (132)

`a o b`: basta una de las dos casillas. `a + b`: hacen falta las dos.

| Método | Ruta | Quién puede |
|---|---|---|
| GET | `/api/announcements` | Todo el equipo |
| POST | `/api/announcements` | Todo el equipo |
| DELETE | `/api/announcements/:id` | Todo el equipo |
| POST | `/api/auth/change-password` | Todo el equipo |
| POST | `/api/auth/login` | Pública |
| POST | `/api/auth/logout` | Pública |
| GET | `/api/auth/me` | Todo el equipo |
| GET | `/api/clients` | `clientes` o `cotizaciones` |
| POST | `/api/clients` | `clientes` |
| DELETE | `/api/clients/:id` | `clientes-borrar` |
| PUT | `/api/clients/:id` | `clientes` |
| GET | `/api/clients/check-duplicates` | `clientes` o `cotizaciones` |
| POST | `/api/clients/cleanup` | Solo administrador |
| GET | `/api/crm/catalogos` | `crm` |
| GET | `/api/crm/oportunidades` | `crm` |
| POST | `/api/crm/oportunidades` | `crm` |
| GET | `/api/crm/oportunidades/:id` | `crm` |
| PUT | `/api/crm/oportunidades/:id` | `crm` |
| POST | `/api/crm/oportunidades/:id/archivar` | `crm` |
| POST | `/api/crm/oportunidades/:id/cliente` | `crm` |
| POST | `/api/crm/oportunidades/:id/cotizacion` | `crm` |
| POST | `/api/crm/oportunidades/:id/etapa` | `crm` |
| POST | `/api/crm/oportunidades/:id/gestiones` | `crm` |
| POST | `/api/crm/oportunidades/:id/semaforo` | `crm` |
| GET | `/api/crm/seguimientos` | `crm` |
| GET | `/api/crm/tablero` | `crm` |
| GET | `/api/inventory` | `comercial` o `cotizaciones` |
| DELETE | `/api/inventory/:id` | `inventario-borrar` |
| GET | `/api/inventory/alerts` | Todo el equipo |
| GET | `/api/inventory/bodega` | `inventario` o `cotizaciones` |
| POST | `/api/inventory/bodega` | `inventario` |
| PUT | `/api/inventory/bodega/:id` | `inventario` |
| GET | `/api/inventory/commercial` | `comercial` o `cotizaciones` |
| POST | `/api/inventory/commercial` | `comercial` |
| PUT | `/api/inventory/commercial/:id` | `comercial` |
| POST | `/api/inventory/soft-delete/:id` | `inventario-borrar` |
| GET | `/api/quotations` | `cotizaciones` |
| POST | `/api/quotations` | `cotizaciones` |
| GET | `/api/quotations/:id` | `cotizaciones` |
| PUT | `/api/quotations/:id` | `cotizaciones` |
| PATCH | `/api/quotations/:id/archive` | `cotizaciones` + `cotizaciones-todas` |
| GET | `/api/quotations/:id/availability` | `cotizaciones` |
| PUT | `/api/quotations/:id/heal-from-logistics` | `cotizaciones` |
| PUT | `/api/quotations/:id/planning` | `cotizaciones` |
| GET | `/api/quotations/:id/purchase-order-link` | `cotizaciones` |
| POST | `/api/quotations/:id/secure-link` | `cotizaciones` |
| PUT | `/api/quotations/:id/status` | `cotizaciones` |
| PATCH | `/api/quotations/:id/unarchive` | `cotizaciones` + `cotizaciones-todas` |
| GET | `/api/quotations/public/:hash` | Pública |
| POST | `/api/quotations/public/:hash/approve` | Pública |
| POST | `/api/quotations/public/:hash/formalize` | Pública |
| POST | `/api/quotations/public/:hash/reject` | Pública |
| GET | `/api/settings` | Todo el equipo |
| POST | `/api/settings` | Solo administrador |
| GET | `/api/settings/:key` | Todo el equipo |
| GET | `/api/tasks` | `tareas` |
| POST | `/api/tasks` | `tareas` |
| DELETE | `/api/tasks/:id` | `tareas-borrar` |
| PUT | `/api/tasks/:id` | `tareas` |
| GET | `/api/tasks/dashboard-stats` | Todo el equipo |
| GET | `/api/tasks/history` | `tareas` |
| GET | `/api/tesoreria/avisos` | `tesoreria` |
| GET | `/api/tesoreria/bancos` | `tesoreria` |
| GET | `/api/tesoreria/caja-menor` | `tesoreria` |
| POST | `/api/tesoreria/caja-menor/aclaraciones` | `tesoreria` + `tesoreria-registrar` |
| POST | `/api/tesoreria/caja-menor/evaluar` | `tesoreria` |
| POST | `/api/tesoreria/caja-menor/solicitudes` | `tesoreria` + `tesoreria-registrar` |
| POST | `/api/tesoreria/caja-menor/solicitudes/:id/anular` | `tesoreria` + `tesoreria-anular` |
| POST | `/api/tesoreria/caja-menor/solicitudes/:id/enlazar` | `tesoreria` + `tesoreria-registrar` |
| GET | `/api/tesoreria/cartera/:lado` | `tesoreria` |
| GET | `/api/tesoreria/conciliacion/:cuenta` | `tesoreria` |
| GET | `/api/tesoreria/conciliacion/:cuenta/cargos` | `tesoreria` |
| POST | `/api/tesoreria/conciliacion/:cuenta/cargos` | `tesoreria` + `tesoreria-registrar` |
| POST | `/api/tesoreria/conciliacion/:cuenta/conciliar` | `tesoreria` + `tesoreria-registrar` |
| POST | `/api/tesoreria/conciliacion/:cuenta/eliminar-mes` | `tesoreria` + `tesoreria-anular` |
| POST | `/api/tesoreria/conciliacion/:cuenta/extracto` | `tesoreria` + `tesoreria-registrar` |
| GET | `/api/tesoreria/conciliacion/:cuenta/tablero` | `tesoreria` |
| GET | `/api/tesoreria/conciliaciones` | `tesoreria` |
| POST | `/api/tesoreria/conciliaciones/:id/deshacer` | `tesoreria` + `tesoreria-anular` |
| GET | `/api/tesoreria/conciliaciones/cargue` | `tesoreria` |
| GET | `/api/tesoreria/cuentas` | `tesoreria` |
| POST | `/api/tesoreria/cuentas` | `tesoreria` + `tesoreria-registrar` |
| GET | `/api/tesoreria/cuentas-en-negativo` | `tesoreria` |
| GET | `/api/tesoreria/cuentas/:codigo/movimientos` | `tesoreria` |
| GET | `/api/tesoreria/cxc/:terceroId` | `tesoreria` |
| GET | `/api/tesoreria/cxc/:terceroId/cruce` | `tesoreria` |
| POST | `/api/tesoreria/cxc/:terceroId/cruce` | `tesoreria` + `tesoreria-registrar` |
| GET | `/api/tesoreria/cxc/:terceroId/recaudos` | `tesoreria` |
| GET | `/api/tesoreria/cxp/:terceroId` | `tesoreria` |
| POST | `/api/tesoreria/cxp/pagar` | `tesoreria` + `tesoreria-registrar` |
| GET | `/api/tesoreria/depositos` | `tesoreria` |
| GET | `/api/tesoreria/documentos` | `tesoreria` |
| POST | `/api/tesoreria/documentos` | `tesoreria` + `tesoreria-registrar` |
| GET | `/api/tesoreria/documentos/:id` | `tesoreria` |
| PUT | `/api/tesoreria/documentos/:id` | `tesoreria` + `tesoreria-registrar` |
| POST | `/api/tesoreria/documentos/:id/anular` | `tesoreria` + `tesoreria-anular` |
| POST | `/api/tesoreria/documentos/:id/fecha` | `tesoreria` + `tesoreria-registrar` |
| POST | `/api/tesoreria/documentos/:id/reactivar` | `tesoreria` + `tesoreria-anular` |
| GET | `/api/tesoreria/eventos` | `tesoreria` |
| POST | `/api/tesoreria/eventos` | `tesoreria` + `tesoreria-registrar` |
| GET | `/api/tesoreria/eventos/:id` | `tesoreria` |
| PUT | `/api/tesoreria/eventos/:id` | `tesoreria` + `tesoreria-registrar` |
| POST | `/api/tesoreria/eventos/:id/anular` | `tesoreria` + `tesoreria-anular` |
| POST | `/api/tesoreria/eventos/:id/cerrar` | `tesoreria` + `tesoreria-anular` |
| GET | `/api/tesoreria/eventos/:id/cierre` | `tesoreria` |
| POST | `/api/tesoreria/eventos/:id/reabrir` | `tesoreria` + `tesoreria-anular` |
| POST | `/api/tesoreria/eventos/:id/reactivar` | `tesoreria` + `tesoreria-anular` |
| GET | `/api/tesoreria/eventos/sin-cerrar` | `tesoreria` |
| POST | `/api/tesoreria/importar-qoda` | `tesoreria` + Solo administrador |
| GET | `/api/tesoreria/informes/anios` | `tesoreria` |
| GET | `/api/tesoreria/informes/balance` | `tesoreria` |
| GET | `/api/tesoreria/informes/cierre-mes` | `tesoreria` |
| GET | `/api/tesoreria/informes/cxp-semana` | `tesoreria` |
| GET | `/api/tesoreria/informes/resultados` | `tesoreria` |
| GET | `/api/tesoreria/informes/retiros` | `tesoreria` |
| GET | `/api/tesoreria/informes/salud` | `tesoreria` |
| GET | `/api/tesoreria/ordenes` | `tesoreria` |
| POST | `/api/tesoreria/pagos-lote` | `tesoreria` + `tesoreria-registrar` |
| POST | `/api/tesoreria/recaudos-lote` | `tesoreria` + `tesoreria-registrar` |
| GET | `/api/tesoreria/resumen` | `tesoreria` |
| GET | `/api/tesoreria/resumen-financiero` | `tesoreria` |
| GET | `/api/tesoreria/terceros` | `tesoreria` |
| POST | `/api/tesoreria/terceros` | `tesoreria` + `tesoreria-registrar` |
| PUT | `/api/tesoreria/terceros/:id` | `tesoreria` + `tesoreria-registrar` |
| GET | `/api/tesoreria/terceros/:id/extracto` | `tesoreria` |
| GET | `/api/tesoreria/tipos` | `tesoreria` |
| GET | `/api/users` | Todo el equipo |
| POST | `/api/users` | Solo administrador |
| PUT | `/api/users/:id` | Solo administrador |
| POST | `/api/users/:id/profile-picture` | Todo el equipo |
| GET | `/api/users/permission-catalog` | Todo el equipo |
| POST | `/api/users/profile-picture` | Todo el equipo |

Las casillas se llaman así en pantalla: `cotizaciones` = Cotizaciones; `tareas` = Tasks; `inventario` = Bodega; `comercial` = Catálogo; `clientes` = Clientes; `crm` = CRM; `equipo` = Equipo; `tesoreria` = Tesorería; `cotizaciones-todas` = Editar y archivar cotizaciones de cualquier persona; `inventario-borrar` = Borrar productos de bodega y catálogo; `clientes-borrar` = Borrar clientes; `tareas-borrar` = Borrar tareas; `tesoreria-registrar` = Registrar y editar en Tesorería; `tesoreria-anular` = Anular, cerrar y deshacer en Tesorería.
