# Prisma

## Ubicacion

Schema:

```text
server/prisma/schema.prisma
```

Migraciones:

```text
server/prisma/migrations/
```

Cliente Prisma:

```text
@prisma/client
```

## Base de datos

El datasource usa PostgreSQL:

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

## Scripts

```bash
npm run db:migrate --workspace=server   # desarrollo: crea una migración a partir de un cambio en schema.prisma
npm run db:deploy                       # despliegue: aplica las migraciones pendientes (server/scripts/deployMigrations.js)
npm run db:check                        # falla si schema.prisma y las migraciones no coinciden
npm run db:status --workspace=server
```

`db push` ya no existe en el proyecto. Ningún comando del repositorio acepta pérdida de datos.

## Cómo se cambia la base

1. Cambiar `server/prisma/schema.prisma`.
2. Crear la migración con `npm run db:migrate --workspace=server -- --name lo_que_cambia` contra una base local.
3. Leer el SQL generado en `server/prisma/migrations/`. Si borra o renombra una columna, se parte en dos pasos (primero agregar, después quitar) para no perder datos.
4. Subir el cambio a la rama `demo`. Al desplegar, el demo aplica la migración sobre su copia de los datos reales.
5. Solo cuando se vio funcionando en el demo, pasa a `main` y producción la aplica igual.

## Cómo se aplica al desplegar

`npm start` corre primero `npm run db:deploy` y después levanta el servidor. Ese paso:

- en una base con historial (`_prisma_migrations`), aplica solo lo pendiente con `prisma migrate deploy`;
- en una base que ya tiene tablas pero no historial (las que nacieron con `db push`, como producción y el demo hasta el 1 de diciembre de 2026), primero marca `0_init` como aplicada sin ejecutarla y luego aplica lo pendiente;
- en una base vacía, crea todo desde `0_init`.

Si una migración falla, el servidor nuevo no arranca y Railway deja atendiendo a la versión anterior (chequeo de salud en `/api/health`).

`0_init` es la foto de la base el 1 de diciembre de 2026. Ese día se comparó la base real con `schema.prisma` y no había ninguna diferencia. No se edita.

La revisión automática (`.github/workflows/ci.yml`) levanta un PostgreSQL vacío, aplica todas las migraciones y comprueba con `db:check` que el resultado es igual a `schema.prisma`.

El servidor ya no cambia la estructura de la base al arrancar: las sentencias SQL que había en `server/src/bootstrap.js` se retiraron porque sus valores ya están en la base y en `0_init`.

## Doble inventario

El schema incluye:

- `Inventory_Bodega`
- `Inventory_Commercial`

La sincronizacion entre ambas capas no vive en la base de datos; vive en extensiones Prisma dentro de `server/src/db.js`.
