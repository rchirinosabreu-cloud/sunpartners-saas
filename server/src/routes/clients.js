const express = require('express');
const router = express.Router();
const clientController = require('../controllers/clientController');
const { authMiddleware } = require('../middleware/auth');
const { requirePermission, requireAdmin, todoElEquipo } = require('../permissions');

// Quien arma cotizaciones necesita leer los clientes aunque no tenga el módulo Clientes.
const canRead = requirePermission('clientes', 'cotizaciones');
const canWrite = requirePermission('clientes');
const canDelete = requirePermission('clientes-borrar');

router.get('/', authMiddleware, canRead, (req, res) => clientController.getAll(req, res));
router.get('/check-duplicates', authMiddleware, canRead, (req, res) => clientController.checkDuplicates(req, res));
router.post('/', authMiddleware, canWrite, (req, res) => clientController.create(req, res));
router.put('/:id', authMiddleware, canWrite, (req, res) => clientController.update(req, res));
router.post('/cleanup', authMiddleware, requireAdmin, (req, res) => clientController.cleanupZombies(req, res));
router.delete('/:id', authMiddleware, canDelete, (req, res) => clientController.remove(req, res));

module.exports = router;
