# Health score de la plataforma

Rodny, 1 de diciembre de 2026: «necesito hacer un health score completo del proyecto y subir el nivel de esto como hice con la plataforma de Brain Studio». Este documento explica cómo se mide la nota, qué se frena desde hoy y el plan para llevarla a 10 de 10. El diagnóstico del día en que se creó el medidor está en [DIAGNOSTICO_PLATAFORMA_2026-12-01.md](DIAGNOSTICO_PLATAFORMA_2026-12-01.md).

**10 de 10 no significa «perfecta».** Significa cumplir un estándar que se puede medir. Por eso la nota la da un medidor, no una opinión: cada área tiene criterios que se cumplen o no, y lo que se puede leer del código se lee del código.

## Cómo se mide

```bash
npm run health
```

Muestra la nota de cada una de las siete áreas (criterios cumplidos sobre el total, de 0 a 10) y, de cada criterio pendiente, qué falta. La nota general es el promedio de las siete. El informe completo consulta además las vulnerabilidades (`npm audit --omit=dev`); `npm run health -- --rapido` se salta esa consulta y `-- --json` lo entrega como datos.

Las siete áreas son Producto, Pruebas, Permisos, Seguridad, Organización del código, Operación y Datos y respaldo. Son las mismas del medidor de Intelligence, salvo la última: allá es «Lista para otro cliente» y aquí, como EventSuite es de un solo cliente, se mide lo que más le importa a ese cliente, que es no perder sus datos.

Hay tres clases de criterio:

- **Lo que ya se tiene.** Contraseñas con hash, sesión en cookie protegida, enlaces firmados, borrado con rastro. Cuenta mientras la pieza siga en el código; si alguien la quita, la nota baja.
- **Lo que se lee del código.** Archivos de más de 800 líneas, rutas que solo piden sesión, vulnerabilidades, lo que corre la revisión automática, cómo se despliega la base.
- **Lo que confirma una persona.** Una restauración probada, el chequeo de salud en Railway, el repositorio privado. Se anota en `scripts/health-score-manual.json` con la fecha, quién y la evidencia, y algunas confirmaciones vencen (copias y restauración a los 90 días, revisión externa al año). No se anota nada que no se haya hecho de verdad.

La nota del medidor es más estricta que una apreciación general: solo cuenta lo demostrado.

## Lo que se frena desde hoy

`npm run health:check` corre en cada cambio (control **Build and Test** de `.github/workflows/ci.yml`) y falla si, frente a `scripts/health-score-baseline.json`, aparece:

1. un archivo nuevo de más de 800 líneas en `client/src` o `server/src`;
2. una ruta nueva de la API que solo pide haber iniciado sesión, sin declarar qué rol puede usarla;
3. una ruta que responde sin sesión y no está en la lista de rutas públicas del medidor (entrar, salir y la cotización pública por enlace).

Lo que ya existía quedó anotado en la línea base (2 archivos grandes y 18 rutas que solo piden sesión al crearla) y se va sacando por fases. Un archivo grande que sigue creciendo avisa pero no frena.

Una ruta declara su rol con `checkRole([...])`, `adminMiddleware`, `checkQuotationPermission` o una revisión de `req.userRole` en el archivo de rutas. Para decir a propósito «cualquier persona del equipo» se usará un guardián llamado `todoElEquipo` (fase 3): así se distingue una decisión de un olvido.

Cuando algo mejora, `npm run health:update` encoge la línea base. **Nunca se le añade a mano para que un cambio pase**: eso es bajar la nota, y es decisión de Rodny.

Para que la puerta frene de verdad falta un ajuste en GitHub: exigir el control **Build and Test** para fusionar en `main` (protección de rama). Hasta entonces la revisión corre y avisa, pero no bloquea.

## El plan

