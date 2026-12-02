-- CreateTable
CREATE TABLE "MovimientoBanco" (
    "id" TEXT NOT NULL,
    "cuenta" TEXT NOT NULL,
    "fecha" DATE NOT NULL,
    "descripcion" TEXT NOT NULL,
    "valor" DOUBLE PRECISION NOT NULL,
    "huella" TEXT NOT NULL,
    "conciliacionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MovimientoBanco_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conciliacion" (
    "id" TEXT NOT NULL,
    "cuenta" TEXT NOT NULL,
    "valor" DOUBLE PRECISION NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Conciliacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConciliacionDocumento" (
    "conciliacionId" TEXT NOT NULL,
    "documentoId" TEXT NOT NULL,
    "cuenta" TEXT NOT NULL,

    CONSTRAINT "ConciliacionDocumento_pkey" PRIMARY KEY ("conciliacionId","documentoId")
);

-- CreateIndex
CREATE INDEX "MovimientoBanco_cuenta_fecha_idx" ON "MovimientoBanco"("cuenta", "fecha");

-- CreateIndex
CREATE UNIQUE INDEX "MovimientoBanco_cuenta_huella_key" ON "MovimientoBanco"("cuenta", "huella");

-- CreateIndex
CREATE INDEX "Conciliacion_cuenta_idx" ON "Conciliacion"("cuenta");

-- CreateIndex
CREATE UNIQUE INDEX "ConciliacionDocumento_documentoId_cuenta_key" ON "ConciliacionDocumento"("documentoId", "cuenta");

-- AddForeignKey
ALTER TABLE "MovimientoBanco" ADD CONSTRAINT "MovimientoBanco_conciliacionId_fkey" FOREIGN KEY ("conciliacionId") REFERENCES "Conciliacion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConciliacionDocumento" ADD CONSTRAINT "ConciliacionDocumento_conciliacionId_fkey" FOREIGN KEY ("conciliacionId") REFERENCES "Conciliacion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

