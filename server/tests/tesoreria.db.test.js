// Tesorería de punta a punta contra PostgreSQL real: un documento guarda sus asientos, mueve los saldos,
// y al anularlo los saldos vuelven. Solo corre con una base de pruebas.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
const { testDatabaseName } = require('../src/utils/testDatabase');

const database = testDatabaseName();
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'secreto-de-prueba';

describe.skipIf(!database)('tesorería contra la base real', () => {
  const stamp = Date.now().toString(36);
  let request; let app; let prisma; let adminCookie; let consultorCookie; let cliente; let banco; let antes;
  const firmar = (user) => `token=${require('jsonwebtoken').sign({ userId: user.id, role: user.role }, process.env.JWT_SECRET)}`;
  const como = (cookie, method, url) => request(app)[method](url).set('Cookie', cookie);
  const saldos = async () => {
    const { body } = await como(adminCookie, 'get', '/api/tesoreria/cuentas');
    return Object.fromEntries(body.map((c) => [c.codigo, c.saldo]));
  };

  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    request = require('supertest');
    prisma = require('../src/db');
    app = require('../src/app');
    const admin = await prisma.user.create({ data: { nombre: 'Admin tesorería', username: `tes-admin-${stamp}`, password: 'no-se-usa', role: 'ADMIN' } });
    const consultor = await prisma.user.create({ data: { nombre: 'Consultor', username: `tes-cons-${stamp}`, password: 'no-se-usa', role: 'CONSULTOR' } });
    adminCookie = firmar(admin);
    consultorCookie = firmar(consultor);
    cliente = await prisma.client.create({ data: { razon_social: `Cliente tesorería ${stamp}` } });
  });
  afterAll(async () => { await prisma?.$disconnect(); });

  it('quien no tiene el módulo de tesorería no entra', async () => {
    expect((await como(consultorCookie, 'get', '/api/tesoreria/resumen')).status).toBe(403);
    expect((await request(app).get('/api/tesoreria/resumen')).status).toBe(401);
  });

  it('crea una cuenta de banco con el siguiente código bajo 1110', async () => {
    const creada = await como(adminCookie, 'post', '/api/tesoreria/cuentas').send({ nombre: `Banco ${stamp}`, banco: 'Bancolombia', numero: '123' });
    expect(creada.status).toBe(201);
    expect(creada.body.codigo).toMatch(/^1110\d{2}$/);
    banco = creada.body.codigo;
    antes = await saldos();
  });

  it('una factura de venta y su recaudo mueven clientes, ingresos y banco', async () => {
    const factura = await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'FV', fecha: '2026-12-01', terceroId: cliente.id, subtotal: 1000, iva: 190, total: 1190, tipoCobro: 'F' });
    expect(factura.status).toBe(201);
    expect(factura.body.lineas).toHaveLength(3);
    const recaudo = await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'CI', fecha: '2026-12-02', terceroId: cliente.id, total: 500, cuentaCaja: banco });
    expect(recaudo.status).toBe(201);

    const ahora = await saldos();
    expect(ahora['1305'] - antes['1305']).toBeCloseTo(690, 2);
    expect(ahora['4135'] - antes['4135']).toBeCloseTo(1000, 2);
    expect(ahora['2408'] - antes['2408']).toBeCloseTo(190, 2);
    expect(ahora[banco]).toBeCloseTo(500, 2);

    const terceros = await como(adminCookie, 'get', '/api/tesoreria/terceros');
    expect(terceros.body.find((t) => t.id === cliente.id).porCobrar).toBeCloseTo(690, 2);

    const anulado = await como(adminCookie, 'post', `/api/tesoreria/documentos/${recaudo.body.id}/anular`).send({ motivo: 'Prueba' });
    expect(anulado.status).toBe(201);
    expect((await saldos())[banco]).toBeCloseTo(0, 2);
    expect((await como(adminCookie, 'post', `/api/tesoreria/documentos/${recaudo.body.id}/anular`).send({ motivo: 'Otra vez' })).status).toBe(400);
  });

  it('numera cada tipo por separado y rechaza datos malos', async () => {
    const a = await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'FC', fecha: '2026-12-03', terceroId: cliente.id, subtotal: 100, total: 100 });
    const b = await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'FC', fecha: '2026-12-03', terceroId: cliente.id, subtotal: 50, total: 50 });
    expect(b.body.numero).toBe(a.body.numero + 1);
    const malos = [
      { tipo: 'XX', fecha: '2026-12-03', total: 10 },
      { tipo: 'CI', fecha: '03/12/2026', total: 10 },
      { tipo: 'CI', fecha: '2026-12-03', total: -5 },
      { tipo: 'CI', fecha: '2026-12-03', total: 10, cuentaCaja: '4135' },
      { tipo: 'CI', fecha: '2026-12-03', total: 10, terceroId: 'no-existe' },
      { tipo: 'FC', fecha: '2026-12-03', total: 10, tipoImputacion: 'inventada' }
    ];
    for (const cuerpo of malos) {
      expect((await como(adminCookie, 'post', '/api/tesoreria/documentos').send(cuerpo)).status).toBe(400);
    }
  });

  it('marca a un cliente como proveedor sin tocar el resto de su ficha', async () => {
    const res = await como(adminCookie, 'put', `/api/tesoreria/terceros/${cliente.id}`).send({ esProveedor: true, razon_social: 'Otro nombre' });
    expect(res.status).toBe(200);
    const guardado = await prisma.client.findUnique({ where: { id: cliente.id } });
    expect(guardado.esProveedor).toBe(true);
    expect(guardado.razon_social).toBe(`Cliente tesorería ${stamp}`);
  });

  it('la cartera reparte lo pendiente por edades y aplica los abonos a lo más viejo', async () => {
    const otro = await prisma.client.create({ data: { razon_social: `Cartera ${stamp}` } });
    const post = (cuerpo) => como(adminCookie, 'post', '/api/tesoreria/documentos').send({ terceroId: otro.id, ...cuerpo });
    const hace = (dias) => new Date(Date.now() - dias * 86400000).toISOString().slice(0, 10);
    await post({ tipo: 'FV', fecha: hace(90), subtotal: 300, total: 300, tipoCobro: 'R' });
    await post({ tipo: 'FV', fecha: hace(45), subtotal: 200, total: 200, tipoCobro: 'R' });
    await post({ tipo: 'FV', fecha: hace(5), subtotal: 100, total: 100, tipoCobro: 'R' });
    await post({ tipo: 'CI', fecha: hace(1), total: 350, cuentaCaja: banco });
    const { body } = await como(adminCookie, 'get', '/api/tesoreria/cartera/cobrar');
    const fila = body.filas.find((f) => f.terceroId === otro.id);
    expect(fila).toMatchObject({ mas: 0, d60: 150, d30: 100, total: 250 });
    expect(body.totales.total).toBeGreaterThanOrEqual(250);
  });

  it('un traslado mueve plata entre dos cuentas y se ve en sus movimientos; anular y reactivar deshace y rehace', async () => {
    const destino = (await como(adminCookie, 'post', '/api/tesoreria/cuentas').send({ nombre: `Destino ${stamp}` })).body.codigo;
    const inicial = (await saldos())[banco];
    const traslado = await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'TR', fecha: '2026-12-04', total: 120, cuentaCaja: banco, cuentaDestino: destino });
    expect(traslado.status).toBe(201);
    expect((await saldos())[destino]).toBeCloseTo(120, 2);
    const movimientos = await como(adminCookie, 'get', `/api/tesoreria/cuentas/${destino}/movimientos`);
    expect(movimientos.body.movimientos[0]).toMatchObject({ entra: 120, saldo: 120 });
    await como(adminCookie, 'post', `/api/tesoreria/documentos/${traslado.body.id}/anular`).send({ motivo: 'Error' });
    expect((await saldos())[banco]).toBeCloseTo(inicial, 2);
    expect((await como(adminCookie, 'post', `/api/tesoreria/documentos/${traslado.body.id}/reactivar`)).status).toBe(201);
    expect((await saldos())[destino]).toBeCloseTo(120, 2);
    expect((await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'TR', fecha: '2026-12-04', total: 10, cuentaCaja: banco, cuentaDestino: banco })).status).toBe(400);
  });

  it('un comprobante general guarda las líneas escritas a mano solo si cuadran', async () => {
    const lineas = [{ cuenta: '5105', debito: 75, credito: 0, descripcion: 'Ajuste' }, { cuenta: banco, debito: 0, credito: 75 }];
    const bueno = await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'CG', fecha: '2026-12-05', lineas, detalle: 'Ajuste manual' });
    expect(bueno.status).toBe(201);
    expect(bueno.body.total).toBe(75);
    const malo = await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'CG', fecha: '2026-12-05', lineas: [lineas[0], { cuenta: banco, debito: 0, credito: 70 }] });
    expect(malo.status).toBe(400);
  });
});
