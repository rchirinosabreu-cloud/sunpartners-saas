-- Solicitud de reembolso con los datos que guarda Qoda: arqueo, responsable, estado y traslado enlazado.
ALTER TABLE "SolicitudCajaMenor"
  ADD COLUMN "fecha" DATE,
  ADD COLUMN "saldoLibros" DOUBLE PRECISION,
  ADD COLUMN "saldoDeclarado" DOUBLE PRECISION,
  ADD COLUMN "responsable" TEXT,
  ADD COLUMN "observacion" TEXT,
  ADD COLUMN "estado" TEXT NOT NULL DEFAULT 'preparada',
  ADD COLUMN "trasladoId" TEXT;
UPDATE "SolicitudCajaMenor" SET "fecha" = ("createdAt" - interval '5 hours')::date;

-- Un hallazgo puede tener varias aclaraciones, cada una con quién y cuándo.
ALTER TABLE "AclaracionCajaMenor" DROP CONSTRAINT "AclaracionCajaMenor_pkey";
ALTER TABLE "AclaracionCajaMenor" ADD COLUMN "id" TEXT, ADD COLUMN "responsable" TEXT, ADD COLUMN "fecha" DATE;
UPDATE "AclaracionCajaMenor" SET "id" = gen_random_uuid()::text, "fecha" = ("createdAt" - interval '5 hours')::date;
ALTER TABLE "AclaracionCajaMenor" ALTER COLUMN "id" SET NOT NULL;
ALTER TABLE "AclaracionCajaMenor" ADD CONSTRAINT "AclaracionCajaMenor_pkey" PRIMARY KEY ("id");
CREATE INDEX "AclaracionCajaMenor_clave_idx" ON "AclaracionCajaMenor"("clave");
