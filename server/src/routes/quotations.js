const express = require('express');
const router = express.Router();
const quotationController = require('../controllers/quotationController');
const publicController = require('../controllers/quotationPublicController');
const { authMiddleware } = require('../middleware/auth');
const { requirePermission, requireAdmin, todoElEquipo } = require('../permissions');
const checkQuotationPermission = require('../middleware/checkQuotationPermission');
const upload = require('../middleware/upload');
const { createPublicLimiter, createUploadLimiter } = require('../security');

// Public routes (no auth required). Sin sesión, lo único que las protege es el código del enlace:
// el límite por dirección frena probar códigos y subir archivos en cadena.
router.use('/public', createPublicLimiter());
router.get('/public/:hash', (req, res) => publicController.getByHash(req, res));
router.post('/public/:hash/approve', (req, res) => publicController.approveByHash(req, res));
router.post('/public/:hash/formalize', createUploadLimiter(), upload.single('purchaseOrder'), (req, res) => publicController.formalizeByHash(req, res));
router.post('/public/:hash/reject', (req, res) => publicController.rejectByHash(req, res));

// Protected routes
const canAccess = requirePermission('cotizaciones');
// Archivar es de quien puede tocar las cotizaciones de cualquiera.
const canManageAll = requirePermission('cotizaciones-todas');

router.get('/', authMiddleware, canAccess, (req, res) => quotationController.getAll(req, res));
router.get('/:id', authMiddleware, canAccess, (req, res) => quotationController.getById(req, res));
router.post('/', authMiddleware, canAccess, (req, res) => quotationController.create(req, res));
router.put('/:id', authMiddleware, canAccess, checkQuotationPermission, (req, res) => quotationController.update(req, res));
router.patch('/:id/archive', authMiddleware, canAccess, canManageAll, (req, res) => quotationController.archive(req, res));
router.patch('/:id/unarchive', authMiddleware, canAccess, canManageAll, (req, res) => quotationController.unarchive(req, res));
router.post('/:id/secure-link', authMiddleware, canAccess, (req, res) => quotationController.generateSecureLink(req, res));
router.get('/:id/purchase-order-link', authMiddleware, canAccess, (req, res) => quotationController.getPurchaseOrderSignedUrl(req, res));
router.put('/:id/status', authMiddleware, canAccess, checkQuotationPermission, (req, res) => quotationController.updateStatus(req, res));
router.put('/:id/heal-from-logistics', authMiddleware, canAccess, checkQuotationPermission, (req, res) => quotationController.healFromLogistics(req, res));
router.put('/:id/planning', authMiddleware, canAccess, (req, res) => quotationController.upsertPlanning(req, res));
router.get('/:id/availability', authMiddleware, canAccess, (req, res) => quotationController.checkAvailabilityEndpoint(req, res));


module.exports = router;
