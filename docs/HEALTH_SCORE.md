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

## Cómo se mantiene

- La puerta corre en cada cambio y frena lo que empeora.
- Una vez al mes se corre `npm run health` y se revisan los criterios que vencen.
- Un criterio nuevo se añade en `AREAS` de `scripts/health-score.mjs` con su prueba en `server/tests/healthScore.test.js`. Añadir un criterio que ya se cumple para subir la nota sin que algo haya mejorado no vale.
