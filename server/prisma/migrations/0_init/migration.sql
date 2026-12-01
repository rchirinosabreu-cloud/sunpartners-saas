-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'EDITOR', 'CONSULTOR');

-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('NIT', 'CC', 'OTHER');

-- CreateEnum
CREATE TYPE "Department" AS ENUM ('ADMINISTRACION', 'OPERATIVO', 'DIRECCION_COMERCIAL', 'LOGISTICA_TRANSPORTE', 'COMERCIAL', 'DIRECCION', 'COORDINACION', 'ALMACEN', 'LOGISTICA');

-- CreateEnum
CREATE TYPE "Bodega" AS ENUM ('PRINCIPAL', 'AUXILIAR', 'CAPRIELLA', 'SHERYLANDIA');

-- CreateEnum
CREATE TYPE "Seccion" AS ENUM ('CUARTO_1', 'CUARTO_2', 'CUARTO_3', 'CUARTO_4', 'SALA', 'OFICINA', 'APTO', 'COCINA', 'PATIO', 'HERRAMIENTAS', 'GENERAL');

-- CreateEnum
CREATE TYPE "QuotationStatus" AS ENUM ('BORRADOR', 'ENVIADA', 'APROBADA', 'REVISION_SOLICITADA', 'CANCELADA', 'EJECUCION', 'RECHAZADA', 'ACCEPTED_PENDING_OC', 'CONFIRMED');

-- CreateEnum
CREATE TYPE "ItemStatus" AS ENUM ('ACTIVO', 'MANTENIMIENTO', 'DANADO');

-- CreateEnum
CREATE TYPE "RejectionType" AS ENUM ('CANTIDADES', 'PRODUCTOS', 'FECHAS', 'LOGISTICA', 'OTROS', 'OTRO', 'PRECIO', 'CAMBIO_PLAN');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('PENDIENTE', 'EN_PROCESO', 'REALIZADO');

