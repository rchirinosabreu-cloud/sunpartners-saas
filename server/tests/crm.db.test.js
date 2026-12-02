// CRM de punta a punta contra PostgreSQL real: la oportunidad nace, se gestiona, pasa a cliente y sigue
// a su cotización. Solo corre con una base de pruebas.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
const { testDatabaseName } = require('../src/utils/testDatabase');

const database = testDatabaseName();
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'secreto-de-prueba';

describe.skipIf(!database)('CRM contra la base real', () => {
  const stamp = Date.now().toString(36);
  let request; let app; let prisma; let admin; let adminCookie; let consultorCookie; let op;
  const firmar = (user) => `token=${require('jsonwebtoken').sign({ userId: user.id, role: user.role }, process.env.JWT_SECRET)}`;
  const como = (cookie, method, url) => request(app)[method](url).set('Cookie', cookie);
  const yo = (method, url) => como(adminCookie, method, `/api/crm${url}`);
  const nueva = async (datos = {}) => (await yo('post', '/oportunidades').send({ contacto: `Persona ${stamp}`, ...datos })).body;
  const dia = (delta) => new Date(Date.now() - 5 * 3600_000 + delta * 86_400_000).toISOString().slice(0, 10);
  const fechas = { montaje_inicio: new Date(), montaje_fin: new Date(), evento_inicio: new Date(), evento_fin: new Date(), desmontaje_inicio: new Date(), desmontaje_fin: new Date() };

  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    request = require('supertest');
    prisma = require('../src/db');
    app = require('../src/app');
    admin = await prisma.user.create({ data: { nombre: 'Admin CRM', username: `crm-admin-${stamp}`, password: 'no-se-usa', role: 'ADMIN' } });
    const consultor = await prisma.user.create({ data: { nombre: 'Consultor', username: `crm-cons-${stamp}`, password: 'no-se-usa', role: 'CONSULTOR' } });
    adminCookie = firmar(admin);
    consultorCookie = firmar(consultor);
  });
  afterAll(async () => { await prisma?.$disconnect(); });

  it('quien no tiene el módulo CRM no entra', async () => {
    expect((await como(consultorCookie, 'get', '/api/crm/tablero')).status).toBe(403);
    expect((await request(app).get('/api/crm/tablero')).status).toBe(401);
  });

  it('crea la oportunidad con quien la registra como responsable y pide al menos un nombre', async () => {
    expect((await yo('post', '/oportunidades').send({ telefono: '300' })).status).toBe(400);
    const creada = await yo('post', '/oportunidades').send({
      contacto: `Laura ${stamp}`, empresa: `Bodas ${stamp}`, telefono: '3001234567', email: `laura-${stamp}@ejemplo.test`,
      origen: 'INSTAGRAM', tipoEvento: 'Boda', fechaEvento: '2027-03-14', invitados: 120, valorEstimado: 8500000
    });
    expect(creada.status).toBe(201);
    op = creada.body;
    expect(op).toMatchObject({ etapa: 'POR_GESTIONAR', origen: 'INSTAGRAM', fechaEvento: '2027-03-14', invitados: 120, responsableId: admin.id, bandeja: 'SIN_FECHA' });
    expect(op.codigo).toMatch(/^OP-\d{4}$/);
    expect(op.semaforo.valor).toBe('AMARILLO');
    expect((await yo('post', '/oportunidades').send({ contacto: 'X', origen: 'INVENTADO' })).status).toBe(400);
  });

  it('una llamada la pasa a Contactado, fija el primer contacto y deja la próxima acción', async () => {
    const gestion = { tipo: 'LLAMADA', nota: 'Se habló del montaje', proximaAccion: 'Enviar cotización', proximoSeguimiento: dia(0), requestId: `r-${stamp}` };
    const res = await yo('post', `/oportunidades/${op.id}/gestiones`).send(gestion);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ etapa: 'CONTACTADO', proximaAccion: 'Enviar cotización', proximoSeguimiento: dia(0), bandeja: 'HOY' });
    expect(res.body.primerContactoEn).toBeTruthy();
    expect(res.body.gestiones.map((g) => g.tipo).sort()).toEqual(['CAMBIO_ETAPA', 'LLAMADA']);
    // El mismo toque repetido no duplica la gestión.
    const repetida = await yo('post', `/oportunidades/${op.id}/gestiones`).send(gestion);
    expect(repetida.body.gestiones).toHaveLength(2);
    expect((await yo('post', `/oportunidades/${op.id}/gestiones`).send({ tipo: 'LLAMADA' })).status).toBe(400);
    expect((await yo('post', `/oportunidades/${op.id}/gestiones`).send({ tipo: 'CAMBIO_ETAPA', nota: 'x' })).status).toBe(400);
  });

  it('editar los datos no toca la etapa ni lo que no se envía', async () => {
    const res = await yo('put', `/oportunidades/${op.id}`).send({ lugar: 'Hacienda', etapa: 'GANADO' });
    expect(res.body).toMatchObject({ lugar: 'Hacienda', etapa: 'CONTACTADO', tipoEvento: 'Boda', invitados: 120 });
    expect((await yo('put', `/oportunidades/${op.id}`).send({ contacto: '', empresa: '' })).status).toBe(400);
  });

  it('el color se puede fijar a mano con motivo y soltar', async () => {
    expect((await yo('post', `/oportunidades/${op.id}/semaforo`).send({ valor: 'ROJO' })).status).toBe(400);
    const fijo = await yo('post', `/oportunidades/${op.id}/semaforo`).send({ valor: 'ROJO', motivo: 'Pidió no llamar' });
    expect(fijo.body.semaforo).toMatchObject({ valor: 'ROJO', modo: 'MANUAL' });
    const suelto = await yo('post', `/oportunidades/${op.id}/semaforo`).send({ valor: null });
    expect(suelto.body.semaforo.modo).toBe('AUTO');
  });

  it('se convierte en cliente sin volver a escribir los datos, y sin NIT', async () => {
    const res = await yo('post', `/oportunidades/${op.id}/cliente`).send({});
    expect(res.status).toBe(200);
    const cliente = await prisma.client.findUnique({ where: { id: res.body.clientId }, include: { contacts: true } });
    expect(cliente).toMatchObject({ razon_social: `Bodas ${stamp}`, telefono: '3001234567', email: `laura-${stamp}@ejemplo.test`, nit_id: null });
    expect(cliente.contacts[0]).toMatchObject({ name: `Laura ${stamp}`, isPrimary: true });
    expect((await yo('post', `/oportunidades/${op.id}/cliente`).send({})).status).toBe(409);
  });

  it('si el correo ya es de un cliente, ofrece enlazar en vez de duplicar', async () => {
    const otra = await nueva({ email: `LAURA-${stamp}@ejemplo.test` });
    const choque = await yo('post', `/oportunidades/${otra.id}/cliente`).send({});
    expect(choque.status).toBe(409);
    expect(choque.body.clienteExistente.razon_social).toBe(`Bodas ${stamp}`);
    const enlazada = await yo('post', `/oportunidades/${otra.id}/cliente`).send({ clientId: choque.body.clienteExistente.id });
    expect(enlazada.body.clientId).toBe(choque.body.clienteExistente.id);
  });

  it('la cotización enlazada mueve la oportunidad cuando cambia de estado, y solo hacia adelante', async () => {
    const actual = (await yo('get', `/oportunidades/${op.id}`)).body;
    const cotizacion = await prisma.quotation.create({ data: { nombre_evento: `Boda ${stamp}`, ubicacion: 'Hacienda', clientId: actual.clientId, vlrTotal: 9100000, ...fechas } });
    const ajena = await prisma.quotation.create({ data: { nombre_evento: 'Ajena', ubicacion: 'x', clientId: (await prisma.client.create({ data: { razon_social: `Otro ${stamp}` } })).id, ...fechas } });
    expect((await yo('post', `/oportunidades/${op.id}/cotizacion`).send({ quotationId: ajena.id })).status).toBe(400);
    const enlazada = await yo('post', `/oportunidades/${op.id}/cotizacion`).send({ quotationId: cotizacion.id });
    expect(enlazada.body).toMatchObject({ quotationId: cotizacion.id, etapa: 'CONTACTADO', valorEstimado: 9100000 });

    await prisma.quotation.update({ where: { id: cotizacion.id }, data: { estado: 'ENVIADA' } });
    let ficha = (await yo('get', `/oportunidades/${op.id}`)).body;
    expect(ficha.etapa).toBe('COTIZACION_ENVIADA');
    expect(ficha.cotizacionEnviadaEn).toBeTruthy();

    await prisma.$transaction((tx) => tx.quotation.update({ where: { id: cotizacion.id }, data: { estado: 'APROBADA' } }));
    expect((await yo('get', `/oportunidades/${op.id}`)).body.etapa).toBe('APROBADA');
    await prisma.quotation.update({ where: { id: cotizacion.id }, data: { estado: 'ENVIADA' } });
    expect((await yo('get', `/oportunidades/${op.id}`)).body.etapa).toBe('APROBADA');
    await prisma.quotation.update({ where: { id: cotizacion.id }, data: { estado: 'CONFIRMED' } });
    ficha = (await yo('get', `/oportunidades/${op.id}`)).body;
    expect(ficha).toMatchObject({ etapa: 'GANADO', proximaAccion: null, proximoSeguimiento: null, bandeja: null });
    expect(ficha.cerradaEn).toBeTruthy();
  });

  it('perder exige el motivo y queda en la bitácora', async () => {
    const otra = await nueva();
    expect((await yo('post', `/oportunidades/${otra.id}/etapa`).send({ etapa: 'PERDIDO' })).status).toBe(400);
    expect((await yo('post', `/oportunidades/${otra.id}/etapa`).send({ etapa: 'NO_EXISTE' })).status).toBe(400);
    const perdida = await yo('post', `/oportunidades/${otra.id}/etapa`).send({ etapa: 'PERDIDO', motivoPerdida: 'Eligió otro proveedor' });
    expect(perdida.body).toMatchObject({ etapa: 'PERDIDO', motivoPerdida: 'Eligió otro proveedor', grupo: 'CERRADA' });
    expect(perdida.body.semaforo.valor).toBe('ROJO');
    expect(perdida.body.gestiones[0]).toMatchObject({ tipo: 'CAMBIO_ETAPA', etapaAnterior: 'POR_GESTIONAR', etapaNueva: 'PERDIDO' });
    const reabierta = await yo('post', `/oportunidades/${otra.id}/etapa`).send({ etapa: 'NEGOCIACION' });
    expect(reabierta.body).toMatchObject({ etapa: 'NEGOCIACION', motivoPerdida: null, cerradaEn: null });
  });

  it('lista, busca, filtra, arma el tablero y las bandejas; lo archivado sale de todo', async () => {
    const vencida = await nueva({ empresa: `Vencida ${stamp}`, proximoSeguimiento: dia(-2) });
    const buscada = await yo('get', `/oportunidades?buscar=${encodeURIComponent(`vencida ${stamp}`)}`);
    expect(buscada.body.map((o) => o.id)).toEqual([vencida.id]);
    expect((await yo('get', '/oportunidades?etapa=GANADO')).body.some((o) => o.id === op.id)).toBe(true);

    const tablero = (await yo('get', '/tablero')).body;
    expect(tablero.numeros.total).toBe(tablero.oportunidades.length);
    expect(tablero.numeros.ganadas).toBeGreaterThanOrEqual(1);
    const bandejas = (await yo('get', '/seguimientos')).body;
    expect(Object.keys(bandejas)).toEqual(['VENCIDO', 'HOY', 'SEMANA', 'SIN_FECHA']);
    expect(bandejas.VENCIDO.some((o) => o.id === vencida.id)).toBe(true);

    await yo('post', `/oportunidades/${vencida.id}/archivar`).send({});
    expect((await yo('get', '/seguimientos')).body.VENCIDO.some((o) => o.id === vencida.id)).toBe(false);
    expect((await yo('get', '/oportunidades?archivadas=1')).body.some((o) => o.id === vencida.id)).toBe(true);
    await yo('post', `/oportunidades/${vencida.id}/archivar`).send({ archivar: false });
    expect((await yo('get', '/oportunidades')).body.some((o) => o.id === vencida.id)).toBe(true);

    const catalogos = (await yo('get', '/catalogos')).body;
    expect(catalogos.etapas).toHaveLength(10);
    expect(catalogos.responsables.some((r) => r.id === admin.id)).toBe(true);
    expect((await yo('get', '/oportunidades/no-existe')).status).toBe(404);
  });
});
