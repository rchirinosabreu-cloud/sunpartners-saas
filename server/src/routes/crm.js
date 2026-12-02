const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const { requirePermission } = require('../permissions');
const crm = require('../crm/service');

const puede = requirePermission('crm');

// Envuelve cada ruta: los errores de validación responden con su mensaje y el resto como error interno.
const ruta = (fn) => async (req, res) => {
  try {
    res.status(req.method === 'POST' && req.path === '/oportunidades' ? 201 : 200).json(await fn(req));
  } catch (error) {
    if (error instanceof crm.CrmError) return res.status(error.status).json({ error: error.message, ...error.extra });
    console.error('CRM:', error);
    res.status(500).json({ error: 'No se pudo completar la operación del CRM.' });
  }
};

router.get('/catalogos', authMiddleware, puede, ruta(() => crm.catalogos()));
router.get('/tablero', authMiddleware, puede, ruta((req) => crm.tablero(req.query)));
router.get('/seguimientos', authMiddleware, puede, ruta((req) => crm.seguimientos(req.query)));
router.get('/oportunidades', authMiddleware, puede, ruta((req) => crm.listar(req.query)));
router.post('/oportunidades', authMiddleware, puede, ruta((req) => crm.crear(req.body || {}, req.userId)));
router.get('/oportunidades/:id', authMiddleware, puede, ruta((req) => crm.ficha(req.params.id)));
router.put('/oportunidades/:id', authMiddleware, puede, ruta((req) => crm.editar(req.params.id, req.body || {})));
router.post('/oportunidades/:id/etapa', authMiddleware, puede, ruta((req) => crm.cambiarEtapa(req.params.id, req.body || {}, req.userId)));
router.post('/oportunidades/:id/gestiones', authMiddleware, puede, ruta((req) => crm.registrarGestion(req.params.id, req.body || {}, req.userId)));
router.post('/oportunidades/:id/semaforo', authMiddleware, puede, ruta((req) => crm.fijarSemaforo(req.params.id, req.body || {})));
router.post('/oportunidades/:id/archivar', authMiddleware, puede, ruta((req) => crm.archivar(req.params.id, req.body || {})));
router.post('/oportunidades/:id/cliente', authMiddleware, puede, ruta((req) => crm.pasarACliente(req.params.id, req.body || {}, req.userId)));
router.post('/oportunidades/:id/cotizacion', authMiddleware, puede, ruta((req) => crm.enlazarCotizacion(req.params.id, req.body || {}, req.userId)));

module.exports = router;
