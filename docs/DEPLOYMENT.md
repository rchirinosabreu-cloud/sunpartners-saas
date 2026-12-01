# Despliegue

## Flujo actual

El proyecto despliega a Railway desde GitHub.

```text
Cambios locales
-> git commit
-> git push origin main
-> Railway detecta push
-> Railway build/deploy
-> produccion actualizada
```

La rama `main` es produccion.

## Produccion Railway

- Project: `Sunpartners SaaS`
- Environment: `production`
- App service: `sunpartners-saas`
- Database service: `Postgres`
- Bucket: `ordenes-sunp`
- Dominio: `https://eventsuite.sunpartners.com.co`

Ultimo deployment observado:

- Status: `SUCCESS`
- Commit: `810bf0544f88ddd6e1d8dcb5c81a33a5b308fa44`

## Build y start actuales

Railway construye con Railpack: `npm install`, `npm run build` y arranca con `npm start`. El archivo `nixpacks.toml` no se leía y se eliminó.

`npm start` aplica primero las migraciones pendientes (`npm run db:deploy`) y después levanta el servidor. Nunca usa `db push`. Detalle en `docs/PRISMA.md`.

## Publicar cambios

Para cambios normales de frontend/backend:

```bash
git status
git add .
git commit -m "descripcion del cambio"
git push origin main
```

Railway despliega automaticamente.

Para cambios en `server/prisma/schema.prisma`:

```bash
npm.cmd run db:migrate --workspace=server
npm.cmd test
git add server/prisma/schema.prisma server/prisma/migrations
git commit -m "descripcion de migracion"
git push origin main
```

En produccion, el objetivo profesional es que Railway ejecute `prisma migrate deploy`.
