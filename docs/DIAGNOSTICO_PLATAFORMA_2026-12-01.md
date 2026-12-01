# Salud de Sunpartners SaaS (EventSuite)

**1 de diciembre de 2026 · Revisión de `main` en `b56d148` · 2,8/10 · 13 de 46 criterios cumplidos**

La plataforma funciona bien para quien la usa hoy: en los últimos siete días atendió 2.425 peticiones sin un solo error del servidor y con tiempos de respuesta por debajo de un segundo. La nota baja no describe lo que el equipo de Sun Partners ve, sino lo que protege a la plataforma cuando algo sale mal: quién avisa si se cae, cómo se recupera un dato, qué frena un cambio defectuoso. De eso hay poco todavía.

Con el medidor y la revisión automática de este cambio la nota pasa a **3,4/10** (15 de 46). [Metodología y plan](HEALTH_SCORE.md) · [Medidor](../scripts/health-score.mjs)

## La nota por área

| Área | Hoy en `main` | Con este cambio | Cumplidos | Lo que más pesa |
|---|---:|---:|---:|---|
| Producto | 1,7 | 1,7 | 1/6 | Toda la aplicación viaja en un solo archivo de 1,39 MB, no hay aviso cuando una pantalla falla y falta la guía de uso. |
| Pruebas | 2,0 | 4,0 | 2/5 | Las 61 pruebas pasan, pero hasta hoy nadie las corría solas. Faltan base real, recorridos de navegador en cada cambio y cobertura. |
| Permisos | 5,0 | 5,0 | 3/6 | 18 de 53 rutas solo piden haber iniciado sesión. Falta la matriz y la prueba por ruta. |
| Seguridad | 3,0 | 3,0 | 3/10 | Repositorio público con datos del cliente, 33 paquetes con avisos altos o críticos, sin límite de intentos. |
| Organización del código | 0,0 | 1,7 | 1/6 | Sin revisión de estilo (39 errores), 2 archivos de más de 800 líneas, 28 carpetas de herramientas, base sin migraciones en el despliegue. |
| Operación | 1,4 | 1,4 | 1/7 | Sin chequeo de salud, sin vigilante, sin entorno de pruebas, un solo servidor. |
| Datos y respaldo | 6,7 | 6,7 | 4/6 | Hay copia continua, pero ninguna copia programada y ninguna restauración probada. |

## Lo que conviene resolver primero

### 1. El repositorio es público y contiene datos del cliente

`rchirinosabreu-cloud/sunpartners-saas` es visible para cualquiera en GitHub. Incluye todo el código de la plataforma y el archivo `INVENTARIO SUN PARTNERS 2026 - INVENTARIO.csv`, con unas 175 filas del inventario de bodega de Sun Partners y su valor unitario. No encontré contraseñas ni llaves en los archivos actuales (solo el ejemplo `server/.env.example`); el historial de commits no lo revisé completo.

Volverlo privado es un ajuste de GitHub que no afecta el despliegue de Railway. El archivo hay que sacarlo también del historial, porque borrarlo en un commit nuevo lo deja visible en los anteriores.

### 2. No hay copias programadas ni una restauración probada

La base de datos tiene activa la copia continua de Railway (57.509 segmentos archivados desde el 22 de octubre, el último hoy), que permite volver a un momento dado. Eso es bueno. Pero no hay ninguna copia programada del volumen, la copia manual más reciente es del 30 de agosto y no hay constancia de que alguna vez se haya restaurado una. Una copia que nunca se ha restaurado es una suposición.

La base pesa 13 MB (440 cotizaciones, 1.150 ítems), así que un ensayo de restauración en un entorno aparte toma minutos.

### 3. Lo que dice la documentación sobre el despliegue no coincide con lo que corre

`nixpacks.toml` y `docs/RISKS.md` dicen que cada arranque ejecuta `prisma db push --accept-data-loss`. Pero el servicio en Railway construye con Railpack, y el registro de construcción del último despliegue muestra `npm install` y `npm run build` a secas, no el comando de instalación de `nixpacks.toml`. Lo más probable es que ese archivo ya no se lea y que producción arranque con `npm start`, sin tocar la base.

