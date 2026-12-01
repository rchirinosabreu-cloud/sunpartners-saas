// La aplicación real con la seguridad de la fase 1 puesta: chequeo de salud, cabeceras, CORS y límites.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ||= 'postgresql://prueba:prueba@localhost:5432/prueba';
const request = require('supertest');
const prisma = require('../src/db');
const app = require('../src/app');

describe('chequeo de salud', () => {
  afterEach(() => vi.restoreAllMocks());

  it('responde ok cuando la base de datos contesta', async () => {
    vi.spyOn(prisma, '$queryRaw').mockResolvedValue([{ '?column?': 1 }]);
    for (const path of ['/api/health', '/health']) {
      const res = await request(app).get(path);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'ok' });
    }
  });

  it('responde 503 cuando la base de datos no contesta', async () => {
    vi.spyOn(prisma, '$queryRaw').mockRejectedValue(new Error('sin conexión'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'error' });
  });
});

describe('la aplicación', () => {
  it('envía las cabeceras de seguridad en todas las respuestas', async () => {
    const res = await request(app).get('/api/no-existe');
    expect(res.status).toBe(404);
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('no da permiso de origen cruzado a otra app de Railway', async () => {
    const res = await request(app).get('/api/no-existe').set('Origin', 'https://otra-app.up.railway.app');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sin sesión, una ruta protegida responde 401', async () => {
    expect((await request(app).get('/api/clients')).status).toBe(401);
  });

  it('una petición con el cuerpo mal formado responde 400 y no 500', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{mal');
    expect(res.status).toBe(400);
  });
});
