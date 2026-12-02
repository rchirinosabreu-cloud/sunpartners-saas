const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const { requirePermission, requireAdmin } = require('../permissions');
const tesoreria = require('../tesoreria/service');
const conciliacion = require('../tesoreria/conciliacion');
const { cierreMes } = require('../tesoreria/cierreMes');
const { importarQoda } = require('../tesoreria/importarQoda');
const cajaMenor = require('../tesoreria/cajaMenor');
const informes = require('../tesoreria/informes');
const evento = require('../tesoreria/evento');
const { NOMBRES_TIPO, IMPUTACIONES } = require('../tesoreria/asientos');

const puede = requirePermission('tesoreria');
// Entrar a Tesorería deja consultar. Registrar y anular piden, además, su propia casilla.
const registra = requirePermission('tesoreria-registrar');
const anula = requirePermission('tesoreria-anular');

// Envuelve cada ruta: los errores de validación responden con su mensaje y el resto como error interno.
const ruta = (fn) => async (req, res) => {
  try {
    res.status(req.method === 'POST' ? 201 : 200).json(await fn(req));
  } catch (error) {
    if (error instanceof tesoreria.TesoreriaError) return res.status(error.status).json({ error: error.message });
    console.error('Tesorería:', error);
    res.status(500).json({ error: 'No se pudo completar la operación de tesorería.' });
  }
};

