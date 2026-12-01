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
    await como(adminCookie, 'post', `/api/tesoreria/documentos/${factura.id}/anular`).send({ motivo: 'Prueba' });
    expect((await como(adminCookie, 'put', `/api/tesoreria/documentos/${factura.id}`).send({ fecha: '2026-12-07', subtotal: 1, total: 1 })).status).toBe(400);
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

    // Cierre: con cobro F exige el número de factura; cartera y deuda pendientes se declaran.
    const cierre = (cuerpo) => como(adminCookie, 'post', `/api/tesoreria/eventos/${cotizacion.id}/cerrar`).send(cuerpo);
    const chequeo = (await como(adminCookie, 'get', `/api/tesoreria/eventos/${cotizacion.id}/cierre`)).body;
    expect(chequeo.puntos.map((p) => [p.clave, p.ok])).toEqual([['factura', true], ['numero', false], ['costos', true], ['cartera', false], ['deuda', false]]);
    expect((await cierre({})).status).toBe(400);
    expect((await cierre({ numeroFactura: 'FE-101' })).status).toBe(400);
    expect((await cierre({ confirmaciones: { cartera: true, deuda: true } })).status).toBe(201);
    const cerrado = (await como(adminCookie, 'get', '/api/tesoreria/eventos')).body.filas.find((f) => f.id === cotizacion.id);
    expect(cerrado).toMatchObject({ estado: 'CERRADO', numeroFactura: 'FE-101', cartera: 1190 });
    expect((await como(adminCookie, 'post', `/api/tesoreria/eventos/${cotizacion.id}/reabrir`)).status).toBe(201);
    expect((await como(adminCookie, 'post', `/api/tesoreria/eventos/${cotizacion.id}/reabrir`)).status).toBe(400);

    await post({ tipo: 'GAR', total: 500, cuentaCaja: banco });
    const depositos = (await como(adminCookie, 'get', '/api/tesoreria/depositos')).body;
    expect(depositos.find((d) => d.terceroId === tercero.id)).toMatchObject({ garantias: 500, custodia: 0, total: 500 });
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
    expect(retiros.grupos.find((g) => g.beneficiario === `Retiro ${stamp}`)).toMatchObject({ tipo: 'Giro a tercero contra dividendo', total: 90 });

    // 2026-12-08 es martes: el costo del evento de ese día entra en la semana del lunes 7.
    const semana = (await como(adminCookie, 'get', '/api/tesoreria/informes/cxp-semana?lunes=2026-12-09')).body;
    expect(semana).toMatchObject({ lunes: '2026-12-07', domingo: '2026-12-13' });
    const bloque = semana.bloques.find((b) => b.nombre === `Evento ${stamp}`);
    expect(bloque).toMatchObject({ causado: 300, pagado: 0, saldo: 300 });
    expect(bloque.cargos[0].ss).toMatch(/^9\d{5}$/);
    expect(semana.sinCerrar.some((e) => e.evento === `Evento ${stamp}`)).toBe(true);

    const salud = (await como(adminCookie, 'get', '/api/tesoreria/informes/salud')).body;
    expect(salud.cuadra).toBe(true);
    expect(salud.hallazgos.filter((h) => h.gravedad === 'alta')).toEqual([]);
  });

  it('caja menor: fondo, gastos del ciclo, tope, solicitud de reembolso y reposición', async () => {
    const fondo = (await como(adminCookie, 'post', '/api/tesoreria/cuentas').send({ nombre: `Fondo ${stamp}` })).body.codigo;
    await prisma.cuentaContable.updateMany({ where: { codigo: { not: fondo } }, data: { cajaMenor: require('@prisma/client').Prisma.DbNull } });
    await prisma.cuentaContable.update({ where: { codigo: fondo }, data: { cajaMenor: { fondoAutorizado: 1000, fechaConstitucion: '2026-12-10', topeGastoIndividual: 200, reposicionDias: 10, reposicionPctEjecutado: 0.7 } } });
    const tercero = await prisma.client.create({ data: { razon_social: `Mensajero ${stamp}` } });
    const post = (cuerpo) => como(adminCookie, 'post', '/api/tesoreria/documentos').send(cuerpo);
    await post({ tipo: 'CI', fecha: '2026-12-10', terceroId: tercero.id, total: 5000, cuentaCaja: banco, tipoImputacion: 'custodia' });
    await post({ tipo: 'TR', fecha: '2026-12-10', total: 1000, cuentaCaja: banco, cuentaDestino: fondo });
    await post({ tipo: 'CE', fecha: '2026-12-11', terceroId: tercero.id, total: 150, cuentaCaja: fondo, tipoImputacion: 'reembolsable' });
    const grande = (await post({ tipo: 'CE', fecha: '2026-12-12', terceroId: tercero.id, total: 600, cuentaCaja: fondo, tipoImputacion: 'reembolsable' })).body;

    let a = (await como(adminCookie, 'get', '/api/tesoreria/caja-menor')).body;
    expect(a).toMatchObject({ configurada: true, fondoAutorizado: 1000, billetera: 250, pendienteReembolso: 750, diferencia: 0 });
    expect(a.hallazgos.map((h) => h.clave)).toEqual([`tope:${grande.id}`]);
    expect(a.avisos.join(' ')).toMatch(/75 %/);

    expect((await como(adminCookie, 'post', '/api/tesoreria/caja-menor/aclaraciones').send({ clave: `tope:${grande.id}`, texto: 'Compra urgente autorizada' })).status).toBe(201);
    expect((await como(adminCookie, 'post', '/api/tesoreria/caja-menor/aclaraciones').send({ clave: 'inventada', texto: 'x' })).status).toBe(404);
    const solicitud = await como(adminCookie, 'post', '/api/tesoreria/caja-menor/solicitudes');
    expect(solicitud.status).toBe(201);
    expect(solicitud.body.total).toBe(750);
    expect((await como(adminCookie, 'post', '/api/tesoreria/caja-menor/solicitudes')).status).toBe(400);

    const hoy = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
    await post({ tipo: 'TR', fecha: hoy > '2026-12-11' ? hoy : '2026-12-11', total: 750, cuentaCaja: banco, cuentaDestino: fondo });
    a = (await como(adminCookie, 'get', '/api/tesoreria/caja-menor')).body;
    expect(a).toMatchObject({ billetera: 1000, pendienteReembolso: 0, sinAclarar: 0 });
    expect(a.solicitudes[0]).toMatchObject({ estado: 'REEMBOLSADA', total: 750 });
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
    expect((await como(adminCookie, 'post', `${url}/extracto`).send({ movimientos: extracto })).body).toEqual({ nuevos: 4, repetidos: 0 });
    expect((await como(adminCookie, 'post', `${url}/extracto`).send({ movimientos: extracto })).body).toEqual({ nuevos: 0, repetidos: 4 });
    expect((await como(adminCookie, 'post', `${url}/extracto`).send({ movimientos: [{ fecha: 'ayer', valor: 5 }] })).status).toBe(400);
    expect((await como(adminCookie, 'post', '/api/tesoreria/conciliacion/1105/extracto').send({ movimientos: extracto })).status).toBe(404);

    let e = (await como(adminCookie, 'get', url)).body;
    expect(e).toMatchObject({ paso: 'conciliar', saldoExtracto: 526, saldoLibros: 550 });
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
    expect((await como(adminCookie, 'post', `${url}/eliminar-mes`).send({ mes: '2026-12' })).status).toBe(400);
    expect((await como(adminCookie, 'post', `/api/tesoreria/conciliaciones/${hecha.body.id}/deshacer`)).status).toBe(201);
    e = (await como(adminCookie, 'get', url)).body;
    expect(e.movimientos).toHaveLength(3);
    expect(e.documentos.map((d) => d.valor).sort()).toEqual([-100, -250].sort());
  });
});
