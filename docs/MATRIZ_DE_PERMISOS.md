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

## Reglas que dependen del registro

- **Cotizaciones.** Editar el contenido o el estado de una cotización exige ser quien la creó, o tener `cotizaciones-todas`. Un consultor con Cotizaciones ve solo las suyas, salvo que tenga `cotizaciones-todas`.
- **Anuncios.** Los borra su autor o un administrador.
- **Foto de perfil.** Cada persona cambia la suya; la de otra persona, solo un administrador.
- **Rol propio.** Un administrador no puede quitarse a sí mismo el rol de administrador.

## Rutas de la API (67)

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
| GET | `/api/users` | Todo el equipo |
| POST | `/api/users` | Solo administrador |
| PUT | `/api/users/:id` | Solo administrador |
| POST | `/api/users/:id/profile-picture` | Todo el equipo |
| GET | `/api/users/permission-catalog` | Todo el equipo |
| POST | `/api/users/profile-picture` | Todo el equipo |

Las casillas se llaman así en pantalla: `cotizaciones` = Cotizaciones; `tareas` = Tasks; `inventario` = Bodega; `comercial` = Catálogo; `clientes` = Clientes; `crm` = CRM; `equipo` = Equipo; `tesoreria` = Tesorería; `cotizaciones-todas` = Editar y archivar cotizaciones de cualquier persona; `inventario-borrar` = Borrar productos de bodega y catálogo; `clientes-borrar` = Borrar clientes; `tareas-borrar` = Borrar tareas.
