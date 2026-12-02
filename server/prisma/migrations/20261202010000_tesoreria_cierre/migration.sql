-- Cierre de tesorería por evento.
ALTER TABLE "Quotation" ADD COLUMN "tesoreriaCerrada" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "tesoreriaCerradaAt" TIMESTAMP(3),
ADD COLUMN "numeroFactura" TEXT;
