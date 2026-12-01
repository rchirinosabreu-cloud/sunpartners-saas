-- Permisos por módulo y por persona. Columna nueva y opcional: no cambia ningún dato existente.
ALTER TABLE "User" ADD COLUMN "modulePermissions" JSONB;
