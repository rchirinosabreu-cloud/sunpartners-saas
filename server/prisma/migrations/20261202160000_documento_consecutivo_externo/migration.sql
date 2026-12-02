-- Consecutivo propio de las facturas de compra (FC-00001…), el que Qoda muestra cuando el documento no trae número.
ALTER TABLE "DocumentoContable" ADD COLUMN "consecutivoExterno" TEXT;
