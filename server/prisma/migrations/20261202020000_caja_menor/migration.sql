-- CreateTable
CREATE TABLE "SolicitudCajaMenor" (
    "id" TEXT NOT NULL,
    "numero" SERIAL NOT NULL,
    "cuenta" TEXT NOT NULL,
    "desde" DATE NOT NULL,
    "hasta" DATE NOT NULL,
    "total" DOUBLE PRECISION NOT NULL,
    "gastos" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SolicitudCajaMenor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AclaracionCajaMenor" (
    "clave" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AclaracionCajaMenor_pkey" PRIMARY KEY ("clave")
);

-- CreateIndex
CREATE UNIQUE INDEX "SolicitudCajaMenor_numero_key" ON "SolicitudCajaMenor"("numero");


-- Parámetros de la política de caja menor sobre la cuenta que hace de fondo.
UPDATE "CuentaContable"
SET "cajaMenor" = '{"politica":"Política de Caja Menor v1.9","fondoAutorizado":1000000,"fechaConstitucion":"2026-09-04","topeGastoIndividual":200000,"reposicionDias":10,"reposicionPctEjecutado":0.7}'::jsonb
WHERE "codigo" = '111005' AND "nombre" LIKE 'Nequi corporativo%' AND "cajaMenor" IS NULL;
