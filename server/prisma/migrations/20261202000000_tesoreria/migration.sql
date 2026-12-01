-- CreateEnum
CREATE TYPE "Naturaleza" AS ENUM ('DEBITO', 'CREDITO');

-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "comisionPct" DOUBLE PRECISION,
ADD COLUMN     "esCliente" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "esComunidad" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "esProveedor" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "esVendedor" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "CuentaContable" (
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "naturaleza" "Naturaleza" NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "esPadre" BOOLEAN NOT NULL DEFAULT false,
    "banco" TEXT,
    "numero" TEXT,
    "personal" BOOLEAN NOT NULL DEFAULT false,
    "cajaMenor" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CuentaContable_pkey" PRIMARY KEY ("codigo")
);

-- CreateTable
CREATE TABLE "DocumentoContable" (
    "id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "fecha" DATE NOT NULL,
    "terceroId" TEXT,
    "quotationId" TEXT,
    "ordenRef" TEXT,
    "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "iva" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "retencion" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "detalle" TEXT,
    "tipoImputacion" TEXT,
    "anticipoRef" TEXT,
    "cuentaCaja" TEXT,
    "cuentaDestino" TEXT,
    "anulado" BOOLEAN NOT NULL DEFAULT false,
    "motivoAnulacion" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentoContable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LineaAsiento" (
    "id" TEXT NOT NULL,
    "documentoId" TEXT NOT NULL,
    "cuenta" TEXT NOT NULL,
    "terceroId" TEXT,
    "quotationId" TEXT,
    "debito" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "credito" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "descripcion" TEXT,
    "fecha" DATE NOT NULL,

    CONSTRAINT "LineaAsiento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DocumentoContable_fecha_idx" ON "DocumentoContable"("fecha");

-- CreateIndex
CREATE INDEX "DocumentoContable_terceroId_idx" ON "DocumentoContable"("terceroId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoContable_tipo_numero_key" ON "DocumentoContable"("tipo", "numero");

-- CreateIndex
CREATE INDEX "LineaAsiento_cuenta_idx" ON "LineaAsiento"("cuenta");

-- CreateIndex
CREATE INDEX "LineaAsiento_terceroId_idx" ON "LineaAsiento"("terceroId");

-- CreateIndex
CREATE INDEX "LineaAsiento_documentoId_idx" ON "LineaAsiento"("documentoId");

-- AddForeignKey
ALTER TABLE "DocumentoContable" ADD CONSTRAINT "DocumentoContable_terceroId_fkey" FOREIGN KEY ("terceroId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentoContable" ADD CONSTRAINT "DocumentoContable_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineaAsiento" ADD CONSTRAINT "LineaAsiento_documentoId_fkey" FOREIGN KEY ("documentoId") REFERENCES "DocumentoContable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineaAsiento" ADD CONSTRAINT "LineaAsiento_cuenta_fkey" FOREIGN KEY ("cuenta") REFERENCES "CuentaContable"("codigo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineaAsiento" ADD CONSTRAINT "LineaAsiento_terceroId_fkey" FOREIGN KEY ("terceroId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineaAsiento" ADD CONSTRAINT "LineaAsiento_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Plan de cuentas base (PUC colombiano). Las cuentas de banco se crean desde la plataforma.
INSERT INTO "CuentaContable" ("codigo", "nombre", "naturaleza", "esPadre", "updatedAt") VALUES
  ('1105', 'Caja / Efectivo', 'DEBITO', false, CURRENT_TIMESTAMP),
  ('1110', 'Bancos', 'DEBITO', true, CURRENT_TIMESTAMP),
  ('1305', 'Clientes', 'DEBITO', false, CURRENT_TIMESTAMP),
  ('1330', 'Anticipos y avances', 'DEBITO', false, CURRENT_TIMESTAMP),
  ('1345', 'Dividendos anticipados', 'DEBITO', false, CURRENT_TIMESTAMP),
  ('1355', 'Retenciones a favor', 'DEBITO', false, CURRENT_TIMESTAMP),
  ('1380', 'Deudores varios (reembolsables)', 'DEBITO', false, CURRENT_TIMESTAMP),
  ('1592', 'Inversiones / Activos productivos', 'DEBITO', false, CURRENT_TIMESTAMP),
  ('2335', 'Costos y gastos por pagar', 'CREDITO', false, CURRENT_TIMESTAMP),
  ('2365', 'Retención en la fuente', 'CREDITO', false, CURRENT_TIMESTAMP),
  ('2408', 'IVA generado por pagar', 'CREDITO', false, CURRENT_TIMESTAMP),
  ('2410', 'IVA descontable', 'DEBITO', false, CURRENT_TIMESTAMP),
  ('2430', 'Depósitos recibidos (garantías)', 'CREDITO', false, CURRENT_TIMESTAMP),
  ('2505', 'Obligaciones laborales', 'CREDITO', false, CURRENT_TIMESTAMP),
  ('2815', 'Depósitos de terceros en custodia', 'CREDITO', false, CURRENT_TIMESTAMP),
  ('3705', 'Resultados de ejercicios anteriores', 'CREDITO', false, CURRENT_TIMESTAMP),
  ('4135', 'Ingreso por servicios', 'CREDITO', false, CURRENT_TIMESTAMP),
  ('4210', 'Ingresos financieros', 'CREDITO', false, CURRENT_TIMESTAMP),
  ('5105', 'Gastos de administración', 'DEBITO', false, CURRENT_TIMESTAMP),
  ('5145', 'Mantenimiento y reparaciones', 'DEBITO', false, CURRENT_TIMESTAMP),
  ('5205', 'Comisiones de ventas', 'DEBITO', false, CURRENT_TIMESTAMP),
  ('5305', 'Gastos financieros', 'DEBITO', false, CURRENT_TIMESTAMP),
  ('6135', 'Costos de servicios', 'DEBITO', false, CURRENT_TIMESTAMP)
ON CONFLICT ("codigo") DO NOTHING;

-- Cuentas de caja y banco que Sun Partners ya usaba en su tesorería anterior.
INSERT INTO "CuentaContable" ("codigo", "nombre", "naturaleza", "banco", "personal", "updatedAt") VALUES
  ('111001', 'Bancolombia Evelyn (personal)', 'DEBITO', 'Bancolombia', true, CURRENT_TIMESTAMP),
  ('111002', 'Davivienda Evelyn (personal)', 'DEBITO', 'Davivienda', true, CURRENT_TIMESTAMP),
  ('111003', 'SPGL Bancolombia', 'DEBITO', 'Bancolombia', false, CURRENT_TIMESTAMP),
  ('111004', 'SPGL Davivienda', 'DEBITO', 'Davivienda', false, CURRENT_TIMESTAMP),
  ('111005', 'Nequi corporativo (caja menor)', 'DEBITO', 'Nequi', false, CURRENT_TIMESTAMP),
  ('111006', 'Nequi personal Evelyn', 'DEBITO', 'Nequi', true, CURRENT_TIMESTAMP)
ON CONFLICT ("codigo") DO NOTHING;