Si es así, hay una buena noticia (no se está corriendo un comando que acepta perder datos) y una mala (ningún cambio de estructura de la base se aplica solo: el próximo cambio en `schema.prisma` rompería producción hasta aplicarlo a mano). No pude verlo en el registro de arranque porque el despliegue es del 22 de octubre y esas líneas ya no se conservan. **Hay que confirmarlo antes de tocar el modelo de datos.** Se confirma en el primer despliegue que se haga, leyendo las primeras líneas del arranque.

Además, `server/src/bootstrap.js` ejecuta tres sentencias SQL de ajuste en cada arranque.

### 4. Dependencias con avisos de seguridad

`npm audit --omit=dev` informa 4 paquetes con avisos críticos, 29 altos, 12 moderados y 3 bajos. Casi todos tienen arreglo con una actualización menor. Dos causas inflan la cifra y son fáciles de quitar: `shadcn` (una herramienta de línea de comandos) y `vitest` (el corredor de pruebas) están declarados como dependencias de producción. `xlsx` no tiene arreglo en npm, pero ningún archivo del código lo usa: se puede retirar. Prisma pide pasar a la versión 7 o fijar la librería afectada, como se hizo en Intelligence.

### 5. Nada avisa si la plataforma se cae y nada frena una versión que no arranca

El servicio no tiene chequeo de salud configurado en Railway, `/health` responde «ok» sin consultar la base, no hay vigilante externo y hay un solo servidor. Tampoco hay entorno de pruebas: el único entorno es `production`, y cada push a `main` sale directo a los usuarios.

## Seguridad y permisos, en detalle

- **Lo que está bien.** Contraseñas con bcrypt y mínimo de 8 caracteres. Sesión en cookie HttpOnly, `secure` en producción y `SameSite=strict`, que además neutraliza la mayor parte del riesgo de CORS. Desactivar un usuario lo saca en la siguiente petición. El enlace público de una cotización es un código aleatorio de 256 bits. Las órdenes de compra y fotos viven en un bucket privado y se entregan con enlaces firmados.
- **Sin límite de intentos.** El ingreso y las cuatro rutas públicas de cotización (ver, aprobar, rechazar y subir orden de compra) aceptan peticiones sin tope. En el registro de producción hay una ráfaga de 14 intentos fallidos seguidos con el mismo usuario; parece una persona equivocándose, pero nada la habría frenado si no lo fuera.
- **CORS.** La lista acepta cualquier dirección `*.railway.app` y `*.brainstudioagencia.com` con credenciales. Con la cookie estricta el riesgo real es bajo; aun así debería quedar solo `eventsuite.sunpartners.com.co`.
- **Sin cabeceras de seguridad** (no hay `helmet`) y sin manejador general de errores.
- **Rutas que solo piden sesión (18 de 53).** Varias se cierran bien dentro del controlador (configuración solo para administradores, borrar un anuncio solo su autor, cambiar una foto solo la propia). Otras no: `PUT /api/tasks/:id` deja que cualquier persona con sesión modifique o reasigne cualquier tarea, y `GET /api/users` entrega nombres y correos de todo el equipo a cualquier rol. `PUT /api/quotations/:id/planning` y `POST /api/quotations/:id/secure-link` piden rol pero no comprueban que la cotización sea de quien la toca.
- **El rol viaja dentro de la sesión durante un día.** Si a alguien se le baja el rol, lo conserva hasta 24 horas o hasta que vuelva a entrar.
- **Subida pública de la orden de compra.** Límite de 5 MB y filtro por extensión; no se revisa el contenido del archivo y el nombre original entra en la ruta del archivo guardado.
- **El registro de producción guarda el usuario de cada intento fallido de ingreso.**

## Operación y base de datos

