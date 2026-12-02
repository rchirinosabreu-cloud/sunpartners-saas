-- Cada tercero de Qoda es una ficha propia: se guarda su identificador y, si el NIT ya está ocupado, su NIT.
ALTER TABLE "Client" ADD COLUMN     "qodaId" TEXT;
ALTER TABLE "Client" ADD COLUMN     "nitTesoreria" TEXT;
CREATE UNIQUE INDEX "Client_qodaId_key" ON "Client"("qodaId");