router.get('/tipos', authMiddleware, puede, ruta(async () => ({ tipos: NOMBRES_TIPO, imputaciones: IMPUTACIONES })));
router.get('/resumen', authMiddleware, puede, ruta((req) => tesoreria.resumen(req.query.mes)));
router.get('/resumen-financiero', authMiddleware, puede, ruta(() => require('../tesoreria/resumenFinanciero').resumenFinanciero()));
router.get('/cuentas', authMiddleware, puede, ruta(() => tesoreria.listarCuentas()));
router.post('/cuentas', authMiddleware, puede, registra, ruta((req) => tesoreria.crearCuentaBanco(req.body || {})));
router.get('/documentos', authMiddleware, puede, ruta((req) => tesoreria.listarDocumentos(req.query)));
router.get('/documentos/:id', authMiddleware, puede, ruta((req) => tesoreria.verDocumento(req.params.id)));
// Carga completa desde la tesorería anterior: solo un administrador, porque reemplaza todo lo traído antes.
router.post('/importar-qoda', authMiddleware, puede, requireAdmin, ruta((req) => {
  if (req.userRole !== 'ADMIN') throw new tesoreria.TesoreriaError('Solo un administrador puede traer los datos de Qoda.', 403);
  return importarQoda(req.body, req.userId);
}));
router.post('/documentos', authMiddleware, puede, registra, ruta((req) => tesoreria.crearDocumento(req.body || {}, req.userId)));
router.post('/documentos/:id/fecha', authMiddleware, puede, registra, ruta((req) => tesoreria.cambiarFechaDocumento(req.params.id, req.body?.fecha)));
router.post('/documentos/:id/anular', authMiddleware, puede, anula, ruta((req) => tesoreria.anularDocumento(req.params.id, req.body?.motivo)));
router.post('/documentos/:id/reactivar', authMiddleware, puede, anula, ruta((req) => tesoreria.reactivarDocumento(req.params.id)));
router.post('/pagos-lote', authMiddleware, puede, registra, ruta((req) => tesoreria.pagoEnLote(req.body || {}, req.userId)));
router.post('/recaudos-lote', authMiddleware, puede, registra, ruta((req) => tesoreria.pagoEnLote(req.body || {}, req.userId, true)));
router.put('/documentos/:id', authMiddleware, puede, registra, ruta((req) => tesoreria.editarDocumento(req.params.id, req.body || {})));
router.get('/terceros/:id/extracto', authMiddleware, puede, ruta((req) => tesoreria.extractoTercero(req.params.id)));
router.get('/informes/resultados', authMiddleware, puede, ruta((req) => informes.estadoResultados(req.query)));
router.get('/informes/balance', authMiddleware, puede, ruta((req) => informes.balancePrueba(req.query.anio)));
router.get('/informes/anios', authMiddleware, puede, ruta(() => informes.aniosDisponibles()));
router.get('/informes/retiros', authMiddleware, puede, ruta(() => informes.retiros()));
router.get('/informes/cxp-semana', authMiddleware, puede, ruta((req) => require('../tesoreria/cxpSemana').cxpSemana({ semana: req.query.semana, desde: req.query.desde })));
router.get('/informes/salud', authMiddleware, puede, ruta(() => informes.salud()));
router.get('/avisos', authMiddleware, puede, ruta(() => require('../tesoreria/avisos').avisosTesoreria()));
router.get('/eventos/sin-cerrar', authMiddleware, puede, ruta(() => tesoreria.ordenesSinCerrar()));
router.get('/eventos/:id', authMiddleware, puede, ruta((req) => evento.detalleEvento(req.params.id)));
router.put('/eventos/:id', authMiddleware, puede, registra, ruta((req) => evento.actualizarEvento(req.params.id, req.body || {})));
router.post('/eventos', authMiddleware, puede, registra, ruta((req) => evento.crearOrden(req.body || {})));
router.post('/eventos/:id/anular', authMiddleware, puede, anula, ruta((req) => evento.anularOrden(req.params.id, req.body || {})));
router.post('/eventos/:id/reactivar', authMiddleware, puede, anula, ruta((req) => evento.reactivarOrden(req.params.id, req.body || {})));
router.get('/eventos/:id/cierre', authMiddleware, puede, ruta((req) => tesoreria.chequeoCierre(req.params.id)));
router.post('/eventos/:id/cerrar', authMiddleware, puede, anula, ruta((req) => tesoreria.cerrarOrden(req.params.id, req.body || {})));
router.post('/eventos/:id/reabrir', authMiddleware, puede, anula, ruta((req) => tesoreria.reabrirOrden(req.params.id)));
router.get('/caja-menor', authMiddleware, puede, ruta(() => cajaMenor.analisis()));
router.post('/caja-menor/evaluar', authMiddleware, puede, ruta((req) => cajaMenor.evaluar(req.body || {})));
router.post('/caja-menor/solicitudes', authMiddleware, puede, registra, ruta((req) => cajaMenor.crearSolicitud(req.body || {}, req.userId)));
router.post('/caja-menor/solicitudes/:id/anular', authMiddleware, puede, anula, ruta((req) => cajaMenor.anularSolicitud(req.params.id)));
router.post('/caja-menor/solicitudes/:id/enlazar', authMiddleware, puede, registra, ruta((req) => cajaMenor.enlazarTraslado(req.params.id, req.body?.trasladoId)));
router.post('/caja-menor/aclaraciones', authMiddleware, puede, registra, ruta((req) => cajaMenor.aclarar(String(req.body?.clave || ''), req.body || {}, req.userId)));
router.get('/conciliacion/:cuenta', authMiddleware, puede, ruta((req) => conciliacion.estado(req.params.cuenta, req.query)));
router.post('/conciliacion/:cuenta/extracto', authMiddleware, puede, registra, ruta((req) => conciliacion.cargarExtracto(req.params.cuenta, req.body?.movimientos, req.body?.cabecera, req.body?.archivo)));
router.get('/conciliacion/:cuenta/tablero', authMiddleware, puede, ruta((req) => conciliacion.tablero(req.params.cuenta, req.query.hasta)));
router.get('/conciliacion/:cuenta/cargos', authMiddleware, puede, ruta((req) => conciliacion.cargosPendientes(req.params.cuenta)));
router.post('/conciliacion/:cuenta/cargos', authMiddleware, puede, registra, ruta((req) => conciliacion.imputarCargos(req.params.cuenta, req.body?.reglas, req.userId)));
router.get('/cuentas-en-negativo', authMiddleware, puede, ruta(() => informes.cuentasEnNegativo()));
router.get('/informes/cierre-mes', authMiddleware, puede, ruta((req) => cierreMes(req.query.mes)));
router.post('/conciliacion/:cuenta/conciliar', authMiddleware, puede, registra, ruta((req) => conciliacion.conciliar(req.params.cuenta, req.body || {}, req.userId)));
router.post('/conciliacion/:cuenta/eliminar-mes', authMiddleware, puede, anula, ruta((req) => conciliacion.eliminarMes(req.params.cuenta, req.body?.mes)));
router.get('/conciliaciones', authMiddleware, puede, ruta(() => conciliacion.hechasTodas()));
router.get('/conciliaciones/cargue', authMiddleware, puede, ruta(() => conciliacion.controlCargue()));
router.post('/conciliaciones/:id/deshacer', authMiddleware, puede, anula, ruta((req) => conciliacion.deshacer(req.params.id)));
router.get('/bancos', authMiddleware, puede, ruta(() => require('../tesoreria/bancos').bancos()));
router.get('/cxc/:terceroId', authMiddleware, puede, ruta((req) => require('../tesoreria/cxc').detalleCxC(req.params.terceroId)));
router.get('/cxc/:terceroId/cruce', authMiddleware, puede, ruta((req) => require('../tesoreria/cruce').opcionesCruce(req.params.terceroId)));
router.post('/cxc/:terceroId/cruce', authMiddleware, puede, registra, ruta((req) => require('../tesoreria/cruce').registrarCruce(req.params.terceroId, req.body || {}, req.userId)));
router.get('/cxc/:terceroId/recaudos', authMiddleware, puede, ruta((req) => require('../tesoreria/cxc').recaudosTercero(req.params.terceroId)));
router.get('/cxp/:terceroId', authMiddleware, puede, ruta((req) => require('../tesoreria/cxp').detalleCxP(req.params.terceroId)));
router.post('/cxp/pagar', authMiddleware, puede, registra, ruta((req) => require('../tesoreria/cxp').pagarCxP(req.body || {}, req.userId)));
router.get('/depositos', authMiddleware, puede, ruta(() => tesoreria.depositos()));
router.get('/eventos', authMiddleware, puede, ruta(() => tesoreria.eventos()));
router.get('/cartera/:lado', authMiddleware, puede, ruta((req) => tesoreria.cartera(req.params.lado === 'pagar' ? 'pagar' : 'cobrar', null, null, ['F', 'R'].includes(req.query.cobro) ? req.query.cobro : '')));
router.get('/cuentas/:codigo/movimientos', authMiddleware, puede, ruta((req) => tesoreria.movimientosCuenta(req.params.codigo)));
router.get('/ordenes', authMiddleware, puede, ruta(() => tesoreria.listarOrdenes()));
router.get('/terceros', authMiddleware, puede, ruta(() => tesoreria.listarTerceros()));
router.post('/terceros', authMiddleware, puede, registra, ruta((req) => tesoreria.crearTercero(req.body || {})));
router.put('/terceros/:id', authMiddleware, puede, registra, ruta((req) => tesoreria.actualizarPapeles(req.params.id, req.body || {})));

module.exports = router;