- **Tráfico de los últimos siete días.** 2.425 peticiones, 0 errores del servidor, 69 respuestas 4xx. La mediana de respuesta estuvo entre 3 y 94 ms y el percentil 95 por debajo de 910 ms. Para el uso actual un solo servidor sobra en capacidad; lo que falta es que avise y que se recupere.
- **Registro de producción.** Se repite `Error: Parse Error` de peticiones mal formadas, casi seguro de rastreadores automáticos. No afecta a los usuarios, pero ensucia el registro y hoy nadie lo mira.
- **Base de datos.** PostgreSQL 18, 13 MB, 16 conexiones de 500. Hay conexiones abiertas hace 12,8 días (el servidor no las recicla) y la tabla `EventLog` se lee siempre completa porque no tiene índice por cotización (3.281 lecturas completas sobre 2.686 filas). Con este tamaño no se nota; conviene arreglarlo en la primera migración.
- **Despliegues.** Los últimos 15 (desde junio) salieron todos de `main`. La rama no está protegida que yo pueda comprobar: la configuración de GitHub no fue accesible desde esta revisión.

## Código, pruebas y producto

- **Pruebas.** 35 del cliente y 26 del servidor, todas pasan. Hay tres recorridos de navegador que solo se corren a mano. La cobertura no se mide. Las pruebas del servidor no tocan una base de datos.
- **Compilación.** Pasa. El resultado es un único archivo de 1,39 MB (431 kB comprimido): quien abre el enlace público de una cotización descarga la aplicación entera.
- **Revisión de estilo.** `eslint` informa 39 errores y 7 avisos, la mayoría variables sin usar; hay una clave duplicada en un objeto, que suele ser un error real.
- **Tamaño.** 88 archivos y unas 13.000 líneas. Solo dos pasan de 800: `NewQuotation.jsx` (1.112) y `quotationController.js` (1.004). Es una base pequeña y manejable.
- **Repositorio.** 28 carpetas ocultas de herramientas de IA (`.adal`, `.kiro`, `.windsurf`…), capturas de verificación y un PDF de salida conviven con el código.
- **Reglas frente a realidad.** `AGENTS.md` pide Plus Jakarta Sans y la hoja de estilos usa DM Sans. `server/.env.example` declara el puerto 3000 y el cliente espera el 3001. El modo de desarrollo entra con un usuario simulado de rol administrador, lo que puede ocultar fallos de permisos.

## Orden de trabajo

| Fase | Entrega | Nota al cerrarla |
|---|---|---:|
| 0 · Este cambio | Medidor, pruebas del medidor y revisión automática | 3,4 |
| 1 · Lo urgente | Repositorio privado y sin el inventario, dependencias al día, límite de intentos, cabeceras, CORS, copias programadas, restauración probada, chequeo de salud, vigilante, registro de errores, rama protegida | 5,7 |
| 2 · Base de datos | Confirmar el arranque real, migraciones con versión, nada de SQL al arrancar, entorno de pruebas | 6,4 |
| 3 · Permisos y pruebas | Rol por ruta, matriz, prueba por ruta, base real y navegador en cada cambio, cobertura | 8,0 |
| 4 · Código y producto | Estilo limpio, partir dos archivos, limpiar el repositorio, carga por pantallas, aviso de error, tipografía, guía de uso, móvil y accesibilidad | 9,9 |

La fase 1 no cambia nada de lo que ve el equipo de Sun Partners y es la que más riesgo quita.

## Comprobaciones y límites de esta revisión

- Ejecuté en una copia limpia `npm ci`, `npm test` (61 de 61), `npm run build`, `eslint` y `npm audit --omit=dev`. El medidor leyó 88 archivos y 53 rutas.
- De Railway leí la configuración de los dos servicios, los últimos 15 despliegues, los registros disponibles del despliegue vigente, las copias, la auditoría de la base y el tráfico de siete días. No cambié nada en Railway.
- No abrí la plataforma en un navegador ni entré con un usuario: responsividad, accesibilidad y rendimiento percibido quedan sin medir.
- No revisé el historial completo de commits en busca de secretos, ni la configuración de protección de ramas de GitHub.
- La lectura de rutas es estática: cuenta lo que el archivo de rutas declara. Una ruta puede comprobar permisos dentro del controlador y seguir contando como «solo sesión» hasta que lo declare.
