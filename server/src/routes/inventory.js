const express = require('express');
const router = express.Router();
const inventoryController = require('../controllers/inventoryController');
const { authMiddleware } = require('../middleware/auth');
const { requirePermission, requireAdmin, todoElEquipo } = require('../permissions');
const prisma = require('../db');
const { getActiveInventoryAlerts } = require('../utils/inventoryAlerts');

// v60.9: Closed inventory security gaps - require authentication for all routes
router.use(authMiddleware);

// Helper for write permissions (v74.0: Consultant can now create/edit)
// Quien arma cotizaciones necesita leer bodega y catálogo aunque no tenga esos módulos.
const readBodega = requirePermission('inventario', 'cotizaciones');
const readCommercial = requirePermission('comercial', 'cotizaciones');
const writeBodega = requirePermission('inventario');
const writeCommercial = requirePermission('comercial');
const canDelete = requirePermission('inventario-borrar');

// Inventory Alerts (v67.0: Aggregate supply alerts for Ojo al Dato)
router.get('/alerts', todoElEquipo, async (req, res) => {
  try {
    const alerts = await getActiveInventoryAlerts(prisma);
    res.json(alerts);
  } catch (error) {
    console.warn(`[InventoryAlerts] Dashboard fetch suppressed: ${error.message}`);
    res.json([]); // Return empty array to avoid Dashboard crash
  }
});

// Bodega routes
router.get('/bodega', readBodega, inventoryController.getAllBodega);
router.post('/bodega', writeBodega, inventoryController.createBodega);
router.put('/bodega/:id', writeBodega, inventoryController.updateBodega);

// Commercial routes
router.get('/commercial', readCommercial, inventoryController.getAllCommercial);
router.post('/commercial', writeCommercial, inventoryController.createCommercial);
router.put('/commercial/:id', writeCommercial, inventoryController.updateCommercial);

// Soft Delete (Unified)
router.post('/soft-delete/:id', canDelete, inventoryController.softDelete);

// Legacy/Common
router.delete('/:id', canDelete, inventoryController.softDelete);

// Default to commercial for backward compatibility where needed (like wizard)
router.get('/', readCommercial, inventoryController.getAllCommercial);

module.exports = router;
