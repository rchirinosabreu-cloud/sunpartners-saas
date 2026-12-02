-- AlterTable
ALTER TABLE "DocumentoContable" ADD COLUMN     "numeroExterno" TEXT,
ADD COLUMN     "origen" TEXT,
ADD COLUMN     "origenId" TEXT;

-- AlterTable
ALTER TABLE "MovimientoBanco" ADD COLUMN     "orden" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "saldo" DOUBLE PRECISION;

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoContable_origen_origenId_key" ON "DocumentoContable"("origen", "origenId");