-- CreateEnum
CREATE TYPE "AnnouncementType" AS ENUM ('URGENTE', 'LOGRO', 'INFO');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL DEFAULT 'admin_legacy',
    "email" TEXT,
    "password" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "position" TEXT,
    "role" "Role" NOT NULL DEFAULT 'EDITOR',
    "department" "Department",
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "fotoPerfilUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedJustification" TEXT,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Announcement" (
    "id" TEXT NOT NULL,
    "contenido" TEXT NOT NULL,
    "tipo" "AnnouncementType" NOT NULL DEFAULT 'INFO',
    "authorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    "deletedJustification" TEXT,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Client" (
    "id" TEXT NOT NULL,
    "razon_social" TEXT NOT NULL DEFAULT 'Sin Empresa',
    "nit_id" TEXT,
    "documentType" "DocumentType" NOT NULL DEFAULT 'NIT',
    "isTaxExempt" BOOLEAN NOT NULL DEFAULT false,
    "responsable" TEXT,
    "direccion_fiscal" TEXT,
    "email" TEXT,
    "telefono" TEXT,
    "ciudad" TEXT,
    "referidoPor" TEXT,
    "observaciones" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedJustification" TEXT,

    CONSTRAINT "Client_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientContact" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "role" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedJustification" TEXT,

    CONSTRAINT "ClientContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Inventory_Bodega" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "claseA" INTEGER NOT NULL DEFAULT 0,
    "claseB" INTEGER NOT NULL DEFAULT 0,
    "claseC" INTEGER NOT NULL DEFAULT 0,
    "bodega" "Bodega" NOT NULL,
    "seccion" "Seccion" NOT NULL,
    "vlrUnitario" DOUBLE PRECISION NOT NULL,
    "estado" "ItemStatus" NOT NULL DEFAULT 'ACTIVO',
    "observaciones" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedJustification" TEXT,

    CONSTRAINT "Inventory_Bodega_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Inventory_Commercial" (
    "id" TEXT NOT NULL,
    "nombre_comercial" TEXT NOT NULL,
    "claseA" INTEGER NOT NULL DEFAULT 0,
    "claseB" INTEGER NOT NULL DEFAULT 0,
    "claseC" INTEGER NOT NULL DEFAULT 0,
    "valor_alquiler" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "isExternal" BOOLEAN NOT NULL DEFAULT false,
    "isComposition" BOOLEAN NOT NULL DEFAULT false,
    "vendorCost" DOUBLE PRECISION,
    "vendorName" TEXT,
    "estado" "ItemStatus" NOT NULL DEFAULT 'ACTIVO',
    "bodegaId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedJustification" TEXT,

    CONSTRAINT "Inventory_Commercial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quotation" (
    "id" TEXT NOT NULL,
    "nombre_evento" TEXT NOT NULL,
    "tipo_evento" TEXT,
    "montaje_inicio" TIMESTAMP(3) NOT NULL,
    "montaje_fin" TIMESTAMP(3) NOT NULL,
    "evento_inicio" TIMESTAMP(3) NOT NULL,
    "evento_fin" TIMESTAMP(3) NOT NULL,
    "desmontaje_inicio" TIMESTAMP(3) NOT NULL,
    "desmontaje_fin" TIMESTAMP(3) NOT NULL,
    "ubicacion" TEXT NOT NULL,
    "estado" "QuotationStatus" NOT NULL DEFAULT 'BORRADOR',
    "pago_metodo" TEXT,
    "evento_servicio" TEXT,
    "evento_duracion" TEXT,
    "vlrNeto" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "vlrTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "bitacora" TEXT,
    "secureHash" TEXT,
    "purchaseOrderUrl" TEXT,
    "purchaseOrderKey" TEXT,
    "rejectionType" "RejectionType",
    "rejectionReason" TEXT,
    "clientId" TEXT NOT NULL,
    "clientContactId" TEXT,
    "contactName" TEXT,
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "consultantId" TEXT,
    "consecutivo" INTEGER,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedJustification" TEXT,

    CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationItem" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "inventoryId" TEXT,
    "customName" TEXT,
    "description" TEXT,
    "cantidad" INTEGER NOT NULL,
    "precio_pactado" DOUBLE PRECISION NOT NULL,
    "isExternal" BOOLEAN NOT NULL DEFAULT false,
    "isComposition" BOOLEAN NOT NULL DEFAULT false,
    "vendorCost" DOUBLE PRECISION,
    "vendorName" TEXT,
    "clase_asignada" TEXT NOT NULL DEFAULT 'A',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedJustification" TEXT,
    "dias" INTEGER NOT NULL DEFAULT 1,
    "precio_dia_adicional" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "QuotationItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Composition" (
    "id" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "catalogItemId" TEXT,
    "quotationItemId" TEXT,
    "warehouseItemId" TEXT,
    "componentCatalogItemId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Composition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationService" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "cantidad" INTEGER NOT NULL DEFAULT 1,
    "precio_pactado" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedJustification" TEXT,
    "dias" INTEGER NOT NULL DEFAULT 1,
    "precio_dia_adicional" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "QuotationService_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlanningStep" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "cronograma" TEXT,
    "personal" JSONB,
    "viaticos" JSONB,
    "transporte" JSONB,
    "materiales" JSONB,
    "presupuesto" JSONB,
    "observaciones" TEXT,
    "footer" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlanningStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventLog" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "userId" TEXT,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "status" "TaskStatus" NOT NULL DEFAULT 'PENDIENTE',
    "isPriority" BOOLEAN NOT NULL DEFAULT false,
    "isImprorrogable" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,
    "fechaLimite" TIMESTAMP(3) NOT NULL,
    "comentarios" TEXT,
    "clientId" TEXT,
    "userId" TEXT NOT NULL,
    "collaboratorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedJustification" TEXT,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GlobalSetting" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GlobalSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryAlert" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "needed" INTEGER NOT NULL,
    "available" INTEGER NOT NULL,
    "deficit" INTEGER NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "motivo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryAlert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Client_nit_id_key" ON "Client"("nit_id");

-- CreateIndex
CREATE UNIQUE INDEX "Client_email_key" ON "Client"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Inventory_Commercial_bodegaId_key" ON "Inventory_Commercial"("bodegaId");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_secureHash_key" ON "Quotation"("secureHash");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_consecutivo_key" ON "Quotation"("consecutivo");

-- CreateIndex
CREATE UNIQUE INDEX "PlanningStep_quotationId_key" ON "PlanningStep"("quotationId");

-- CreateIndex
CREATE UNIQUE INDEX "GlobalSetting_key_key" ON "GlobalSetting"("key");

-- AddForeignKey
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientContact" ADD CONSTRAINT "ClientContact_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inventory_Commercial" ADD CONSTRAINT "Inventory_Commercial_bodegaId_fkey" FOREIGN KEY ("bodegaId") REFERENCES "Inventory_Bodega"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_clientContactId_fkey" FOREIGN KEY ("clientContactId") REFERENCES "ClientContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_consultantId_fkey" FOREIGN KEY ("consultantId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationItem" ADD CONSTRAINT "QuotationItem_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "Inventory_Commercial"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationItem" ADD CONSTRAINT "QuotationItem_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Composition" ADD CONSTRAINT "Composition_catalogItemId_fkey" FOREIGN KEY ("catalogItemId") REFERENCES "Inventory_Commercial"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Composition" ADD CONSTRAINT "Composition_quotationItemId_fkey" FOREIGN KEY ("quotationItemId") REFERENCES "QuotationItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Composition" ADD CONSTRAINT "Composition_warehouseItemId_fkey" FOREIGN KEY ("warehouseItemId") REFERENCES "Inventory_Bodega"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Composition" ADD CONSTRAINT "Composition_componentCatalogItemId_fkey" FOREIGN KEY ("componentCatalogItemId") REFERENCES "Inventory_Commercial"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationService" ADD CONSTRAINT "QuotationService_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanningStep" ADD CONSTRAINT "PlanningStep_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventLog" ADD CONSTRAINT "EventLog_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventLog" ADD CONSTRAINT "EventLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_collaboratorId_fkey" FOREIGN KEY ("collaboratorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryAlert" ADD CONSTRAINT "InventoryAlert_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