| Fase | Qué | Nota al cerrarla |
|---|---|---:|
| 0 | Este medidor, sus pruebas y la revisión automática (pruebas, compilación y puerta del medidor) | 3,4 |
| 1 | Lo urgente, sin cambiar cómo funciona la plataforma: repositorio privado y sin datos del cliente, dependencias al día, límite de intentos, cabeceras de seguridad, CORS, copias programadas, restauración probada, chequeo de salud real, vigilante externo, registro de errores y rama protegida | 5,7 |
| 2 | Despliegue seguro de la base: migraciones con versión, nada de SQL al arrancar y un entorno de pruebas aparte de producción | 6,4 |
| 3 | Permisos y pruebas: rol declarado en cada ruta, matriz de permisos, prueba de «sin permiso responde no», base real y recorridos de navegador en cada cambio, cobertura | 8,0 |
| 4 | Código y producto: revisión de estilo limpia, partir los dos archivos grandes, limpiar el repositorio, carga por pantallas, aviso de error en pantalla, tipografía de las reglas, guía de uso, revisión en móvil y accesibilidad | 9,9 |

El último décimo es la revisión de seguridad externa, que es una decisión de Rodny. Las notas de cada fase son metas calculadas con la misma fórmula del medidor; cuentan cuando el medidor las muestre.

### Fase 1, lo hecho (1 de diciembre de 2026)

Todo esto vive primero en el entorno demo (rama `demo`) y pasa a `main` cuando Rodny lo aprueba.

- **Dependencias.** `npm audit --omit=dev` pasó de 4 críticas y 29 altas a cero. Las herramientas que solo se usan al desarrollar (`shadcn`, `vitest`, `playwright`) pasaron a dependencias de desarrollo, se retiraron `xlsx` y `nodemailer`, que ningún archivo usaba, y el resto se actualizó sin saltos de versión mayor. El aviso de Prisma se cerró como en Intelligence: fijando en `overrides` de `package.json` las dos librerías afectadas (`deepmerge-ts` y `effect`). Cuando se suba Prisma a la 7, se quita el `overrides`. La revisión automática corre ahora `npm audit --omit=dev --audit-level=high`.
- **Límite de intentos** (`server/src/security.js`). Ingreso: 20 intentos fallidos por dirección cada 15 minutos; los ingresos correctos no cuentan. Enlaces públicos de cotización: 120 peticiones cada 15 minutos. Subida pública de la orden de compra: 10 por hora. Se cuenta por la cabecera `X-Real-IP` que pone Railway, porque la dirección que ve Express es la de su proxy y cambia de una petición a otra. El contador vive en la memoria del servidor: se reinicia con cada despliegue y no se comparte entre réplicas.
- **Cabeceras de seguridad** con `helmet`, incluida una política de contenido que solo permite lo que la app usa (fuentes de Google y archivos del bucket).
- **CORS.** Solo `https://eventsuite.sunpartners.com.co`, más lo que se declare en la variable `CORS_ORIGINS`. Un origen desconocido no recibe permiso, pero ya no provoca un error del servidor.
- **Chequeo de salud.** `/api/health` (y `/health`) consulta la base y responde 503 si no contesta. En Railway se configura en los ajustes del servicio (`healthcheckPath`); está puesto en el demo y falta en producción, que todavía no tiene esta versión.
- **Errores.** Todo error que nadie atrapó queda en el registro con una referencia de ocho caracteres, y la persona recibe esa referencia en vez del detalle interno. Un archivo demasiado grande o de tipo no permitido responde 400.
- **Vigilante externo.** `.github/workflows/uptime.yml` pide `/api/health` de producción cada 10 minutos desde GitHub y abre un aviso si no responde en tres intentos. GitHub solo corre lo programado desde `main`: empieza a vigilar cuando esto se fusione.
- **Repositorio.** Salieron el inventario del cliente y 27 carpetas de herramientas. El archivo sigue en el historial de commits hasta que se reescriba, y el repositorio sigue siendo público: ambas cosas son decisión de Rodny.
- **Entorno de pruebas.** El demo, con base y bucket propios.

Pendiente de la fase 1: repositorio privado, copias programadas en Railway, restauración probada, chequeo de salud en producción y protección de `main`.

### Fase 2, lo hecho (1 de diciembre de 2026)

