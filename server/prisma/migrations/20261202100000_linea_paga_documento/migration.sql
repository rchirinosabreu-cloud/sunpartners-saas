-- Factura de compra que paga una línea de un comprobante de egreso.
ALTER TABLE "LineaAsiento" ADD COLUMN     "pagaDocumentoId" TEXT;
ALTER TABLE "LineaAsiento" ADD COLUMN     "atribucionFactura" TEXT;
