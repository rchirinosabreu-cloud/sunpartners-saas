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

  it('marca a un cliente como proveedor sin tocar el resto, y corrige la ficha completa como en Qoda', async () => {
    const ruta = `/api/tesoreria/terceros/${cliente.id}`;
    expect((await como(adminCookie, 'put', ruta).send({ esProveedor: true })).status).toBe(200);
    let guardado = await prisma.client.findUnique({ where: { id: cliente.id } });
    expect(guardado.esProveedor).toBe(true);
    expect(guardado.razon_social).toBe(`Cliente tesorería ${stamp}`);
    expect((await como(adminCookie, 'put', ruta).send({ razon_social: '' })).status).toBe(400);
    expect((await como(adminCookie, 'put', ruta).send({ razon_social: `OTRO NOMBRE ${stamp}`, telefono: '3001234567' })).status).toBe(200);
    guardado = await prisma.client.findUnique({ where: { id: cliente.id } });
    expect(guardado.razon_social).toBe(`OTRO NOMBRE ${stamp}`);
    expect(guardado.telefono).toBe('3001234567');
    await como(adminCookie, 'put', ruta).send({ razon_social: `Cliente tesorería ${stamp}` });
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

  it('editar un documento rehace su contabilidad y el extracto del tercero lo refleja', async () => {
    const tercero = await prisma.client.create({ data: { razon_social: `Edición ${stamp}` } });
    const factura = (await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'FV', fecha: '2026-12-06', terceroId: tercero.id, subtotal: 1000, total: 1000, tipoCobro: 'R' })).body;
    const editada = await como(adminCookie, 'put', `/api/tesoreria/documentos/${factura.id}`).send({ tipo: 'CE', fecha: '2026-12-07', terceroId: tercero.id, subtotal: 400, total: 400, tipoCobro: 'R' });
    expect(editada.status).toBe(200);
    expect(editada.body).toMatchObject({ tipo: 'FV', numero: factura.numero, total: 400 });
    expect(await prisma.lineaAsiento.count({ where: { documentoId: factura.id } })).toBe(2);
    const { body } = await como(adminCookie, 'get', `/api/tesoreria/terceros/${tercero.id}/extracto`);
    expect(body.conceptos).toHaveLength(1);
    expect(body.conceptos[0]).toMatchObject({ cuenta: '1305', saldo: 400 });
    // Como en Qoda: un renglón por documento, con sus saldos por concepto y el neto.
    expect(body.movimientos).toHaveLength(1);
    expect(body.movimientos[0]).toMatchObject({ tipo: 'FV', grupo: 'CxC', debito: 400, credito: 0 });
    expect(body.saldos).toMatchObject({ cxc: 400, cxp: 0 });
    expect(body.neto).toBe(400);
    await como(adminCookie, 'post', `/api/tesoreria/documentos/${factura.id}/anular`).send({ motivo: 'Prueba' });
    expect((await como(adminCookie, 'put', `/api/tesoreria/documentos/${factura.id}`).send({ fecha: '2026-12-07', subtotal: 1, total: 1 })).status).toBe(400);
  });

  it('guarda el número que trae el documento de afuera y deja corregirlo', async () => {
    const creada = await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'FC', fecha: '2026-03-10', terceroId: cliente.id, subtotal: 50000, iva: 0, tipoImputacion: 'proyecto', numeroExterno: '  FE-9981  ' });
    expect(creada.status).toBe(201);
    expect(creada.body.numeroExterno).toBe('FE-9981');
    const editada = await como(adminCookie, 'put', `/api/tesoreria/documentos/${creada.body.id}`).send({ fecha: '2026-03-10', terceroId: cliente.id, subtotal: 50000, iva: 0, tipoImputacion: 'proyecto', numeroExterno: 'FE-9982' });
    expect(editada.body.numeroExterno).toBe('FE-9982');
    const sinNumero = await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'FC', fecha: '2026-03-10', terceroId: cliente.id, subtotal: 1000, iva: 0, tipoImputacion: 'proyecto' });
    expect(sinNumero.body.numeroExterno).toBeNull();
  });

  it('el resultado de un evento sale de sus documentos', async () => {
    const tercero = await prisma.client.create({ data: { razon_social: `Evento ${stamp}` } });
    const dia = new Date('2026-12-08T15:00:00.000Z');
    const cotizacion = await prisma.quotation.create({ data: {
      nombre_evento: `Evento ${stamp}`, clientId: tercero.id, consecutivo: 900000 + Math.floor(Math.random() * 90000), vlrNeto: 1000, vlrTotal: 1190, estado: 'APROBADA', ubicacion: 'Cartagena',
      montaje_inicio: dia, montaje_fin: dia, evento_inicio: dia, evento_fin: dia, desmontaje_inicio: dia, desmontaje_fin: dia
    } });
    const post = (cuerpo) => como(adminCookie, 'post', '/api/tesoreria/documentos').send({ terceroId: tercero.id, quotationId: cotizacion.id, fecha: '2026-12-08', ...cuerpo });
    expect((await post({ tipo: 'FV', subtotal: 1000, iva: 190, total: 1190 })).status).toBe(201);
    expect((await post({ tipo: 'FC', subtotal: 300, total: 300, tipoImputacion: 'proyecto' })).status).toBe(201);
    const { body } = await como(adminCookie, 'get', '/api/tesoreria/eventos');
    expect(body.filas.find((f) => f.id === cotizacion.id)).toMatchObject({ ingreso: 1000, costo: 300, resultado: 700, cartera: 1190, porPagar: 300, estado: 'EN PRODUCCIÓN', tipoCobro: 'F' });

    // Cierre: con cobro F exige que la factura de venta tenga número; cartera y deuda pendientes se declaran.
    const cierre = (cuerpo) => como(adminCookie, 'post', `/api/tesoreria/eventos/${cotizacion.id}/cerrar`).send(cuerpo);
    const chequeo = async () => (await como(adminCookie, 'get', `/api/tesoreria/eventos/${cotizacion.id}/cierre`)).body;
    expect((await chequeo()).puntos.map((p) => [p.clave, p.ok])).toEqual([['fv', true], ['numfv', false], ['costos', true], ['cxc', false], ['cxp', false]]);
    expect((await cierre({ confirmaciones: { cxc: true, cxp: true } })).status).toBe(400);
    const factura = await prisma.documentoContable.findFirst({ where: { quotationId: cotizacion.id, tipo: 'FV' } });
    await prisma.documentoContable.update({ where: { id: factura.id }, data: { numeroExterno: 'FE-101' } });
    expect((await chequeo()).puntos.find((p) => p.clave === 'numfv')).toMatchObject({ ok: true, numeros: ['FE-101'], sinNumero: 0 });
    expect((await chequeo()).puntos.find((p) => p.clave === 'cxc')).toMatchObject({ saldo: 1190, movimientos: 0, declaracion: 'Confirmo que queda cartera pendiente de cobro' });
    expect((await cierre({})).status).toBe(400);
    expect((await cierre({ confirmaciones: { cxc: true, cxp: true } })).status).toBe(201);
    const cerrado = (await como(adminCookie, 'get', '/api/tesoreria/eventos')).body.filas.find((f) => f.id === cotizacion.id);
    expect(cerrado).toMatchObject({ estado: 'CERRADO', numeroFactura: 'FE-101', cartera: 1190 });
    expect((await como(adminCookie, 'post', `/api/tesoreria/eventos/${cotizacion.id}/reabrir`)).status).toBe(201);
    expect((await como(adminCookie, 'post', `/api/tesoreria/eventos/${cotizacion.id}/reabrir`)).status).toBe(400);

    await post({ tipo: 'GAR', total: 500, cuentaCaja: banco });
    const depositos = (await como(adminCookie, 'get', '/api/tesoreria/depositos')).body;
    expect(depositos.find((d) => d.terceroId === tercero.id)).toMatchObject({ garantias: 500, custodia: 0, total: 500 });
  });

  it('editar la fecha de un documento la cambia también en sus asientos, y no toca nada más', async () => {
    const doc = (await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'FC', fecha: '2026-04-10', terceroId: cliente.id, subtotal: 700, iva: 0, tipoImputacion: 'proyecto' })).body;
    const cambio = await como(adminCookie, 'post', `/api/tesoreria/documentos/${doc.id}/fecha`).send({ fecha: '2026-04-22' });
    expect(cambio.status).toBe(201);
    const guardado = await prisma.documentoContable.findUnique({ where: { id: doc.id }, include: { lineas: true } });
    expect(guardado.fecha.toISOString().slice(0, 10)).toBe('2026-04-22');
    expect(guardado.lineas).toHaveLength(doc.lineas.length);
    expect(guardado.lineas.every((l) => l.fecha.toISOString().slice(0, 10) === '2026-04-22')).toBe(true);
    expect(guardado).toMatchObject({ numero: doc.numero, total: 700 });
    expect((await como(adminCookie, 'post', `/api/tesoreria/documentos/${doc.id}/fecha`).send({ fecha: 'mañana' })).status).toBe(400);
    await como(adminCookie, 'post', `/api/tesoreria/documentos/${doc.id}/anular`).send({ motivo: 'Prueba' });
    expect((await como(adminCookie, 'post', `/api/tesoreria/documentos/${doc.id}/fecha`).send({ fecha: '2026-04-23' })).status).toBe(400);
  });

  it('lista las órdenes de meses vencidos que siguen abiertas, con lo que le falta a cada una', async () => {
    const tercero = await prisma.client.create({ data: { razon_social: `Abierta ${stamp}` } });
    const dia = new Date('2026-01-10T15:00:00.000Z');
    const cotizacion = await prisma.quotation.create({ data: {
      nombre_evento: `Abierta ${stamp}`, clientId: tercero.id, consecutivo: 800000 + Math.floor(Math.random() * 90000), vlrNeto: 1000, vlrTotal: 1000, estado: 'APROBADA', ubicacion: 'Cartagena',
      montaje_inicio: dia, montaje_fin: dia, evento_inicio: dia, evento_fin: dia, desmontaje_inicio: dia, desmontaje_fin: dia
    } });
    await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'FV', terceroId: tercero.id, quotationId: cotizacion.id, fecha: '2026-01-10', subtotal: 1000, total: 1000, tipoCobro: 'R' });
    const { body, status } = await como(adminCookie, 'get', '/api/tesoreria/eventos/sin-cerrar');
    expect(status).toBe(200);
    expect(body.find((o) => o.id === cotizacion.id)).toMatchObject({ evento: `Abierta ${stamp}`, cliente: `Abierta ${stamp}`, falta: ['Costos del evento', 'Cartera del cliente'], bloqueado: false });
    // La campana lo avisa a quien tiene Tesorería, contando y sin valores; quien no la tiene no recibe nada.
    const avisos = (await como(adminCookie, 'get', '/api/tesoreria/avisos')).body.avisos;
    expect(avisos.find((x) => x.clave === 'ordenes')).toMatchObject({ titulo: 'Órdenes sin cerrar', destino: '/tesoreria?seccion=eventos' });
    expect(avisos.find((x) => x.clave === 'cartera')).toMatchObject({ titulo: 'Cartera vencida' });
    expect(JSON.stringify(avisos)).not.toMatch(/\$|1000/);
    expect((await como(consultorCookie, 'get', '/api/tesoreria/avisos')).status).toBe(403);
    // Van de la más vieja a la más nueva.
    expect(body.map((o) => new Date(o.fechaEvento).getTime())).toEqual(body.map((o) => new Date(o.fechaEvento).getTime()).sort((a, b) => a - b));
  });

  it('los informes salen de los asientos: resultados por periodo, balance cuadrado, retiros y salud', async () => {
    const resultados = (await como(adminCookie, 'get', '/api/tesoreria/informes/resultados?vista=mensual&anio=2026')).body;
    expect(resultados.periodos).toHaveLength(12);
    const fila = (texto) => resultados.filas.find((f) => f.concepto.includes(texto)).valores[11];
    expect(fila('Ingresos operacionales')).toBeGreaterThanOrEqual(1000);
    expect(fila('Utilidad bruta')).toBeCloseTo(fila('Ingresos operacionales') - fila('Costos de servicios'), 2);
    expect((await como(adminCookie, 'get', '/api/tesoreria/informes/resultados?vista=fiscal&anio=2027')).body.periodos[0]).toBe('Q1 nov-ene');

    const balance = (await como(adminCookie, 'get', '/api/tesoreria/informes/balance')).body;
    expect(balance.diferencia).toBe(0);
    expect(balance.filas.find((f) => f.codigo === '4135').saldo).toBeGreaterThan(0);

    const tercero = await prisma.client.create({ data: { razon_social: `Retiro ${stamp}` } });
    await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'DIV', fecha: '2026-12-09', terceroId: tercero.id, total: 90, cuentaCaja: banco });
    const retiros = (await como(adminCookie, 'get', '/api/tesoreria/informes/retiros')).body;
    expect(retiros.movimientos.find((m) => m.beneficiario === `Retiro ${stamp}`)).toMatchObject({ tipo: 'Giro a tercero contra dividendo', fecha: '2026-12-09', valor: 90, revisar: false });
    // El balance de un año cerrado corta al 31 de diciembre y no cuenta lo posterior.
    expect(balance.corte).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const viejo = (await como(adminCookie, 'get', '/api/tesoreria/informes/balance?anio=2021')).body;
    expect(viejo).toMatchObject({ corte: '2021-12-31', filas: [], debitos: 0 });
    expect((await como(adminCookie, 'get', '/api/tesoreria/informes/anios')).body).toContain(2026);

    // 2026-12-08 es martes: el costo del evento de ese día entra en la semana 50, del lunes 7 al domingo 13.
    const semana = (await como(adminCookie, 'get', '/api/tesoreria/informes/cxp-semana?semana=2026-W50')).body;
    expect(semana.semana).toMatchObject({ iso: '2026-W50', desde: '2026-12-07', hasta: '2026-12-13', enPalabras: 'Semana 50 del 7 al 13 de diciembre de 2026' });
    expect(semana.desde).toBe('2026-11-01');
    const bloque = semana.seccion1.find((b) => b.nombre === `Evento ${stamp}`);
    expect(bloque).toMatchObject({ valor: 300, pagado: 0, saldo: 300 });
    expect(bloque.cargos[0].ss).toMatch(/^SS 9\d{5}$/);
    expect(semana.abiertas.some((e) => e.quotationId === bloque.cargos[0].quotationId)).toBe(true);
    expect(semana.semanas.some((s) => s.value === '2026-W50')).toBe(true);

    const salud = (await como(adminCookie, 'get', '/api/tesoreria/informes/salud')).body;
    expect(salud.cuadra).toBe(true);
    expect(salud.hallazgos.filter((h) => h.gravedad === 'alta' && h.control !== 'negativo')).toEqual([]);
    // Catorce controles con su semáforo y los textos de Qoda.
    expect(salud.controles).toHaveLength(14);
    expect(salud.controles.find((c) => c.id === 'cuadre')).toMatchObject({ color: 'verde', casos: 0 });
    // Pagarle a un proveedor sin factura deja su cuenta por pagar al revés.
    const alReves = await prisma.client.create({ data: { razon_social: `Al revés ${stamp}` } });
    await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'CE', fecha: '2026-12-05', terceroId: alReves.id, total: 5000, cuentaCaja: banco, tipoImputacion: 'proveedor' });
    const despues = (await como(adminCookie, 'get', '/api/tesoreria/informes/salud')).body;
    const naturaleza = despues.controles.find((c) => c.id === 'naturaleza');
    expect(naturaleza).toMatchObject({ color: 'ambar', instruccion: 'Coordinación: revisa qué documento cancela a cuál en cada tercero.' });
    expect(naturaleza.texto).toMatch(/^Hay (una cuenta|\d+ cuentas) de tercero con el saldo al revés de su naturaleza\. /);
    expect(despues.hallazgos.find((h) => h.control === 'naturaleza' && h.detalle.includes(`Al revés ${stamp}`)).detalle).toBe(`Al revés ${stamp}: cuenta por pagar en débito por $ 5.000.`);
    // Un documento anulado cuyos asientos no dan cero queda señalado, con las cuentas en orden.
    const roto = await prisma.documentoContable.findFirst({ where: { anulado: false, lineas: { some: {} } }, include: { lineas: true } });
    await prisma.documentoContable.update({ where: { id: roto.id }, data: { anulado: true } });
    const delRoto = async () => (await como(adminCookie, 'get', '/api/tesoreria/informes/salud')).body.hallazgos.find((h) => h.control === 'anulNoNeta' && h.documentoId === roto.id);
    // Anulado aquí, sin reversa: sale completo de los saldos y no es un caso.
    expect(await delRoto()).toBeUndefined();
    await prisma.lineaAsiento.update({ where: { id: roto.lineas[0].id }, data: { descripcion: '[REVERSIÓN] prueba' } });
    const conRoto = (await como(adminCookie, 'get', '/api/tesoreria/informes/salud')).body;
    expect(conRoto.hallazgos.find((h) => h.control === 'anulNoNeta' && h.documentoId === roto.id).detalle).toMatch(/: queda saldo en \d+(, \d+)*\.$/);
    await prisma.lineaAsiento.update({ where: { id: roto.lineas[0].id }, data: { descripcion: roto.lineas[0].descripcion } });
    await prisma.documentoContable.update({ where: { id: roto.id }, data: { anulado: false } });
  });

  it('caja menor: fondo, gastos del ciclo, tope, solicitud de reembolso y reposición', async () => {
    const fondo = (await como(adminCookie, 'post', '/api/tesoreria/cuentas').send({ nombre: `Fondo ${stamp}` })).body.codigo;
    await prisma.cuentaContable.updateMany({ where: { codigo: { not: fondo } }, data: { cajaMenor: require('@prisma/client').Prisma.DbNull } });
    await prisma.cuentaContable.update({ where: { codigo: fondo }, data: { cajaMenor: { fondoAutorizado: 1000, fechaConstitucion: '2026-12-10', topeGastoIndividual: 200, reposicionDias: 10, reposicionPctEjecutado: 0.7 } } });
    const tercero = await prisma.client.create({ data: { razon_social: `Mensajero ${stamp}` } });
    const post = (cuerpo) => como(adminCookie, 'post', '/api/tesoreria/documentos').send(cuerpo);
    await post({ tipo: 'CI', fecha: '2026-12-10', terceroId: tercero.id, total: 5000, cuentaCaja: banco, tipoImputacion: 'custodia' });
    await post({ tipo: 'TR', fecha: '2026-12-10', total: 1000, cuentaCaja: banco, cuentaDestino: fondo });
    // La política se aplica al guardar: sin tipo de gasto, sobre el tope o con un uso prohibido no entra.
    const gasto = { tipo: 'CE', fecha: '2026-12-11', terceroId: tercero.id, total: 150, cuentaCaja: fondo, tipoImputacion: 'reembolsable' };
    const sinTipo = await post(gasto);
    expect(sinTipo.status).toBe(400);
    expect(sinTipo.body.error).toMatch(/tipo de gasto/);
    expect((await post({ ...gasto, tipoCajaMenor: 'gasto_menor', total: 600 })).body.error).toMatch(/tope/);
    expect((await post({ ...gasto, tipoCajaMenor: 'gasto_menor', tipoImputacion: 'custodia' })).body.error).toMatch(/dinero de terceros/);
    expect((await post({ tipo: 'CI', fecha: '2026-12-11', terceroId: tercero.id, total: 50, cuentaCaja: fondo, tipoImputacion: 'recaudo' })).body.error).toMatch(/traslado de reposición/);
    const revision = (await como(adminCookie, 'post', '/api/tesoreria/caja-menor/evaluar').send({ ...gasto, fecha: '2026-12-01' })).body;
    expect(revision).toMatchObject({ aplica: true, pideTipo: false, bloqueos: [] });
    expect(revision.avisos.join(' ')).toMatch(/anterior a la constitución/);
    expect((await como(adminCookie, 'post', '/api/tesoreria/caja-menor/evaluar').send({ ...gasto, cuentaCaja: banco })).body.aplica).toBe(false);

    expect((await post({ ...gasto, tipoCajaMenor: 'gasto_menor' })).body.tipoCajaMenor).toBe('gasto_menor');
    // Un viático puede pasar del tope; si el documento viene sin tipo (lo histórico), queda como hallazgo.
    const grande = (await post({ ...gasto, fecha: '2026-12-12', total: 600, tipoCajaMenor: 'viatico' })).body;
    expect((await como(adminCookie, 'get', '/api/tesoreria/caja-menor')).body.hallazgos).toEqual([]);
    await prisma.documentoContable.update({ where: { id: grande.id }, data: { tipoCajaMenor: null } });

    let a = (await como(adminCookie, 'get', '/api/tesoreria/caja-menor')).body;
    expect(a).toMatchObject({ configurada: true, fondoAutorizado: 1000, billetera: 250, pendienteReembolso: 750, diferencia: 0 });
    expect(a.hallazgos.map((h) => h.clave)).toEqual([`tope:${grande.id}`]);
    expect(a.avisos.join(' ')).toMatch(/75 %/);

    // Aclarar pide la nota y quién aclara; un hallazgo puede tener varias aclaraciones.
    const aclarar = (cuerpo) => como(adminCookie, 'post', '/api/tesoreria/caja-menor/aclaraciones').send(cuerpo);
    expect((await aclarar({ clave: `tope:${grande.id}`, nota: 'Compra urgente autorizada' })).status).toBe(400);
    expect((await aclarar({ clave: `tope:${grande.id}`, nota: 'Compra urgente autorizada', responsable: 'Tesorería' })).status).toBe(201);
    expect((await aclarar({ clave: 'inventada', nota: 'x', responsable: 'y' })).status).toBe(404);

    // La solicitud lleva el arqueo: saldo declarado, responsable y, si hay diferencia, la explicación.
    const pedir = (cuerpo) => como(adminCookie, 'post', '/api/tesoreria/caja-menor/solicitudes').send(cuerpo);
    expect((await pedir({})).body.error).toMatch(/saldo que muestra Nequi/);
    expect((await pedir({ saldoDeclarado: 250 })).body.error).toMatch(/quién responde/);
    expect((await pedir({ saldoDeclarado: 200, responsable: 'Tesorería' })).body.error).toMatch(/numeral 9/);
    const anulada = await pedir({ saldoDeclarado: 250, responsable: 'Tesorería' });
    expect(anulada.status).toBe(201);
    expect((await pedir({ saldoDeclarado: 250, responsable: 'Tesorería' })).status).toBe(400);
    // Anularla devuelve los egresos a pendientes.
    expect((await como(adminCookie, 'post', `/api/tesoreria/caja-menor/solicitudes/${anulada.body.id}/anular`)).status).toBe(201);
    const solicitud = await pedir({ saldoDeclarado: 250, responsable: 'Tesorería' });
    expect(solicitud.body.total).toBe(750);

    a = (await como(adminCookie, 'get', '/api/tesoreria/caja-menor')).body;
    expect(a).toMatchObject({ pendienteValor: 0, enSolicitudValor: 750, sinAclarar: 0, siguienteNumero: `CM-${String(solicitud.body.numero + 1).padStart(3, '0')}` });
    expect(a.hallazgos[0]).toMatchObject({ n: 1, aclarado: true, aclaraciones: [{ nota: 'Compra urgente autorizada', responsable: 'Tesorería' }] });
    expect(a.hallazgos[0].texto).toMatch(/numeral 6/);

    // El traslado no se empareja solo: hay que enlazarlo a la solicitud.
    const hoy = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
    const traslado = (await post({ tipo: 'TR', fecha: hoy > '2026-12-11' ? hoy : '2026-12-11', total: 750, cuentaCaja: banco, cuentaDestino: fondo })).body;
    a = (await como(adminCookie, 'get', '/api/tesoreria/caja-menor')).body;
    const pendiente = a.solicitudes.find((x) => x.id === solicitud.body.id);
    expect(pendiente).toMatchObject({ estado: 'preparada', valor: 750, nEgresos: 2 });
    expect(pendiente.candidatos.map((c) => c.docId)).toEqual([traslado.id]);
    expect((await como(adminCookie, 'post', `/api/tesoreria/caja-menor/solicitudes/${solicitud.body.id}/enlazar`).send({ trasladoId: 'otro' })).status).toBe(400);
    expect((await como(adminCookie, 'post', `/api/tesoreria/caja-menor/solicitudes/${solicitud.body.id}/enlazar`).send({ trasladoId: traslado.id })).status).toBe(201);
    a = (await como(adminCookie, 'get', '/api/tesoreria/caja-menor')).body;
    expect(a).toMatchObject({ billetera: 1000, pendienteReembolso: 0, diferencia: 0 });
    expect(a.solicitudes.find((x) => x.id === solicitud.body.id)).toMatchObject({ estado: 'trasladada', traslado: { monto: 750 } });
    expect(a.reembolsos[0]).toMatchObject({ origen: 'solicitud', cubierto: 750, diferencia: 0 });
  });

  it('un bono de un evento se redime en otro, y un pago en lote crea un egreso por evento', async () => {
    const cliente2 = await prisma.client.create({ data: { razon_social: `Bono ${stamp}` } });
    const dia = new Date('2026-12-15T15:00:00.000Z');
    const evento = (n) => prisma.quotation.create({ data: { nombre_evento: `Bono ${n} ${stamp}`, clientId: cliente2.id, consecutivo: 800000 + Math.floor(Math.random() * 99000), vlrNeto: 1000, vlrTotal: 1000, estado: 'APROBADA', ubicacion: 'Cartagena', montaje_inicio: dia, montaje_fin: dia, evento_inicio: dia, evento_fin: dia, desmontaje_inicio: dia, desmontaje_fin: dia } });
    const [a, b] = [await evento('A'), await evento('B')];
    const post = (cuerpo) => como(adminCookie, 'post', '/api/tesoreria/documentos').send({ terceroId: cliente2.id, fecha: '2026-12-15', ...cuerpo });
    await post({ tipo: 'FV', quotationId: a.id, subtotal: 1000, total: 1000 });
    await post({ tipo: 'CI', quotationId: a.id, total: 1000, cuentaCaja: banco });
    await post({ tipo: 'NC', quotationId: a.id, subtotal: 200, total: 200, tipoImputacion: 'bono' });
    await post({ tipo: 'FV', quotationId: b.id, subtotal: 500, total: 500 });
    const saldos = async () => Object.fromEntries((await como(adminCookie, 'get', `/api/tesoreria/terceros/${cliente2.id}/extracto`)).body.cobrarPorEvento.map((e) => [e.quotationId, e.saldo]));
    expect(await saldos()).toEqual({ [a.id]: -200, [b.id]: 500 });
    expect((await post({ tipo: 'RB', quotationId: b.id, total: 200 })).status).toBe(400);
    expect((await post({ tipo: 'RB', quotationId: b.id, anticipoRef: a.id, total: 200 })).status).toBe(201);
    expect(await saldos()).toEqual({ [b.id]: 300 });

    await post({ tipo: 'FC', quotationId: a.id, subtotal: 70, total: 70 });
    await post({ tipo: 'FC', quotationId: b.id, subtotal: 30, total: 30 });
    const lote = await como(adminCookie, 'post', '/api/tesoreria/pagos-lote').send({ terceroId: cliente2.id, fecha: '2026-12-16', cuentaCaja: banco, pagos: [{ quotationId: a.id, total: 70 }, { quotationId: b.id, total: 30 }] });
    expect(lote.status).toBe(201);
    expect(lote.body).toMatchObject({ total: 100 });
    expect(lote.body.documentos).toHaveLength(2);
    expect((await como(adminCookie, 'get', `/api/tesoreria/terceros/${cliente2.id}/extracto`)).body.pagarPorEvento).toEqual([]);
    expect((await como(adminCookie, 'post', '/api/tesoreria/pagos-lote').send({ terceroId: cliente2.id, fecha: '2026-12-16', cuentaCaja: banco, pagos: [{ total: 10 }, { total: -1 }] })).status).toBe(400);

    // Recaudar varias órdenes de una vez: un comprobante de ingreso por evento.
    await post({ tipo: 'FV', quotationId: a.id, subtotal: 400, total: 400 });
    const recaudo = await como(adminCookie, 'post', '/api/tesoreria/recaudos-lote').send({ terceroId: cliente2.id, fecha: '2026-12-17', cuentaCaja: banco, pagos: [{ quotationId: a.id, total: 400 }, { quotationId: b.id, total: 300 }] });
    expect(recaudo.status).toBe(201);
    expect(recaudo.body.documentos.map((d) => d.tipo)).toEqual(['CI', 'CI']);
    expect(await saldos()).toEqual({});
  });

  it('conciliación: carga sin duplicar, empareja solo si los montos coinciden, y se puede deshacer', async () => {
    const cuenta = (await como(adminCookie, 'post', '/api/tesoreria/cuentas').send({ nombre: `Conciliar ${stamp}` })).body.codigo;
    const tercero = await prisma.client.create({ data: { razon_social: `Conciliación ${stamp}` } });
    const post = (cuerpo) => como(adminCookie, 'post', '/api/tesoreria/documentos').send({ terceroId: tercero.id, fecha: '2026-12-20', cuentaCaja: cuenta, ...cuerpo });
    const ingreso = (await post({ tipo: 'CI', total: 900, tipoImputacion: 'custodia' })).body;
    const pago1 = (await post({ tipo: 'CE', total: 100, tipoImputacion: 'custodia' })).body;
    const pago2 = (await post({ tipo: 'CE', total: 250, tipoImputacion: 'custodia' })).body;
    const url = `/api/tesoreria/conciliacion/${cuenta}`;
    const extracto = [{ fecha: '2026-12-20', descripcion: 'CONSIGNACION', valor: 900 }, { fecha: '2026-12-21', descripcion: 'PAGO PROVEEDORES', valor: -350 }, { fecha: '2026-12-21', descripcion: 'CUOTA MANEJO', valor: -12 }, { fecha: '2026-12-21', descripcion: 'CUOTA MANEJO', valor: -12 }];
    expect((await como(adminCookie, 'post', `${url}/extracto`).send({ movimientos: extracto })).body).toMatchObject({ nuevos: 4, repetidos: 0 });
    expect((await como(adminCookie, 'post', `${url}/extracto`).send({ movimientos: extracto })).body).toMatchObject({ nuevos: 0, repetidos: 4 });
    expect((await como(adminCookie, 'post', `${url}/extracto`).send({ movimientos: [{ fecha: 'ayer', valor: 5 }] })).status).toBe(400);
    expect((await como(adminCookie, 'post', '/api/tesoreria/conciliacion/1105/extracto').send({ movimientos: extracto })).status).toBe(404);

    let e = (await como(adminCookie, 'get', url)).body;
    expect(e).toMatchObject({ paso: 'imputar', cargosSinImputar: 2, saldoExtracto: 526, saldoLibros: 550 });
    const mov = (texto) => e.movimientos.find((m) => m.descripcion === texto).id;
    expect((await como(adminCookie, 'post', `${url}/conciliar`).send({ movimientos: [mov('PAGO PROVEEDORES')], documentos: [pago1.id] })).status).toBe(400);
    const hecha = await como(adminCookie, 'post', `${url}/conciliar`).send({ movimientos: [mov('PAGO PROVEEDORES')], documentos: [pago1.id, pago2.id] });
    expect(hecha.status).toBe(201);
    expect((await como(adminCookie, 'post', `${url}/conciliar`).send({ movimientos: [mov('CONSIGNACION')], documentos: [ingreso.id] })).status).toBe(201);
    expect((await como(adminCookie, 'post', `${url}/conciliar`).send({ movimientos: [mov('CONSIGNACION')], documentos: [ingreso.id] })).status).toBe(400);

    e = (await como(adminCookie, 'get', url)).body;
    expect(e.movimientos).toHaveLength(2);
    expect(e.documentos).toHaveLength(0);
    expect(e.hechas).toHaveLength(2);
    // Las ventanas generales, como en Qoda: conciliaciones hechas de todas las cuentas y control de cargue por mes.
    const hechas = (await como(adminCookie, 'get', '/api/tesoreria/conciliaciones')).body.filter((g) => g.cuenta === cuenta);
    expect(hechas.map((g) => [g.movimientos, g.documentos, g.valor])).toEqual([[1, 2, -350], [1, 1, 900]]);
    const cargue = (await como(adminCookie, 'get', '/api/tesoreria/conciliaciones/cargue')).body.filter((f) => f.cuenta === cuenta);
    expect(cargue).toMatchObject([{ mes: '2026-12', movimientos: 4, conciliados: 2, neto: 526, nombre: `Conciliar ${stamp}` }]);
    // Con rango de fechas solo quedan los pendientes de esos días, del más viejo al más nuevo.
    expect((await como(adminCookie, 'get', `${url}?desde=2026-12-22`)).body.movimientos).toHaveLength(0);
    expect((await como(adminCookie, 'post', `${url}/eliminar-mes`).send({ mes: '2026-12' })).status).toBe(400);
    expect((await como(adminCookie, 'post', `/api/tesoreria/conciliaciones/${hecha.body.id}/deshacer`)).status).toBe(201);
    e = (await como(adminCookie, 'get', url)).body;
    expect(e.movimientos).toHaveLength(3);
    expect(e.documentos.map((d) => d.valor).sort()).toEqual([-100, -250].sort());
  });
  it('un extracto con las sumas del banco se rechaza completo si no cuadra, y los cargos se imputan por regla', async () => {
    const cuenta = (await como(adminCookie, 'post', '/api/tesoreria/cuentas').send({ nombre: `Cargos ${stamp}` })).body.codigo;
    const url = `/api/tesoreria/conciliacion/${cuenta}`;
    const post = (datos) => como(adminCookie, 'post', '/api/tesoreria/documentos').send({ fecha: '2026-12-10', terceroId: cliente.id, cuentaCaja: cuenta, ...datos });
    const ingreso = (await post({ tipo: 'CI', total: 5000, tipoImputacion: 'custodia' })).body;
    const movimientos = [
      { fecha: '2026-12-10', descripcion: 'CONSIGNACION', valor: 5000, saldo: 6000 },
      { fecha: '2026-12-11', descripcion: 'IMPTO GOBIERNO 4X1000', valor: -20, saldo: 5980 },
      { fecha: '2026-12-11', descripcion: 'CUOTA MANEJO', valor: -30, saldo: 5950 },
      { fecha: '2026-12-11', descripcion: 'ABONO INTERESES AHORROS', valor: 4, saldo: 5954 },
      { fecha: '2026-12-12', descripcion: 'PAGO A PROVEEDOR', valor: -400, saldo: 5554 }
    ];
    const cabecera = { saldoAnterior: 1000, totalAbonos: 5004, totalCargos: 450, saldoActual: 5554 };
    // Falta un renglón: las sumas del banco lo delatan y no se carga nada.
    const incompleto = await como(adminCookie, 'post', `${url}/extracto`).send({ movimientos: movimientos.slice(0, 4), cabecera });
    expect(incompleto.status).toBe(400);
    expect((await como(adminCookie, 'get', url)).body.paso).toBe('cargar');
    const cargado = await como(adminCookie, 'post', `${url}/extracto`).send({ movimientos, cabecera });
    expect(cargado.body.nuevos).toBe(5);
    expect(cargado.body.pruebas.every((p) => p.ok)).toBe(true);

    const cargos = (await como(adminCookie, 'get', `${url}/cargos`)).body;
    expect(Object.fromEntries(cargos.conceptos.map((c) => [c.descripcion, c.sugerida]))).toEqual({ 'IMPTO GOBIERNO 4X1000': '5305', 'CUOTA MANEJO': '5305', 'ABONO INTERESES AHORROS': '4210', CONSIGNACION: '', 'PAGO A PROVEEDOR': '' });
    expect((await como(adminCookie, 'post', `${url}/cargos`).send({ reglas: [{ descripcion: 'CUOTA MANEJO', cuenta }] })).status).toBe(400);
    const antesDe = await saldos();
    const imputado = await como(adminCookie, 'post', `${url}/cargos`).send({ reglas: cargos.conceptos.filter((c) => c.sugerida).map((c) => ({ descripcion: c.descripcion, cuenta: c.sugerida })) });
    expect(imputado.body).toEqual({ movimientos: 3, comprobantes: 2 });
    const despues = await saldos();
    expect(despues['5305'] - antesDe['5305']).toBeCloseTo(50);
    expect(despues['4210'] - antesDe['4210']).toBeCloseTo(4);
    expect(despues[cuenta] - antesDe[cuenta]).toBeCloseTo(-46);
    // Repetir no duplica: ya no queda nada que imputar con esas reglas.
    expect((await como(adminCookie, 'post', `${url}/cargos`).send({ reglas: [{ descripcion: 'CUOTA MANEJO', cuenta: '5305' }] })).body).toEqual({ movimientos: 0, comprobantes: 0 });

    // Tablero al corte: el banco tiene un pago que el sistema no, y el sistema arrancó sin el saldo de apertura.
    let t = (await como(adminCookie, 'get', `${url}/tablero?hasta=2026-12-31`)).body;
    expect(t).toMatchObject({ saldoBanco: 5554, saldoSistema: 4954, diferencia: -600, aperturaBanco: 1000, aperturaSistema: 0, diferenciaApertura: -1000, soloBanco: { cantidad: 2, valor: 4600 }, soloSistema: { cantidad: 1, valor: 5000 }, explicada: -600, sinExplicar: 0, cuadra: false });
    const e = (await como(adminCookie, 'get', url)).body;
    await como(adminCookie, 'post', `${url}/conciliar`).send({ movimientos: [e.movimientos.find((m) => m.descripcion === 'CONSIGNACION').id], documentos: [ingreso.id] });
    t = (await como(adminCookie, 'get', `${url}/tablero?hasta=2026-12-11`)).body;
    expect(t).toMatchObject({ saldoBanco: 5954, saldoSistema: 4954, soloBanco: { cantidad: 0, valor: 0 }, soloSistema: { cantidad: 0, valor: 0 }, explicada: -1000, sinExplicar: 0 });
  });

  it('cuentas en negativo: agrupa por tramos los días en que una cuenta queda bajo cero', async () => {
    const cuenta = (await como(adminCookie, 'post', '/api/tesoreria/cuentas').send({ nombre: `Descubierto ${stamp}` })).body.codigo;
    const post = (datos) => como(adminCookie, 'post', '/api/tesoreria/documentos').send({ terceroId: cliente.id, cuentaCaja: cuenta, tipoImputacion: 'custodia', ...datos });
    await post({ tipo: 'CE', fecha: '2026-03-02', total: 300 });
    await post({ tipo: 'CE', fecha: '2026-03-05', total: 200 });
    await post({ tipo: 'CI', fecha: '2026-03-09', total: 900 });
    await post({ tipo: 'CE', fecha: '2026-04-01', total: 1000 });
    const { tramos } = (await como(adminCookie, 'get', '/api/tesoreria/cuentas-en-negativo')).body;
    expect(tramos.filter((t) => t.codigo === cuenta).sort((a, b) => (a.desde < b.desde ? -1 : 1))).toMatchObject([
      { desde: '2026-03-02', hasta: '2026-03-09', peor: -500, peorFecha: '2026-03-05', abierto: false },
      { desde: '2026-04-01', peor: -600, abierto: true }
    ]);
  });

  it('cierre de mes: integridad, autonomía al corte, resultados, edades, mercado y verificación cruzada', async () => {
    const cierre = (await como(adminCookie, 'get', '/api/tesoreria/informes/cierre-mes?mes=2026-12')).body;
    expect(cierre).toMatchObject({ mes: '2026-12', corte: '2026-12-31', mesAnt: '2026-11', fiscalIni: '2026-11' });
    expect(cierre.mesesDisponibles).toHaveLength(12);
    expect(cierre.integridad).toMatchObject({ descuadrados: 0, idsDup: 0 });
    const a = cierre.autonomia;
    expect(a.disponible).toBeCloseTo(a.caja - a.restas.reduce((s, r) => s + r.valor, 0));
    expect(a.restas.map((r) => r.et)).toEqual(['Dinero de terceros en custodia', 'Garantías por devolver', 'Cuentas por pagar']);
    for (const k of ['mes', 'anterior', 'acumulado']) expect(cierre.er[k].resultado).toBeCloseTo(cierre.er[k].contribucion - cierre.er[k].administracion - cierre.er[k].comisiones + cierre.er[k].financiero);
    expect(cierre.cobertura.length).toBeLessThanOrEqual(13);
    expect(cierre.mercado.serie.map((s) => s.mes)).toHaveLength(12);
    expect(cierre.mercado.serie[11].mes).toBe('2026-12');
    expect(cierre.conciliacion.map((c) => c.cuenta)).toEqual(['111003', '111004', '111005', '1105']);
    for (const c of [...cierre.cxc.clientes, ...cierre.cxp.proveedores]) expect(c.b.reduce((s, v) => s + v, 0)).toBeCloseTo(c.total, 0);
    // Las identidades contables cuadran siempre; mercado y cartera dependen de que cada venta tenga su orden.
    expect(cierre.verificacion).toHaveLength(32);
    expect(cierre.verificacion.filter((v) => !v.ok && !['Mercado', 'Cartera'].includes(v.sec))).toEqual([]);
    expect((await como(adminCookie, 'get', '/api/tesoreria/informes/cierre-mes?mes=2026-13')).status).toBe(400);
  });

  it('trae los datos de Qoda tal como están, une cada orden a su cotización y se puede repetir', async () => {
    const ss = 900000 + Math.floor(Math.random() * 90000);
    const f = (dia) => `2026-05-${dia}T05:00:00.000Z`;
    // Una ficha borrada sigue ocupando su NIT aunque las consultas normales no la muestren.
    const nitBorrado = `88${Date.now()}`;
    await prisma.client.create({ data: { razon_social: `Ficha borrada ${stamp}`, nit_id: nitBorrado, deletedAt: new Date() } });
    const archivo = { ok: true, data: {
      terceros: [
        { ID: 1, NitCC: `77${Date.now()}`, RazonSocial: `CLIENTE QODA ${stamp}`, EsCliente: true, EsProveedor: false, EsVendedor: false, EsComunidad: false, ComisionPct: '', Telefono: '', Correo: '', Activo: true },
        { ID: 2, NitCC: '', RazonSocial: `PROVEEDOR QODA ${stamp}`, EsCliente: false, EsProveedor: true, EsVendedor: false, EsComunidad: false, ComisionPct: '', Telefono: '', Correo: '', Activo: true },
        { ID: 3, NitCC: nitBorrado, RazonSocial: `TERCERO CON NIT DE BORRADO ${stamp}`, EsCliente: false, EsProveedor: true, EsVendedor: false, EsComunidad: false, ComisionPct: '', Telefono: '', Correo: '', Activo: true }
      ],
      cuentasPuc: [{ Codigo: 5905, Nombre: 'Gastos diversos', Naturaleza: 'debito', PadreID: '', Activa: false }],
      ordenesServicio: [
        { ID: 10, SS: ss, ClienteID: 1, VendedorID: '', Evento: 'EVENTO HISTORICO', Estado: 'Cerrado', FechaEvento: f('20'), FechaSolicitud: f('01'), TipoCobro: 'F', Anulado: false },
        { ID: 11, SS: ss, ClienteID: 1, VendedorID: '', Evento: 'COPIA ANULADA', Estado: 'Contratado', FechaEvento: f('20'), FechaSolicitud: f('01'), TipoCobro: 'F', Anulado: true },
        { ID: 12, SS: ss + 1, ClienteID: 1, VendedorID: '', Evento: 'ANULADA SOLA', Estado: 'Cerrado', FechaEvento: f('20'), FechaSolicitud: f('01'), TipoCobro: 'R', Anulado: true }
      ],
      documentos: [
        { ID: 'a', Tipo: 'FV', Numero: 1516, OrdenServicioID: 10, TerceroID: 1, Fecha: f('21'), Subtotal: 1000, IVA: 190, Retencion: 0, Total: 1190, Detalle: '', Estado: 'vigente', TipoImputacion: '', AnticipoRef: '', CuentaCaja: '', MotivoAnulacion: '' },
        { ID: 'b', Tipo: 'CI', Numero: '', OrdenServicioID: 10, TerceroID: 1, Fecha: f('25'), Subtotal: 1190, IVA: 0, Retencion: 0, Total: 1190, Detalle: 'Recaudo', Estado: 'vigente', TipoImputacion: '', AnticipoRef: '', CuentaCaja: '', MotivoAnulacion: '' },
        { ID: 'c', Tipo: 'FC', Numero: 'FC-00768', OrdenServicioID: 10, TerceroID: 2, Fecha: f('22'), Subtotal: 400, IVA: 0, Retencion: 0, Total: 400, Detalle: 'Transporte', Estado: 'anulado', TipoImputacion: 'proyecto', AnticipoRef: '', CuentaCaja: '', MotivoAnulacion: 'Duplicada' },
        { ID: 'd', Tipo: 'FV', Numero: 1517, OrdenServicioID: 11, TerceroID: 1, Fecha: f('21'), Subtotal: 460, IVA: 0, Retencion: 0, Total: 460, Detalle: '', Estado: 'vigente', TipoImputacion: '', AnticipoRef: '', CuentaCaja: '', MotivoAnulacion: '' }
      ],
      lineasAsiento: [
        { ID: 1, DocumentoID: 'a', CuentaPUC: 1305, TerceroID: 1, Debito: 1190, Credito: 0, Fecha: f('21'), Descripcion: 'FV — CxC', SS: ss },
        { ID: 2, DocumentoID: 'a', CuentaPUC: 4135, TerceroID: '', Debito: 0, Credito: 1000, Fecha: f('21'), Descripcion: 'FV — Ingreso', SS: ss },
        { ID: 3, DocumentoID: 'a', CuentaPUC: 2408, TerceroID: '', Debito: 0, Credito: 190, Fecha: f('21'), Descripcion: 'FV — IVA', SS: ss },
        { ID: 4, DocumentoID: 'b', CuentaPUC: 111003, TerceroID: '', Debito: 1190, Credito: 0, Fecha: f('25'), Descripcion: 'CI — Banco', SS: ss },
        { ID: 5, DocumentoID: 'b', CuentaPUC: 1305, TerceroID: 1, Debito: 0, Credito: 1190, Fecha: f('25'), Descripcion: 'CI — CxC', SS: ss },
        { ID: 6, DocumentoID: 'c', CuentaPUC: 6135, TerceroID: '', Debito: 400, Credito: 0, Fecha: f('22'), Descripcion: 'FC — Costo', SS: ss },
        { ID: 7, DocumentoID: 'c', CuentaPUC: 2335, TerceroID: 2, Debito: 0, Credito: 400, Fecha: f('22'), Descripcion: 'FC — CxP', SS: ss },
        { ID: 8, DocumentoID: 'd', CuentaPUC: 1305, TerceroID: 1, Debito: 460, Credito: 0, Fecha: f('21'), Descripcion: 'FV — CxC', SS: ss },
        { ID: 9, DocumentoID: 'd', CuentaPUC: 4135, TerceroID: '', Debito: 0, Credito: 460, Fecha: f('21'), Descripcion: 'FV — Ingreso', SS: ss }
      ],
      movBanco: [
        { ID: 'm1', Cuenta: 111003, Fecha: f('25'), Descripcion: 'CONSIGNACION', Valor: 1190, SaldoBanco: 2190, Archivo: '2026-05.xlsx', Estado: 'conciliado', DocumentoID: 'b' },
        { ID: 'm2', Cuenta: 111003, Fecha: f('26'), Descripcion: 'CUOTA MANEJO', Valor: -30, SaldoBanco: 2160, Archivo: '2026-05.xlsx', Estado: 'pendiente', DocumentoID: '' }
      ],
      conciliaciones: [{ ID: 'c1', GrupoID: 'g1', Cuenta: 111003, MovBancoID: 'm1', DocumentoID: 'b', Fecha: f('27') }]
    } };
    const url = '/api/tesoreria/importar-qoda';
    expect((await como(consultorCookie, 'post', url).send(archivo)).status).toBe(403);
    expect((await como(adminCookie, 'post', url).send({ data: {} })).status).toBe(400);
    // Con documentos registrados directamente aquí no se reemplaza nada.
    const negado = await como(adminCookie, 'post', url).send(archivo);
    expect(negado.status).toBe(400);
    expect(negado.body.error).toMatch(/registrados directamente/);

    await prisma.documentoContable.deleteMany({});
    // Los identificadores de Qoda de este archivo de prueba se repiten entre corridas.
    await prisma.client.updateMany({ where: { qodaId: { not: null } }, data: { qodaId: null } });
    const primera = await como(adminCookie, 'post', url).send(archivo);
    expect(primera.status).toBe(201);
    expect(primera.body).toMatchObject({ terceros: 3, tercerosNuevos: 3, ordenes: 1, ordenesEnlazadas: 0, ordenesHistoricas: 1, documentos: 4, anulados: 2, lineas: 9, movimientosBanco: 2, conciliaciones: 1, comprobacion: { coincide: true, debitosCargados: 2380 } });
    expect(primera.body.avisos.join(' ')).toMatch(/orden .* está anulada/);
    expect(primera.body.avisos.join(' ')).toMatch(/lo tenía una ficha borrada/);

    const evento = await prisma.quotation.findUnique({ where: { consecutivo: ss }, include: { client: true } });
    expect(evento).toMatchObject({ nombre_evento: 'EVENTO HISTORICO', tesoreriaCerrada: true, numeroFactura: '1516', vlrNeto: 1000, vlrTotal: 1190 });
    expect(evento.archivedAt).not.toBeNull();
    expect(evento.evento_inicio.toISOString()).toBe('2026-05-20T05:00:00.000Z');
    const docs = await prisma.documentoContable.findMany({ where: { origen: 'qoda' }, orderBy: { origenId: 'asc' }, include: { lineas: true } });
    expect(docs.map((d) => [d.tipo, d.numeroExterno, d.fecha.toISOString().slice(0, 10), d.anulado, d.quotationId === evento.id, d.cuentaCaja])).toEqual([
      ['FV', '1516', '2026-05-21', false, true, null], ['CI', null, '2026-05-25', false, true, '111003'], ['FC', 'FC-00768', '2026-05-22', true, true, null], ['FV', '1517', '2026-05-21', true, false, null]
    ]);
    // En Qoda el documento de una orden anulada no cuenta en ningún saldo: aquí queda anulado.
    expect(docs[3]).toMatchObject({ ordenRef: String(ss), quotationId: null, anulado: true, motivoAnulacion: 'Orden anulada en Qoda' });
    // Una orden anulada con número propio llega como orden anulada; la copia anulada de una orden viva queda sin consecutivo, con su número aparte.
    expect(primera.body.ordenesAnuladas).toBe(2);
    expect(await prisma.quotation.findFirst({ where: { tesoreriaSS: ss }, select: { nombre_evento: true, tesoreriaAnulada: true, consecutivo: true } })).toEqual({ nombre_evento: 'COPIA ANULADA', tesoreriaAnulada: true, consecutivo: null });
    expect(await prisma.quotation.findUnique({ where: { consecutivo: ss + 1 }, select: { nombre_evento: true, tesoreriaAnulada: true, tesoreriaCerrada: true } })).toEqual({ nombre_evento: 'ANULADA SOLA', tesoreriaAnulada: true, tesoreriaCerrada: true });
    expect((await prisma.quotation.findUnique({ where: { consecutivo: ss }, select: { tesoreriaAnulada: true } })).tesoreriaAnulada).toBe(false);
    expect(docs[3].lineas.every((l) => l.quotationId === null)).toBe(true);
    // La venta de la orden anulada no entra al evento ni a los resultados.
    const fila = (await como(adminCookie, 'get', '/api/tesoreria/eventos')).body.filas.find((x) => x.consecutivo === ss && !x.anulada);
    expect((await como(adminCookie, 'get', '/api/tesoreria/eventos')).body.filas.filter((x) => x.anulada && [ss, ss + 1].includes(x.consecutivo))).toHaveLength(2);
    expect(fila).toMatchObject({ ingreso: 1000, costo: 0, cartera: 0, estado: 'CERRADO' });
    const resultados = (await como(adminCookie, 'get', '/api/tesoreria/informes/resultados?vista=mensual&anio=2026')).body;
    const ventasMayo = ['Ventas Factura (F)', 'Ventas Remisión (R)'].reduce((t, c) => t + resultados.filas.find((x) => x.concepto === c).valores[4], 0);
    expect(ventasMayo).toBe(1000);
    // Las filas y los años del estado de resultados de Qoda.
    expect(resultados.filas.map((x) => x.concepto)).toEqual(expect.arrayContaining(['= Utilidad antes de retiros', '(−) Gastos diversos - retiros', '= Resultado del ejercicio']));
    expect(resultados.anios).toContain(2026);
    expect((await como(adminCookie, 'get', '/api/tesoreria/informes/resultados?vista=anual&anio=2026')).body.periodos).toEqual(['2025', '2026']);
    const conc = (await como(adminCookie, 'get', '/api/tesoreria/conciliacion/111003')).body;
    expect(conc.movimientos.map((m) => m.descripcion)).toEqual(['CUOTA MANEJO']);
    expect(conc.hechas).toHaveLength(1);

    // Repetir la carga no duplica terceros, eventos ni documentos.
    const segunda = await como(adminCookie, 'post', url).send(archivo);
    expect(segunda.body).toMatchObject({ tercerosNuevos: 0, ordenesEnlazadas: 1, ordenesHistoricas: 0, documentos: 4 });
    expect(await prisma.documentoContable.count()).toBe(4);
    expect(await prisma.client.count({ where: { razon_social: `CLIENTE QODA ${stamp}` } })).toBe(1);
    const visto = await como(adminCookie, 'get', `/api/tesoreria/documentos/${(await prisma.documentoContable.findFirst({ where: { numeroExterno: '1516' } })).id}`);
    expect(visto.body.lineas).toHaveLength(3);
    expect((await prisma.client.findFirst({ where: { razon_social: `TERCERO CON NIT DE BORRADO ${stamp}` } })).nit_id).toBe(nitBorrado);

    // Qoda manda: una cotización aprobada sin número, del mismo cliente y día, es esa orden; y el mes y el cobro son los de Qoda.
    const dia = new Date('2026-05-21T15:00:00.000Z');
    const suelta = await prisma.quotation.create({ data: { nombre_evento: 'Cotización sin número', tipo_evento: 'Feria', montaje_inicio: dia, montaje_fin: dia, evento_inicio: dia, evento_fin: dia, desmontaje_inicio: dia, desmontaje_fin: dia, ubicacion: 'x', estado: 'APROBADA', vlrNeto: 1000, vlrTotal: 1000, clientId: evento.client.id } });
    const sinMovimiento = await prisma.quotation.create({ data: { nombre_evento: 'Aprobada que no está en Qoda', tipo_evento: 'Feria', montaje_inicio: dia, montaje_fin: dia, evento_inicio: new Date('2026-07-21T15:00:00.000Z'), evento_fin: dia, desmontaje_inicio: dia, desmontaje_fin: dia, ubicacion: 'x', estado: 'APROBADA', vlrNeto: 1, vlrTotal: 1, clientId: evento.client.id } });
    const tercera = await como(adminCookie, 'post', url).send(archivo);
    expect(tercera.body).toMatchObject({ ordenesEnlazadas: 1, ordenesHistoricas: 0, documentos: 4 });
    expect(tercera.body.avisos.join(' ')).toMatch(/quedó unida a la cotización "Cotización sin número"/);
    expect(await prisma.quotation.findUnique({ where: { id: evento.id } })).toBeNull();
    const unida = await prisma.quotation.findUnique({ where: { id: suelta.id } });
    expect(unida).toMatchObject({ consecutivo: ss, tesoreriaTipoCobro: 'F', tesoreriaCerrada: true });
    expect(unida.tesoreriaFecha.toISOString()).toBe('2026-05-20T05:00:00.000Z');
    const lista = (await como(adminCookie, 'get', '/api/tesoreria/eventos')).body;
    expect(lista.filas.find((x) => x.id === suelta.id)).toMatchObject({ enTesoreria: true, tipoCobro: 'F', ingreso: 1000 });
    // Una aprobada con su número ya es una orden contratada aunque no tenga documentos; sin número todavía no.
    const conNumero = await prisma.quotation.create({ data: { nombre_evento: `Aprobada con número ${stamp}`, tipo_evento: 'Feria', montaje_inicio: dia, montaje_fin: dia, evento_inicio: dia, evento_fin: dia, desmontaje_inicio: dia, desmontaje_fin: dia, ubicacion: 'x', estado: 'APROBADA', vlrNeto: 1, vlrTotal: 1, clientId: unida.clientId, consecutivo: 700000 + Math.floor(Math.random() * 90000) } });
    const otraVez = (await como(adminCookie, 'get', '/api/tesoreria/eventos')).body;
    expect(otraVez.filas.find((x) => x.id === conNumero.id)).toMatchObject({ enTesoreria: true, sinDocumentos: true, estado: 'CONTRATADO', ingreso: 0 });
    expect(otraVez.totales.eventos).toBe(lista.totales.eventos + 1);
    expect(lista.filas.find((x) => x.id === sinMovimiento.id)).toMatchObject({ enTesoreria: false, sinDocumentos: true });
    expect(lista.totales.eventos).toBe(lista.filas.filter((x) => x.enTesoreria).length);
    const conVenta = lista.filas.find((x) => x.ingreso > 0 && x.propio);
    expect(conVenta.propio).toEqual(expect.objectContaining({ ingreso: expect.any(Number), costo: expect.any(Number), gastos: expect.any(Number), garantias: expect.any(Number) }));
    expect(conVenta.propio.ingreso).toBeGreaterThan(0);
    expect(lista.totales.porAbrir).toBeGreaterThanOrEqual(1);
  });

  it('una orden se crea y se anula desde tesorería, con o sin sus documentos, y se puede reactivar', async () => {
    const eventos = async () => (await como(adminCookie, 'get', '/api/tesoreria/eventos')).body;
    const ultimo = (await prisma.$queryRaw`SELECT MAX("consecutivo")::int AS n FROM "Quotation"`)[0].n || 2340;
    expect((await como(adminCookie, 'post', '/api/tesoreria/eventos').send({ evento: 'Sin cliente', fechaEvento: '2026-12-20' })).status).toBe(400);
    expect((await como(adminCookie, 'post', '/api/tesoreria/eventos').send({ clienteId: cliente.id, evento: 'Sin fecha' })).status).toBe(400);
    const creada = await como(adminCookie, 'post', '/api/tesoreria/eventos').send({ clienteId: cliente.id, evento: `Boda ${stamp}`, fechaEvento: '2026-12-20', fechaSolicitud: '2026-12-01', tipoCobro: 'R' });
    expect(creada.status).toBe(201);
    // Otras pruebas crean cotizaciones a la vez: basta con que tome un número nuevo, mayor al último visto.
    expect(creada.body.evento.tipoCobro).toBe('R');
    const numero = creada.body.evento.consecutivo;
    expect(numero).toBeGreaterThan(ultimo);
    const id = creada.body.evento.id;
    expect((await como(adminCookie, 'post', '/api/tesoreria/eventos').send({ clienteId: cliente.id, evento: 'Repetida', fechaEvento: '2026-12-20', consecutivo: numero })).body.error).toMatch(/Ya existe/);

    const fv = (await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'FV', fecha: '2026-12-20', terceroId: cliente.id, quotationId: id, subtotal: 1000 })).body;
    const antesDeAnular = await eventos();
    expect(antesDeAnular.filas.find((f) => f.id === id)).toMatchObject({ anulada: false, ingreso: 1000 });

    // Sin anular los documentos: la factura sigue en su orden pero no cuenta en ningún saldo mientras la orden esté anulada, como en Qoda.
    expect((await como(adminCookie, 'post', `/api/tesoreria/eventos/${id}/anular`).send({ cascada: false })).status).toBe(201);
    let despues = await eventos();
    expect(despues.filas.find((f) => f.id === id)).toMatchObject({ anulada: true, ingreso: 0 });
    expect(despues.totales.eventos).toBe(antesDeAnular.totales.eventos - 1);
    expect(await prisma.documentoContable.findUnique({ where: { id: fv.id }, select: { anulado: true, quotationId: true, ordenRef: true, motivoAnulacion: true } })).toEqual({ anulado: true, quotationId: id, ordenRef: null, motivoAnulacion: 'Su orden está anulada' });
    expect((await como(adminCookie, 'post', `/api/tesoreria/eventos/${id}/anular`).send({})).status).toBe(400);

    expect((await como(adminCookie, 'post', `/api/tesoreria/eventos/${id}/reactivar`).send({})).status).toBe(201);
    despues = await eventos();
    expect(despues.filas.find((f) => f.id === id)).toMatchObject({ anulada: false, ingreso: 1000 });
    expect((await prisma.documentoContable.findUnique({ where: { id: fv.id } })).anulado).toBe(false);

    // Con sus documentos: se anulan con la orden y vuelven con ella.
    expect((await como(adminCookie, 'post', `/api/tesoreria/eventos/${id}/anular`).send({ cascada: true })).body.documentos).toBe(1);
    expect((await prisma.documentoContable.findUnique({ where: { id: fv.id } })).anulado).toBe(true);
    expect((await como(adminCookie, 'post', `/api/tesoreria/eventos/${id}/reactivar`).send({ cascada: true })).body.documentos).toBe(1);
    expect(await prisma.documentoContable.findUnique({ where: { id: fv.id }, select: { anulado: true, quotationId: true } })).toEqual({ anulado: false, quotationId: id });
  });

  it('el evento en tesorería: resumen de su plata, y vendedor, fechas y cobro que se corrigen sin tocar la cotización', async () => {
    const dia = new Date('2026-08-10T15:00:00.000Z');
    const q = await prisma.quotation.create({ data: { nombre_evento: 'Evento con detalle', tipo_evento: 'Feria', montaje_inicio: dia, montaje_fin: dia, evento_inicio: dia, evento_fin: dia, desmontaje_inicio: dia, desmontaje_fin: dia, ubicacion: 'x', estado: 'APROBADA', vlrNeto: 1000, vlrTotal: 1190, clientId: cliente.id, consecutivo: 700000 + Math.floor(Math.random() * 90000) } });
    const nuevo = (cuerpo) => como(adminCookie, 'post', '/api/tesoreria/documentos').send({ fecha: '2026-08-11', quotationId: q.id, ...cuerpo });
    expect((await nuevo({ tipo: 'FV', terceroId: cliente.id, subtotal: 1000 })).status).toBe(201);
    expect((await nuevo({ tipo: 'CI', terceroId: cliente.id, total: 500, cuentaCaja: banco })).status).toBe(201);
    expect((await nuevo({ tipo: 'FC', terceroId: cliente.id, subtotal: 300, tipoImputacion: 'proyecto' })).status).toBe(201);
    expect((await nuevo({ tipo: 'FC', terceroId: cliente.id, subtotal: 50, tipoImputacion: 'comision' })).status).toBe(201);
    expect((await nuevo({ tipo: 'FC', terceroId: cliente.id, subtotal: 200, tipoImputacion: 'inversion' })).status).toBe(201);
    // La orden trae lo que sale al evento según su mesa de trabajo, sin costos.
    expect((await como(adminCookie, 'get', `/api/tesoreria/eventos/${q.id}`)).body.remision).toMatchObject({ existe: false, renglones: 0 });
    await prisma.planningStep.create({ data: { quotationId: q.id, materiales: [{ category: 'EQUIPAMIENTO', nombre: 'Silla', cantidad: 10, costo: 999 }, { category: 'TRANSPORTE', nombre: 'Camión', cantidad: 1 }] } });
    const conRemision = (await como(adminCookie, 'get', `/api/tesoreria/eventos/${q.id}`)).body.remision;
    expect(conRemision).toMatchObject({ existe: true, renglones: 2, unidades: 11 });
    expect((await como(adminCookie, 'get', `/api/tesoreria/eventos/${q.id}`)).body.evento.historica).toBe(false);
    expect(JSON.stringify(conRemision)).not.toContain('999');

    const url = `/api/tesoreria/eventos/${q.id}`;
    const detalle = (await como(adminCookie, 'get', url)).body;
    expect(detalle.evento).toMatchObject({ nombre: 'Evento con detalle', tipoCobro: 'F', estado: 'EN PRODUCCIÓN', vendedor: '' });
    expect(detalle.resumen).toMatchObject({ facturado: 1000, cartera: 500, costos: 300, porPagar: 550, resultado: 700, comision: 50, inversion: 200, despuesDeInversion: 500 });
    expect(detalle.documentos).toHaveLength(5);

    // Solo un tercero marcado como vendedor puede quedar de vendedor.
    expect((await como(adminCookie, 'put', url).send({ vendedorId: cliente.id })).status).toBe(400);
    const vendedor = await como(adminCookie, 'post', '/api/tesoreria/terceros').send({ razon_social: `Vendedora ${stamp}`, nit_id: `55${Date.now()}`, esVendedor: true, comisionPct: 5, telefono: '300', email: `vend-${stamp}@prueba.test` });
    expect(vendedor.status).toBe(201);
    expect((await como(adminCookie, 'post', '/api/tesoreria/terceros').send({ razon_social: 'Otro', nit_id: vendedor.body.nit_id, esProveedor: true })).body.error).toMatch(/ya lo tiene/);
    expect((await como(adminCookie, 'post', '/api/tesoreria/terceros').send({ razon_social: 'Sin papel' })).status).toBe(400);
    const cambiado = await como(adminCookie, 'put', url).send({ vendedorId: vendedor.body.id, fechaEvento: '2026-09-02', fechaSolicitud: '2026-07-30', tipoCobro: 'R' });
    expect(cambiado.body.evento).toMatchObject({ vendedor: `Vendedora ${stamp}`, comisionPct: 5, tipoCobro: 'R' });
    expect(cambiado.body.evento.fechaEvento).toBe('2026-09-02T05:00:00.000Z');
    expect((await prisma.quotation.findUnique({ where: { id: q.id } })).evento_inicio.toISOString()).toBe(dia.toISOString());
    const fila = (await como(adminCookie, 'get', '/api/tesoreria/eventos')).body.filas.find((x) => x.id === q.id);
    expect(fila).toMatchObject({ vendedor: `Vendedora ${stamp}`, fechaSolicitud: '2026-07-30T05:00:00.000Z', tipoCobro: 'R' });

    // La cartera se puede ver solo de lo remisionado o solo de lo facturado, según el evento.
    const deEste = async (cobro) => (await como(adminCookie, 'get', `/api/tesoreria/cartera/cobrar${cobro ? `?cobro=${cobro}` : ''}`)).body.filas.find((x) => x.terceroId === cliente.id)?.total || 0;
    const [todo, soloR, soloF] = [await deEste(''), await deEste('R'), await deEste('F')];
    expect(soloR).toBeGreaterThanOrEqual(500);
    expect(todo).toBeGreaterThanOrEqual(soloR);
    expect(soloF).toBeLessThan(todo);

    const inactivo = await como(adminCookie, 'put', `/api/tesoreria/terceros/${vendedor.body.id}`).send({ activo: false, comisionPct: 7 });
    expect(inactivo.body).toMatchObject({ activoTesoreria: false, comisionPct: 7 });
  });

  it('cruce de cuentas: compensa lo que debe un cliente en una orden con lo que se le debe en otra, sin pasarse de ningún saldo', async () => {
    const ambos = await prisma.client.create({ data: { razon_social: `Cliente y proveedor ${stamp}`, esProveedor: true } });
    const [a, b] = await prisma.quotation.findMany({ where: { consecutivo: { not: null }, tesoreriaAnulada: false }, take: 2, select: { id: true, consecutivo: true } });
    const doc = (cuerpo) => como(adminCookie, 'post', '/api/tesoreria/documentos').send({ fecha: '2026-04-01', terceroId: ambos.id, ...cuerpo });
    expect((await doc({ tipo: 'FV', quotationId: a.id, subtotal: 500, tipoCobro: 'R' })).status).toBe(201);
    expect((await doc({ tipo: 'FC', tipoImputacion: 'proyecto', quotationId: b.id, subtotal: 300, total: 300, detalle: 'Alquiler' })).status).toBe(201);
    // Cada factura de compra toma su consecutivo propio, como en Qoda.
    expect((await prisma.documentoContable.findFirst({ where: { tipo: 'FC', terceroId: ambos.id } })).consecutivoExterno).toMatch(/^FC-\d{5}$/);
    const ruta = `/api/tesoreria/cxc/${ambos.id}/cruce`;
    const antes = (await como(adminCookie, 'get', ruta)).body;
    expect(antes).toMatchObject({ totalCxC: 500, totalCxP: 300, cxc: [{ id: a.id, saldo: 500 }], cxp: [{ id: b.id, saldo: 300 }] });
    const cruzar = (cuerpo) => como(adminCookie, 'post', ruta).send({ ordenCxC: a.id, ordenCxP: b.id, fecha: '2026-04-30', ...cuerpo });
    expect((await cruzar({ monto: 0 })).body.error).toBe('El monto debe ser mayor que 0');
    expect((await cruzar({ monto: 301 })).body.error).toMatch(/excede el CxP de la SS/);
    expect((await cruzar({ monto: 100, ordenCxC: b.id })).body.error).toBe('Órdenes no válidas');
    const hecho = await cruzar({ monto: 300, detalle: 'Acuerdo de abril' });
    expect(hecho.status).toBe(201);
    expect(hecho.body.detalle).toBe(`Cruce CxC SS ${String(a.consecutivo).padStart(6, '0')} ↔ CxP SS ${String(b.consecutivo).padStart(6, '0')} — Acuerdo de abril`);
    const lineas = await prisma.lineaAsiento.findMany({ where: { documentoId: hecho.body.id }, orderBy: { cuenta: 'asc' }, select: { cuenta: true, debito: true, credito: true, quotationId: true } });
    expect(lineas).toEqual([{ cuenta: '1305', debito: 0, credito: 300, quotationId: a.id }, { cuenta: '2335', debito: 300, credito: 0, quotationId: b.id }]);
    expect((await como(adminCookie, 'get', ruta)).body).toMatchObject({ totalCxC: 200, totalCxP: 0, cxp: [] });
    // El cruce se ve desde las dos órdenes, cada una con su efecto y su contraparte.
    const deA = (await como(adminCookie, 'get', `/api/tesoreria/eventos/${a.id}`)).body.ventanas.cruces.find((c) => c.id === hecho.body.id);
    const deB = (await como(adminCookie, 'get', `/api/tesoreria/eventos/${b.id}`)).body.ventanas.cruces.find((c) => c.id === hecho.body.id);
    expect(deA).toMatchObject({ efecto: 'Reduce CxC', contraparte: String(b.consecutivo).padStart(6, '0') });
    expect(deB).toMatchObject({ efecto: 'Reduce CxP', contraparte: String(a.consecutivo).padStart(6, '0') });
  });

  it('cuentas por pagar de un proveedor: paga dos órdenes con un solo egreso ligado a cada factura', async () => {
    const proveedor = await prisma.client.create({ data: { razon_social: `Proveedor CxP ${stamp}`, esProveedor: true } });
    // Órdenes propias de esta corrida y vigentes: otras pruebas crean y anulan órdenes al mismo tiempo en la misma base.
    const ordenes = await prisma.quotation.findMany({
      where: { consecutivo: { not: null }, tesoreriaAnulada: false, tesoreriaCerrada: false, nombre_evento: { contains: stamp } },
      orderBy: { consecutivo: 'asc' }, take: 2, select: { id: true }
    });
    expect(ordenes).toHaveLength(2);
    const facturas = [];
    for (const [i, o] of ordenes.entries()) {
      const r = await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'FC', tipoImputacion: 'proyecto', fecha: '2026-03-01', terceroId: proveedor.id, quotationId: o.id, subtotal: 100 * (i + 1), total: 100 * (i + 1), detalle: 'Logísticos' });
      expect(r.status).toBe(201);
      facturas.push(r.body);
    }
    const antes = (await como(adminCookie, 'get', `/api/tesoreria/cxp/${proveedor.id}`)).body;
    expect(antes.total).toBe(300);
    expect(antes.grupos.map((g) => g.pendiente).sort()).toEqual([100, 200]);
    const egreso = await como(adminCookie, 'post', '/api/tesoreria/cxp/pagar').send({ terceroId: proveedor.id, cuentaCaja: banco, fecha: '2026-03-05', numero: '9001', detalle: 'Pago de facturas', items: antes.grupos.map((g) => ({ quotationId: g.quotationId, monto: g.pendiente, etiqueta: `SS ${g.consecutivo}`, desglose: g.facturas.filter((f) => f.pendiente).map((f) => ({ facturaId: f.id, monto: f.pendiente, etiqueta: 'FC' })) })) });
    expect(egreso.status).toBe(201);
    expect(egreso.body.total).toBe(300);
    expect(egreso.body.numeroExterno).toBe('9001');
    expect(egreso.body.lineas.filter((l) => l.cuenta === '2335').map((l) => l.pagaDocumentoId).sort()).toEqual(facturas.map((f) => f.id).sort());
    const despues = (await como(adminCookie, 'get', `/api/tesoreria/cxp/${proveedor.id}`)).body;
    expect(despues.total).toBe(0);
    expect(despues.grupos).toEqual([]);
    // Un egreso suelto que nace de una factura queda ligado a ella.
    const otra = (await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'FC', tipoImputacion: 'proyecto', fecha: '2026-03-06', terceroId: proveedor.id, quotationId: ordenes[0].id, subtotal: 50, total: 50 })).body;
    const pago = (await como(adminCookie, 'post', '/api/tesoreria/documentos').send({ tipo: 'CE', tipoImputacion: 'proveedor', fecha: '2026-03-07', terceroId: proveedor.id, quotationId: ordenes[0].id, cuentaCaja: banco, total: 50, numeroExterno: '9002', pagaDocumentoId: otra.id })).body;
    expect(pago.lineas.find((l) => l.cuenta === '2335').pagaDocumentoId).toBe(otra.id);
  });
});
