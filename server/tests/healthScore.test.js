// Pruebas del medidor del health score (scripts/health-score.mjs). Detalle: docs/HEALTH_SCORE.md.
const fs = require('fs');
const os = require('os');
const path = require('path');

let meter;
beforeAll(async () => {
  meter = await import('../../scripts/health-score.mjs');
});

describe('lectura de rutas', () => {
  it('distingue ruta pública, ruta con solo sesión y ruta con rol', () => {
    const routes = meter.parseRoutes(`
const canWrite = checkRole(['ADMIN']);
router.get('/public/:hash', (req, res) => controller.byHash(req, res));
router.get('/', authMiddleware, controller.getAll);
router.post('/', authMiddleware, canWrite, controller.create);
router.delete('/:id', authMiddleware, (req, res) => {
  if (req.userRole !== 'ADMIN') return res.status(403).json({});
  controller.remove(req, res);
});
module.exports = router;
`, '/api/x');
    expect(routes).toEqual([
      { route: 'GET /api/x/public/:hash', session: false, role: false },
      { route: 'GET /api/x', session: true, role: false },
      { route: 'POST /api/x', session: true, role: true },
      { route: 'DELETE /api/x/:id', session: true, role: true }
    ]);
  });

  it('router.use(authMiddleware) protege todo lo que viene después', () => {
    const routes = meter.parseRoutes(`
router.get('/antes', controller.a);
router.use(authMiddleware);
router.get('/despues', controller.b);
router.get('/equipo', todoElEquipo, controller.c);
`, '/api/y');
    expect(routes.map((item) => [item.session, item.role])).toEqual([[false, false], [true, false], [true, true]]);
  });

  it('ninguna ruta real responde sin sesión fuera de la lista pública', () => {
    expect(meter.readRoutes().publicOutsideList).toEqual([]);
  });
});

describe('línea base', () => {
  const baseline = { oversized: { 'a.js': 900 }, sessionOnlyRoutes: ['GET /api/a'] };

  it('frena un archivo grande nuevo, una ruta nueva sin rol y una ruta pública fuera de la lista', () => {
    const { failures } = meter.compareToBaseline({
      oversized: { 'a.js': 900, 'b.js': 801 },
      routes: { sessionOnly: ['GET /api/a', 'GET /api/b'], publicOutsideList: ['GET /api/c'] }
    }, baseline);
    expect(failures).toHaveLength(3);
  });

  it('avisa si un archivo ya grande crece y anota lo que mejora', () => {
    const grown = meter.compareToBaseline({ oversized: { 'a.js': 950 }, routes: { sessionOnly: ['GET /api/a'], publicOutsideList: [] } }, baseline);
    expect(grown.failures).toEqual([]);
    expect(grown.warnings).toHaveLength(1);
    const better = meter.compareToBaseline({ oversized: {}, routes: { sessionOnly: [], publicOutsideList: [] } }, baseline);
    expect(better.improvements).toHaveLength(2);
  });

  it('solo se encoge: lo nuevo no entra al actualizarla', () => {
    const next = meter.shrinkBaseline({ oversized: { 'a.js': 850, 'b.js': 2000 }, routes: { sessionOnly: ['GET /api/b'] } }, baseline);
    expect(next).toEqual({ oversized: { 'a.js': 850 }, sessionOnlyRoutes: [] });
  });

  it('la línea base guardada no deja pasar nada que haya empeorado en el repositorio', () => {
    const saved = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'health-score-baseline.json'), 'utf8'));
    expect(meter.compareToBaseline(meter.collectFacts(), saved).failures).toEqual([]);
  });
});

describe('criterios que confirma una persona', () => {
  it('no cuenta sin anotación, con fecha ilegible, con fecha futura ni vencido', () => {
    const rule = { validDays: 90 };
    expect(meter.manualCriterionState(rule, undefined, '2026-12-01').met).toBe(false);
    expect(meter.manualCriterionState(rule, { fecha: 'ayer' }, '2026-12-01').met).toBe(false);
    expect(meter.manualCriterionState(rule, { fecha: '2027-01-01' }, '2026-12-01').met).toBe(false);
    expect(meter.manualCriterionState(rule, { fecha: '2026-08-01' }, '2026-12-01').met).toBe(false);
    expect(meter.manualCriterionState(rule, { fecha: '2026-11-01' }, '2026-12-01').met).toBe(true);
    expect(meter.manualCriterionState({}, { fecha: '2020-01-01' }, '2026-12-01').met).toBe(true);
  });

  it('cada anotación guardada corresponde a un criterio que existe', () => {
    const saved = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'health-score-manual.json'), 'utf8'));
    const manualIds = meter.AREAS.flatMap((area) => area.criteria).filter((rule) => rule.kind === 'manual').map((rule) => rule.id);
    for (const id of Object.keys(saved).filter((key) => !key.startsWith('$'))) expect(manualIds).toContain(id);
  });
});

describe('nota', () => {
  it('los identificadores de los criterios no se repiten', () => {
    const ids = meter.AREAS.flatMap((area) => area.criteria.map((rule) => rule.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('un repositorio vacío no suma ningún criterio leído del código', () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'health-'));
    const areas = meter.evaluateAreas(meter.collectFacts(empty), {}, '2026-12-01');
    // Lo único que un repositorio vacío «cumple» es no tener lo que se pide que no haya.
    const met = areas.flatMap((area) => area.criteria).filter((criterion) => criterion.met).map((criterion) => criterion.id);
    expect(met.sort()).toEqual(['repositorio-sin-sobrantes', 'sin-ajustes-al-arrancar', 'sin-archivos-gigantes']);
  });

  it('la nota de un área es cumplidos sobre total, de 0 a 10, y la general es el promedio', () => {
    const areas = meter.evaluateAreas(meter.collectFacts(), {}, '2026-12-01');
    for (const area of areas) expect(area.score).toBe(Math.round((area.met / area.total) * 100) / 10);
    expect(meter.averageScore([{ score: 10 }, { score: 5 }])).toBe(7.5);
  });
});
