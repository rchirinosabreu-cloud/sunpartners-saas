-- CRM: oportunidades y su bitácora de gestiones. Tablas nuevas; no cambia ningún dato existente.
-- CreateTable
CREATE TABLE "CrmOportunidad" (
    "id" TEXT NOT NULL,
    "consecutivo" SERIAL NOT NULL,
    "origen" TEXT NOT NULL DEFAULT 'OTRO',
    "origenDetalle" TEXT,
    "ingresoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contacto" TEXT,
    "empresa" TEXT,
    "telefono" TEXT,
    "email" TEXT,
    "ciudad" TEXT,
    "tipoEvento" TEXT,
    "fechaEvento" DATE,
    "lugar" TEXT,
    "invitados" INTEGER,
    "interes" TEXT,
    "prioridad" TEXT NOT NULL DEFAULT 'MEDIA',
    "etapa" TEXT NOT NULL DEFAULT 'POR_GESTIONAR',
    "primerContactoEn" TIMESTAMP(3),
    "cotizacionEnviadaEn" TIMESTAMP(3),
    "ultimaGestionEn" TIMESTAMP(3),
    "cerradaEn" TIMESTAMP(3),
    "semaforoManual" TEXT,
    "semaforoMotivo" TEXT,
    "proximaAccion" TEXT,
    "proximoSeguimiento" DATE,
    "responsableId" TEXT,
    "valorEstimado" DOUBLE PRECISION,
    "motivoPerdida" TEXT,
    "clientId" TEXT,
    "quotationId" TEXT,
    "notas" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "CrmOportunidad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmGestion" (
    "id" TEXT NOT NULL,
    "oportunidadId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "ocurrioEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nota" TEXT,
    "resultado" TEXT,
    "proximaAccion" TEXT,
    "proximoSeguimiento" DATE,
    "etapaAnterior" TEXT,
    "etapaNueva" TEXT,
    "autorId" TEXT,
    "requestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmGestion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CrmOportunidad_consecutivo_key" ON "CrmOportunidad"("consecutivo");

-- CreateIndex
CREATE INDEX "CrmOportunidad_etapa_archivedAt_idx" ON "CrmOportunidad"("etapa", "archivedAt");

-- CreateIndex
CREATE INDEX "CrmOportunidad_responsableId_proximoSeguimiento_idx" ON "CrmOportunidad"("responsableId", "proximoSeguimiento");

-- CreateIndex
CREATE INDEX "CrmOportunidad_clientId_idx" ON "CrmOportunidad"("clientId");

-- CreateIndex
CREATE INDEX "CrmOportunidad_quotationId_idx" ON "CrmOportunidad"("quotationId");

-- CreateIndex
CREATE INDEX "CrmGestion_oportunidadId_ocurrioEn_idx" ON "CrmGestion"("oportunidadId", "ocurrioEn");

-- CreateIndex
CREATE UNIQUE INDEX "CrmGestion_autorId_requestId_key" ON "CrmGestion"("autorId", "requestId");

-- AddForeignKey
ALTER TABLE "CrmOportunidad" ADD CONSTRAINT "CrmOportunidad_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmOportunidad" ADD CONSTRAINT "CrmOportunidad_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmOportunidad" ADD CONSTRAINT "CrmOportunidad_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmGestion" ADD CONSTRAINT "CrmGestion_oportunidadId_fkey" FOREIGN KEY ("oportunidadId") REFERENCES "CrmOportunidad"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmGestion" ADD CONSTRAINT "CrmGestion_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