- **Migraciones con versión.** El 1 de diciembre se comparó la base real con `schema.prisma` y no había diferencias. De ahí salió `server/prisma/migrations/0_init`, la foto de partida. Las tres migraciones viejas, que nunca se aplicaron con historial, se retiraron.
- **Despliegue.** `npm start` aplica primero las migraciones pendientes (`server/scripts/deployMigrations.js`) y después levanta el servidor. En una base sin historial marca `0_init` como aplicada sin ejecutarla. `db push` y `nixpacks.toml` salieron del repositorio.
- **Nada de SQL al arrancar.** Se retiraron de `server/src/bootstrap.js` las tres sentencias que corrían en cada arranque; lo que hacían ya está en la base.
- **Revisión automática con base real.** Cada cambio levanta un PostgreSQL vacío, aplica las migraciones y comprueba que coinciden con `schema.prisma`.

El procedimiento para cambiar la base está en `docs/PRISMA.md`.

### Fase 3, permisos (1 de diciembre de 2026)

Rodny pidió un sistema de permisos como el de Brain: rol más casillas por módulo y por persona.

- **Un solo catálogo** (`server/src/permissions.js`): seis módulos y cuatro casillas de acciones delicadas. De ahí salen las casillas de Equipo, lo que propone cada rol y los guardianes del servidor.
- **Nadie cambió de acceso el día del cambio.** Lo que propone cada rol reproduce lo que ese rol podía hacer antes; quien no tiene casillas guardadas conserva lo de su rol.
- **Cada ruta declara su permiso** y el rol se lee de la base en cada petición, así que un cambio en Equipo vale de inmediato.
- **Matriz generada** (`docs/MATRIZ_DE_PERMISOS.md`, `npm run permisos:matriz`) y una prueba que recorre todas las rutas con seis tipos de persona.

### Fase 4, producto y código (1 de diciembre de 2026)

- **Cada pantalla se descarga cuando se abre.** Las 13 pantallas van con carga diferida; al entrar solo baja el ingreso.
- **Aviso en vez de página en blanco.** Si una pantalla falla, se muestra «Esta pantalla no se pudo mostrar» con el menú intacto.
- **Tipografía de las reglas**: Plus Jakarta Sans en lugar de DM Sans.
- **Revisión de estilo en cada cambio.** `npm run lint` pasa con cero errores y corre en la revisión automática.
- **Ningún archivo pasa de 800 líneas.** El constructor de cotizaciones se partió en campos, filas de servicio y la lógica de ítems con pruebas; el controlador de cotizaciones, en portal público, disponibilidad e inclusión.
- **Guía de uso por módulo** (`docs/GUIA_DE_USO.md`).
- **Un error que apareció al probar**: guardar una cotización nueva de un cliente sin contactos fallaba. Corregido con su prueba.

### Fase 5, pruebas y pantallas en móvil (1 de diciembre de 2026)

- **Recorridos de navegador en cada cambio** (`npm run test:e2e`): tablero, historial de tareas, PDF y el flujo completo de una cotización contra el servidor y una base PostgreSQL reales, incluido el portal del cliente y el menú en teléfono.
- **Cobertura medida** (`npm run cobertura`): 30 % en total; servidor 73 % (antes 54 %), cliente 15 %. Las pantallas se prueban con los recorridos, que esta medida no cuenta. La revisión automática frena si baja más de un punto.
- **Pruebas contra la base real** para cotizaciones (disponibilidad, sobreventa, portal) y para equipo e ingreso. Solo corren en una base de pruebas (`server/src/utils/testDatabase.js`).
- **Error corregido**: una cuenta desactivada podía iniciar sesión (cada petición posterior sí se rechazaba).
- **Móvil**: el menú lateral ocupaba casi toda la pantalla de un teléfono. Ahora es un cajón que se abre con un botón, y las cabeceras de las pantallas clave se apilan. Los botones de solo icono de la cabecera tienen nombre para lectores de pantalla.
- **Pendiente de contraste**: el gris de las etiquetas pequeñas (zinc-400, 2,6:1) y el azul de marca #5486A1 sobre blanco (3,9:1) no llegan al 4,5:1 de AA en texto pequeño. Cambiarlos es una decisión de diseño.

## Cómo se mantiene

- La puerta corre en cada cambio y frena lo que empeora.
- Una vez al mes se corre `npm run health` y se revisan los criterios que vencen.
- Un criterio nuevo se añade en `AREAS` de `scripts/health-score.mjs` con su prueba en `server/tests/healthScore.test.js`. Añadir un criterio que ya se cumple para subir la nota sin que algo haya mejorado no vale.
