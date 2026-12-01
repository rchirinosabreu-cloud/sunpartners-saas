// Equipo e ingreso de punta a punta contra PostgreSQL real: crear a una persona, que entre, que sus permisos
// valgan de inmediato, que cambie su contraseña y que al desactivarla quede fuera. Solo corre con una base de pruebas.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
const { testDatabaseName } = require('../src/utils/testDatabase');

const database = testDatabaseName();
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'secreto-de-prueba';

describe.skipIf(!database)('equipo e ingreso contra la base real', () => {
  const stamp = Date.now().toString(36);
  const username = `laura-${stamp}`;
  let request; let app; let prisma; let adminCookie; let admin; let person; let personCookie;
  const asAdmin = (method, url) => request(app)[method](url).set('Cookie', adminCookie);
  const asPerson = (method, url) => request(app)[method](url).set('Cookie', personCookie);
  const login = (identifier, password) => request(app).post('/api/auth/login').send({ identifier, password });
  const sessionCookie = (response) => response.headers['set-cookie'].find((value) => value.startsWith('token=')).split(';')[0];

  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    request = require('supertest');
    prisma = require('../src/db');
    app = require('../src/app');
    admin = await prisma.user.create({ data: { nombre: 'Admin equipo', username: `admin-${stamp}`, email: `admin-${stamp}@eventsuite.test`, password: 'no-se-usa', role: 'ADMIN' } });
    adminCookie = `token=${require('jsonwebtoken').sign({ userId: admin.id, role: 'ADMIN' }, process.env.JWT_SECRET)}`;
  });
  afterAll(async () => { await prisma?.$disconnect(); });

  it('el administrador crea a una consultora; rol inventado, usuario vacío o contraseña corta se rechazan', async () => {
    const base = { nombre: 'Laura Consultora', username, password: 'LauraSegura123', role: 'CONSULTOR' };
    expect((await asAdmin('post', '/api/users').send({ ...base, role: 'JEFE' })).status).toBe(400);
    expect((await asAdmin('post', '/api/users').send({ ...base, username: '' })).status).toBe(400);
    expect((await asAdmin('post', '/api/users').send({ ...base, password: 'corta' })).status).toBe(400);

    const created = await asAdmin('post', '/api/users').send(base);
    expect(created.status).toBe(201);
    person = created.body;
    expect(person.password).toBeUndefined();
    const stored = await prisma.user.findUnique({ where: { id: person.id } });
    expect(stored.password).toMatch(/^\$2[aby]\$/);
    expect((await asAdmin('post', '/api/users').send(base)).status).toBe(400);
  });

  it('entra con su usuario y contraseña; con la contraseña equivocada no, y el aviso no dice cuál falló', async () => {
    const wrong = await login(username, 'OtraClave12345');
    const unknown = await login(`nadie-${stamp}`, 'LauraSegura123');
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(wrong.body).toEqual(unknown.body);

    const entered = await login(username, 'LauraSegura123');
    expect(entered.status).toBe(200);
    const cookieHeader = entered.headers['set-cookie'].find((value) => value.startsWith('token='));
    expect(cookieHeader).toMatch(/HttpOnly/i);
    expect(cookieHeader).toMatch(/SameSite=Strict/i);
    personCookie = sessionCookie(entered);

    const me = await asPerson('get', '/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ username, role: 'CONSULTOR' });
    expect(me.body.password).toBeUndefined();
    expect(me.body.permissions).toMatchObject({ cotizaciones: false, clientes: true, equipo: false });
  });

  it('no administra el equipo, y lo que el administrador le marca vale sin volver a entrar', async () => {
    expect((await asPerson('post', '/api/users').send({ nombre: 'X', username: `x-${stamp}`, password: 'ClaveSegura123', role: 'ADMIN' })).status).toBe(403);
    expect((await asPerson('put', `/api/users/${person.id}`).send({ role: 'ADMIN' })).status).toBe(403);
    expect((await asPerson('get', '/api/quotations')).status).toBe(403);

    const updated = await asAdmin('put', `/api/users/${person.id}`).send({ role: 'CONSULTOR', modulePermissions: { cotizaciones: true, clientes: false } });
    expect(updated.status).toBe(200);
    expect((await asPerson('get', '/api/quotations')).status).toBe(200);
    expect((await asPerson('post', '/api/clients').send({ razon_social: `No debe crearse ${stamp}` })).status).toBe(403);
    expect((await asPerson('get', '/api/auth/me')).body.permissions).toMatchObject({ cotizaciones: true, clientes: false });
  });

  it('el administrador no puede quitarse su propio rol', async () => {
    const refused = await asAdmin('put', `/api/users/${admin.id}`).send({ role: 'CONSULTOR' });
    expect(refused.status).toBe(400);
    expect((await prisma.user.findUnique({ where: { id: admin.id } })).role).toBe('ADMIN');
  });

  it('cambia su contraseña: pide la actual y al menos 8 caracteres', async () => {
    expect((await asPerson('post', '/api/auth/change-password').send({ currentPassword: 'LauraSegura123', newPassword: 'corta' })).status).toBe(400);
    expect((await asPerson('post', '/api/auth/change-password').send({ currentPassword: 'no-es', newPassword: 'NuevaSegura456' })).status).toBe(400);
    expect((await asPerson('post', '/api/auth/change-password').send({ currentPassword: 'LauraSegura123', newPassword: 'NuevaSegura456' })).status).toBe(200);
    expect((await login(username, 'LauraSegura123')).status).toBe(401);
    expect((await login(username, 'NuevaSegura456')).status).toBe(200);
  });

  it('al desactivarla queda fuera aunque tenga la sesión abierta, y no puede volver a entrar', async () => {
    expect((await asAdmin('put', `/api/users/${person.id}`).send({ isActive: false })).status).toBe(200);
    expect((await asPerson('get', '/api/auth/me')).status).toBe(401);
    expect((await login(username, 'NuevaSegura456')).status).toBe(401);
  });

  it('cerrar sesión borra la cookie', async () => {
    const out = await request(app).post('/api/auth/logout');
    expect(out.status).toBe(200);
    expect(out.headers['set-cookie'].find((value) => value.startsWith('token='))).toMatch(/token=;/);
  });
});
