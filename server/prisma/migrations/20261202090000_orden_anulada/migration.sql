-- Orden anulada desde tesorería.
ALTER TABLE "Quotation" ADD COLUMN     "tesoreriaAnulada" BOOLEAN NOT NULL DEFAULT false;
