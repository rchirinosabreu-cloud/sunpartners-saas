// Recorre todas las rutas registradas en Express y comprueba, persona por persona, que el servidor responde
// «no» a quien no tiene el permiso y deja pasar a quien sí. La base no se toca: apunta a una dirección
// que no existe, así que lo que pasa los guardianes termina en un error del controlador, nunca en datos.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://nadie:nadie@127.0.0.1:1/ninguna?connect_timeout=1';
process.env.JWT_SECRET = 'secreto-de-prueba';
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const prisma = require('../src/db');
const app = require('../src/app');
const { MOUNTS, routeInventory, allowsUser } = require('../src/routeInventory');
const { PERMISSION_KEYS } = require('../src/permissions');
const checkQuotationPermission = require('../src/middleware/checkQuotationPermission');

const PUBLIC = [
  'POST /api/auth/login', 'POST /api/auth/logout',
  'GET /api/quotations/public/:hash', 'POST /api/quotations/public/:hash/approve',
  'POST /api/quotations/public/:hash/formalize', 'POST /api/quotations/public/:hash/reject'
];

// Rutas donde, además del permiso, el controlador decide por registro: la foto de otra persona solo la cambia
// un administrador, aunque la ruta sea de todo el equipo para que cada quien cambie la suya.
const DECIDES_BY_RECORD = ['POST /api/users/:id/profile-picture'];

const all = (value) => Object.fromEntries(PERMISSION_KEYS.map((key) => [key, value]));
const PEOPLE = {
  administrador: { role: 'ADMIN', modulePermissions: null },
  'editor con lo de su rol': { role: 'EDITOR', modulePermissions: null },
  'consultor con lo de su rol': { role: 'CONSULTOR', modulePermissions: null },
  'consultor sin ninguna casilla': { role: 'CONSULTOR', modulePermissions: all(false) },
  'consultor con todas las casillas': { role: 'CONSULTOR', modulePermissions: all(true) },
  'editor solo con cotizaciones': { role: 'EDITOR', modulePermissions: { ...all(false), cotizaciones: true } },
  'consultor que solo consulta tesorería': { role: 'CONSULTOR', modulePermissions: { ...all(false), tesoreria: true } },
  'consultor que registra en tesorería pero no anula': { role: 'CONSULTOR', modulePermissions: { ...all(false), tesoreria: true, 'tesoreria-registrar': true } }
};

const routes = routeInventory();
const name = (route) => `${route.method} ${route.path}`;
const url = (route) => route.path.replace(/:\w+/g, 'no-existe');
const cookie = `token=${jwt.sign({ userId: 'persona-de-prueba', role: 'ADMIN' }, process.env.JWT_SECRET)}`;
const call = (route, withSession = true) => {
  const req = request(app)[route.method.toLowerCase()](url(route));
  return withSession ? req.set('Cookie', cookie) : req;
};

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('inventario de rutas', () => {
  it('coincide con lo que app.js monta', () => {
    const appSource = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
    const mounted = [...appSource.matchAll(/app\.use\('(\/api\/[\w-]+)',\s*(\w+)Routes\)/g)].map((match) => match[1]).sort();
    expect(mounted).toEqual(Object.keys(MOUNTS).sort());
  });

  it('solo responden sin sesión las rutas de la lista pública', () => {
    expect(routes.filter((route) => !route.session).map(name).sort()).toEqual([...PUBLIC].sort());
  });

  it('toda ruta con sesión declara qué permiso exige', () => {
    expect(routes.filter((route) => route.session && route.guards.length === 0).map(name)).toEqual([]);
  });
});

describe('matriz de permisos', () => {
  it('docs/MATRIZ_DE_PERMISOS.md está al día (npm run permisos:matriz)', () => {
    const { renderMatrix } = require('../src/permissionMatrix');
    expect(fs.readFileSync(path.join(__dirname, '../../docs/MATRIZ_DE_PERMISOS.md'), 'utf8')).toBe(renderMatrix());
  });
});

describe('sin sesión', () => {
  it.each(routes.filter((route) => route.session).map((route) => [name(route), route]))('%s responde 401', async (_, route) => {
    const res = await call(route, false);
    expect(res.status).toBe(401);
  });
});

describe.each(Object.entries(PEOPLE))('%s', (_, person) => {
  beforeEach(() => {
    // El rol del token se ignora a propósito: manda lo que dice la base en este momento.
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({ isActive: true, email: 'p@prueba.co', username: 'prueba', ...person });
  });

  it.each(routes.filter((route) => route.session).map((route) => [name(route), route]))('%s', async (_, route) => {
    const res = await call(route);
    if (allowsUser(route, person)) {
      if (DECIDES_BY_RECORD.includes(name(route)) && person.role !== 'ADMIN') return expect(res.status).toBe(403);
      expect([401, 403]).not.toContain(res.status);
    } else {
      expect(res.status).toBe(403);
    }
  });
});

describe('cotización ajena', () => {
  const run = async (user, consultantId) => {
    vi.spyOn(prisma.quotation, 'findUnique').mockResolvedValue({ consultantId });
    const res = { status: vi.fn(() => res), json: vi.fn(() => res) };
    const next = vi.fn();
    await checkQuotationPermission({ params: { id: 'c1' }, userId: 'yo', userRole: user.role, user }, res, next);
    return { res, next };
  };

  it('quien la creó la puede editar', async () => {
    expect((await run(PEOPLE['editor con lo de su rol'], 'yo')).next).toHaveBeenCalled();
  });

  it('otra persona recibe 403', async () => {
    const { res, next } = await run(PEOPLE['editor con lo de su rol'], 'otra-persona');
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('con la casilla de cotizaciones de cualquier persona, pasa', async () => {
    expect((await run(PEOPLE['consultor con todas las casillas'], 'otra-persona')).next).toHaveBeenCalled();
    expect((await run(PEOPLE.administrador, 'otra-persona')).next).toHaveBeenCalled();
  });
});
