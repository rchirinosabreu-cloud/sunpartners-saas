// Cotizaciones de punta a punta contra PostgreSQL real: crear, disponibilidad de bodega, aprobar con sobreventa
// y el portal público. Solo corre si DATABASE_URL apunta a una base de pruebas (ver src/utils/testDatabase.js);
// en CI es la base del trabajo, ya migrada. Crea sus propios datos con nombres únicos.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
const { testDatabaseName } = require('../src/utils/testDatabase');

const database = testDatabaseName();
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'secreto-de-prueba';

describe.skipIf(!database)('cotizaciones contra la base real', () => {
  const stamp = Date.now().toString(36);
  let request; let app; let prisma; let cookie; let admin; let client; let warehouse; let catalog; let quotation; let hash;
  const api = (method, url) => request(app)[method](url).set('Cookie', cookie);
  const day = (offset) => new Date(Date.UTC(2031, 0, 10 + offset, 15)).toISOString();

  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    request = require('supertest');
    prisma = require('../src/db');
    app = require('../src/app');
    admin = await prisma.user.create({ data: { nombre: 'Prueba API', username: `api-${stamp}`, email: `api-${stamp}@eventsuite.test`, password: 'no-se-usa', role: 'ADMIN' } });
    cookie = `token=${require('jsonwebtoken').sign({ userId: admin.id, role: 'ADMIN' }, process.env.JWT_SECRET)}`;
    warehouse = await prisma.inventory_Bodega.create({ data: { nombre: `Silla bodega ${stamp}`, claseA: 5, claseB: 0, claseC: 0, bodega: 'PRINCIPAL', seccion: 'CUARTO_1', vlrUnitario: 80000 } });
  });
  afterAll(async () => { await prisma?.$disconnect(); });

  const newQuotation = (cantidad, firstDay, extra = {}) => api('post', '/api/quotations').send({
    clientId: client.id, clientContactId: '', nombre_evento: `Evento API ${stamp}`, estado: 'BORRADOR',
    montaje_inicio: day(firstDay), montaje_fin: day(firstDay), evento_inicio: day(firstDay + 1), evento_fin: day(firstDay + 1),
    desmontaje_inicio: day(firstDay + 2), desmontaje_fin: day(firstDay + 2),
    items: [{ inventoryId: catalog.id, cantidad, dias: 1, precio_pactado: 12000, precio_dia_adicional: 0 }],
    services: [{ tipo: 'Transporte', descripcion: 'Ida y vuelta', cantidad: 1, dias: 1, precio_pactado: 100000, precio_dia_adicional: 0 }],
    ...extra
  });
  const publicLink = async (id) => (await api('post', `/api/quotations/${id}/secure-link`)).body.hash;

  it('al crear un artículo de bodega nace su ítem de catálogo, y un cliente sin contactos puede cotizar', async () => {
    const createdClient = await api('post', '/api/clients').send({ razon_social: `Cliente API ${stamp}`, ciudad: 'Cartagena' });
    expect(createdClient.status).toBe(201);
    client = createdClient.body;
    catalog = await prisma.inventory_Commercial.findUnique({ where: { bodegaId: warehouse.id } });
    expect(catalog).toMatchObject({ claseA: 5, isExternal: false });

    const created = await newQuotation(8, 0);
    expect(created.status).toBe(201);
    quotation = created.body;
    // 8 × 12.000 + 100.000 de transporte; IVA del 19 %.
    expect(quotation).toMatchObject({ estado: 'BORRADOR', vlrNeto: 196000, vlrTotal: 233240, clientContactId: null, consultantId: admin.id });
    expect(quotation.consecutivo).toBeGreaterThanOrEqual(2341);
  });

  it('sin sesión no se lee ni se crea', async () => {
    expect((await request(app).get(`/api/quotations/${quotation.id}`)).status).toBe(401);
    expect((await request(app).post('/api/quotations').send({})).status).toBe(401);
  });

  it('pedir 8 con 5 en bodega es un déficit: no se aprueba sin forzar', async () => {
    const availability = await api('get', `/api/quotations/${quotation.id}/availability`);
    expect(availability.body).toEqual({ available: false, conflict: [expect.objectContaining({ inventoryItemId: warehouse.id, available: 5, needed: 8, deficit: 3 })] });

    const refused = await api('put', `/api/quotations/${quotation.id}/status`).send({ estado: 'APROBADA' });
    expect(refused.status).toBe(400);
    expect(refused.body.error).toBe('Conflicto de disponibilidad');
    expect((await prisma.quotation.findUnique({ where: { id: quotation.id } })).estado).toBe('BORRADOR');
  });

  it('el portal abre con el enlace, no deja aprobar sin inventario y registra el pedido de ajustes', async () => {
    hash = await publicLink(quotation.id);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    const opened = await request(app).get(`/api/quotations/public/${hash}`);
    expect(opened.status).toBe(200);
    expect(opened.body.client.razon_social).toBe(`Cliente API ${stamp}`);
    expect(opened.body.items).toHaveLength(1);
    expect((await request(app).get(`/api/quotations/public/${'0'.repeat(64)}`)).status).toBe(404);

    const approved = await request(app).post(`/api/quotations/public/${hash}/approve`);
    expect(approved.status).toBe(400);
    expect(approved.body.error).toBe('Disponibilidad Limitada');

    expect((await request(app).post(`/api/quotations/public/${hash}/reject`).send({})).status).toBe(400);
    const adjusted = await request(app).post(`/api/quotations/public/${hash}/reject`).send({ rejectionType: 'CANTIDADES', rejectionReason: 'Menos sillas' });
    expect(adjusted.body.status).toBe('REVISION_SOLICITADA');
    expect(await prisma.quotation.findUnique({ where: { id: quotation.id } })).toMatchObject({ estado: 'REVISION_SOLICITADA', rejectionType: 'CANTIDADES', rejectionReason: 'Menos sillas' });
  });

  it('aprobar con sobreventa deja la alerta de abastecimiento y queda en el historial', async () => {
    const forced = await api('put', `/api/quotations/${quotation.id}/status`).send({ estado: 'APROBADA', force: true });
    expect(forced.status).toBe(200);
    expect(forced.body.estado).toBe('APROBADA');
    const alerts = await prisma.inventoryAlert.findMany({ where: { quotationId: quotation.id } });
    expect(alerts).toEqual([expect.objectContaining({ inventoryItemId: warehouse.id, needed: 8, available: 5, deficit: 3, resolvedAt: null })]);
    const logs = await prisma.eventLog.findMany({ where: { quotationId: quotation.id } });
    expect(logs.some((log) => log.message.includes('sobreventa'))).toBe(true);
  });

  it('con inventario suficiente el cliente aprueba desde el portal, y otra cotización en las mismas fechas choca', async () => {
    const first = (await newQuotation(3, 20)).body;
    const firstHash = await publicLink(first.id);
    const approved = await request(app).post(`/api/quotations/public/${firstHash}/approve`);
    expect(approved.body).toMatchObject({ status: 'APROBADA' });

    // Quedan 2 libres en esas fechas: pedir 4 choca; en otras fechas no.
    const overlapping = (await newQuotation(4, 21)).body;
    const clash = await api('get', `/api/quotations/${overlapping.id}/availability`);
    expect(clash.body.available).toBe(false);
    expect(clash.body.conflict[0]).toMatchObject({ inventoryItemId: warehouse.id, needed: 4 });
    const elsewhere = (await newQuotation(4, 40)).body;
    expect((await api('get', `/api/quotations/${elsewhere.id}/availability`)).body).toEqual({ available: true, conflict: null });
  });

  it('el cliente formaliza avisando que envía la orden por correo; sin archivo ni aviso se rechaza', async () => {
    const pending = (await newQuotation(1, 60)).body;
    const pendingHash = await publicLink(pending.id);
    expect((await request(app).post(`/api/quotations/public/${pendingHash}/formalize`).send({})).status).toBe(400);
    const formalized = await request(app).post(`/api/quotations/public/${pendingHash}/formalize`).send({ sendByEmail: 'true' });
    expect(formalized.body.status).toBe('ACCEPTED_PENDING_OC');
  });

  it('editar recalcula el total y la lista la incluye', async () => {
    const draft = (await newQuotation(1, 80)).body;
    const edited = await api('put', `/api/quotations/${draft.id}`).send({
      clientId: client.id, clientContactId: '', nombre_evento: `Evento editado ${stamp}`,
      items: [{ inventoryId: catalog.id, cantidad: 2, dias: 1, precio_pactado: 12000, precio_dia_adicional: 0 }], services: []
    });
    expect(edited.status).toBe(200);
    const reread = (await api('get', `/api/quotations/${draft.id}`)).body;
    expect(reread).toMatchObject({ nombre_evento: `Evento editado ${stamp}`, vlrNeto: 24000, vlrTotal: 28560 });
    expect(reread.services).toHaveLength(0);
    const list = (await api('get', '/api/quotations')).body;
    expect((Array.isArray(list) ? list : list.quotations).some((row) => row.id === draft.id)).toBe(true);
  });
});
