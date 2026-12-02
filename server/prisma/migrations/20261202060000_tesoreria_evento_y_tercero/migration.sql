-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "activoTesoreria" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Quotation" ADD COLUMN     "tesoreriaSolicitud" TIMESTAMP(3),
ADD COLUMN     "tesoreriaVendedorId" TEXT;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_tesoreriaVendedorId_fkey" FOREIGN KEY ("tesoreriaVendedorId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

