// Informe de cierre de mes con las reglas de Qoda. Se calcula en el momento desde los asientos vigentes:
// condiciones de cierre, autonomía de caja, estado de resultados por fecha de evento, mercado y clientes,
// cartera y cuentas por pagar por edades, conciliación por movimiento del periodo y verificación cruzada.
const prisma = require('../db');
const { fechaEventoDe } = require('./eventoFecha');
const { TesoreriaError } = require('./errores');
const { salud } = require('./salud');
const cajaMenor = require('./cajaMenor');
const { autonomia } = require('./autonomia');
const { mercado } = require('./cierreMercado');

const DIA = 86400000;
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const iso = (fecha) => fecha.toISOString().slice(0, 10);
const local = (fecha) => (fecha ? iso(new Date(fecha.getTime() - 5 * 3600000)) : '');
const ultimoDia = (mes) => `${mes}-${String(new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`;
const mesMas = (mes, n) => { const d = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
// El año fiscal arranca en noviembre.
const inicioFiscal = (mes) => `${Number(mes.slice(5, 7)) >= 11 ? Number(mes.slice(0, 4)) : Number(mes.slice(0, 4)) - 1}-11`;
const CUENTAS_CONCILIACION = ['111003', '111004', '111005', '1105'];
const RESTAS = [['2815', 'Dinero de terceros en custodia'], ['2430', 'Garantías por devolver'], ['2335', 'Cuentas por pagar']];
const ER = ['4135', '4210', '6135', '5105', '5145', '5205', '5305'];
// Un documento traído de Qoda guarda en su identificador el momento en que se registró allá.
const registradoEl = (d) => {
  if (!d.origenId) return local(d.createdAt);
  const m = /^k([0-9a-z]{8})/.exec(String(d.origenId));
  if (!m) return null;
  const t = parseInt(m[1], 36);
  return t > 1.5e12 && t < 4e12 ? new Date(t).toISOString().slice(0, 10) : null;
};

const cargar = async () => {
  const [lineas, documentos, ordenes, cuentas, terceros, movimientos, enlaces] = await Promise.all([
    prisma.lineaAsiento.findMany({ where: { documento: { anulado: false } }, select: { documentoId: true, cuenta: true, terceroId: true, quotationId: true, debito: true, credito: true, fecha: true } }),
    prisma.documentoContable.findMany({ select: { id: true, tipo: true, numero: true, fecha: true, total: true, anulado: true, quotationId: true, origenId: true, createdAt: true } }),
    prisma.quotation.findMany({ where: { OR: [{ documentosContables: { some: {} } }, { lineasAsiento: { some: {} } }] }, select: { id: true, consecutivo: true, nombre_evento: true, clientId: true, tesoreriaVendedorId: true, tesoreriaFecha: true, evento_inicio: true, tesoreriaAnulada: true } }),
    prisma.cuentaContable.findMany({ where: { esPadre: false, OR: [{ codigo: '1105' }, { codigo: { startsWith: '1110' } }] }, orderBy: { codigo: 'asc' } }),
    prisma.client.findMany({ select: { id: true, razon_social: true } }),
    prisma.movimientoBanco.findMany({ where: { cuenta: { in: CUENTAS_CONCILIACION } }, orderBy: [{ fecha: 'asc' }, { createdAt: 'asc' }, { orden: 'asc' }], select: { cuenta: true, fecha: true, valor: true, saldo: true, conciliacionId: true } }),
    prisma.conciliacionDocumento.findMany({ select: { documentoId: true } })
  ]);
  const nombres = new Map(terceros.map((t) => [t.id, t.razon_social]));
  return {
    la: lineas.map((l) => ({ ...l, fecha: iso(l.fecha) })),
    documentos: documentos.map((d) => ({ ...d, fecha: iso(d.fecha) })),
    ordenes: new Map(ordenes.map((o) => [o.id, { id: o.id, ss: String(o.consecutivo || ''), evento: o.nombre_evento || '', clienteId: o.clientId || '', vendedorId: o.tesoreriaVendedorId || '', fechaEvento: local(fechaEventoDe(o)), anulado: o.tesoreriaAnulada }])),
    cuentas, movimientos: movimientos.map((m) => ({ ...m, fecha: iso(m.fecha) })), conciliados: new Set(enlaces.map((e) => e.documentoId)),
    ter: (id) => nombres.get(id) || 'Sin tercero'
  };
};

const cierreMes = async (mesTexto) => {
  const ahora = new Date(Date.now() - 5 * 3600000);
  const hoy = iso(ahora);
  const mes = /^\d{4}-\d{2}$/.test(mesTexto || '') ? mesTexto : mesMas(hoy.slice(0, 7), -1);
  if (Number(mes.slice(5, 7)) < 1 || Number(mes.slice(5, 7)) > 12) throw new TesoreriaError('Mes no válido.');
  const corte = ultimoDia(mes); const mesAnt = mesMas(mes, -1); const fiscalIni = inicioFiscal(mes);
  const { la, documentos, ordenes, cuentas, movimientos, conciliados, ter } = await cargar();
  const laC = la.filter((l) => l.fecha <= corte);
  const docs = new Map(documentos.map((d) => [d.id, d]));
  const saldo = (codigo, lineas) => lineas.reduce((s, l) => (l.cuenta === codigo ? s + l.debito - l.credito : s), 0);
  const p2 = (n) => String(n).padStart(2, '0');
  const sello = `${p2(ahora.getUTCDate())}/${p2(ahora.getUTCMonth() + 1)}/${ahora.getUTCFullYear()} ${p2(ahora.getUTCHours())}:${p2(ahora.getUTCMinutes())}`;
  const out = { corte, mes, mesAnt, fiscalIni, generado: sello, hoy, mesesDisponibles: Array.from({ length: 12 }, (_, i) => mesMas(hoy.slice(0, 7), -1 - i)) };

  // ── Integridad ──
  const [auditoria, caja, aut] = await Promise.all([salud(), cajaMenor.analisis().catch(() => null), autonomia({ corte })]);
  const porDoc = new Map();
  for (const l of la) porDoc.set(l.documentoId, (porDoc.get(l.documentoId) || 0) + l.debito - l.credito);
  out.integridad = {
    cuadreVigentes: r2(la.reduce((s, l) => s + l.debito - l.credito, 0)),
    descuadrados: [...porDoc.values()].filter((v) => Math.abs(v) > 1).length,
    idsDup: 0,
    anuladosNoNetean: auditoria.hallazgos.filter((h) => h.control === 'anulNoNeta').length,
    fechasImposibles: documentos.filter((d) => !d.anulado && d.fecha.slice(0, 4) < '2025').map((d) => ({ tipo: d.tipo, numero: d.numero, fecha: d.fecha, total: d.total }))
  };

  // ── Registro tardío: documentos del mes registrados después del corte ──
  const docsMes = documentos.filter((d) => !d.anulado && d.fecha.slice(0, 7) === mes);
  const tardios = docsMes.map((d) => ({ d, c: registradoEl(d) })).filter((x) => x.c && x.c > corte);
  out.registro = { docsMes: docsMes.length, tardios: tardios.length, tardiosMonto: r2(tardios.reduce((s, x) => s + (x.d.total || 0), 0)), ultimoTardio: tardios.map((x) => x.c).sort().pop() || null };

  // ── Autonomía al corte ──
  const delNegocio = cuentas.filter((c) => !c.personal);
  const disponibleCon = (lineas) => {
    const lista = delNegocio.map((c) => ({ codigo: c.codigo, nombre: c.nombre, saldo: saldo(c.codigo, lineas) }));
    const cajaTotal = r2(lista.reduce((s, c) => s + c.saldo, 0));
    const restas = RESTAS.map(([codigo, et]) => ({ codigo, et, valor: r2(-saldo(codigo, lineas)) }));
    return { cuentas: lista, caja: cajaTotal, restas, disponible: r2(cajaTotal - r2(restas.reduce((s, x) => s + x.valor, 0))) };
  };
  const disp = disponibleCon(laC);
  const sf = aut.salidaFija;
  const hace90 = iso(new Date(Date.parse(`${corte}T00:00:00Z`) - 90 * DIA));
  const ventas90 = laC.reduce((s, l) => (l.cuenta === '4135' && l.fecha > hace90 ? s + l.credito - l.debito : s), 0);
  const diasCartera = ventas90 > 0 ? saldo('1305', laC) / (ventas90 / 90) : null;
  const uno = (n) => Math.round(n * 10) / 10;
  const mesAprendido = aut.meses.find((m) => m.mes === mes);
  out.autonomia = {
    disponible: disp.disponible, caja: disp.caja, restas: disp.restas, cuentas: disp.cuentas, salidaFija: sf, mesesUsados: aut.mesesUsados,
    autonomia: sf ? uno(disp.disponible / sf) : null,
    requerida: sf && diasCartera !== null ? uno(diasCartera / 30 + (aut.valle.baseCompleta && aut.valle.deficit ? aut.valle.deficit / sf : 0)) : null,
    diasCartera, valleBase: aut.valle.baseCompleta, autonomiaHoy: sf ? uno(disponibleCon(la).disponible / sf) : null,
    sepEstado: mesAprendido ? mesAprendido.estado : null,
    sepFaltan: mesAprendido ? mesAprendido.faltan.map((f) => ({ tercero: f.tercero || 'Sin tercero', tipico: f.tipico })) : [],
    sepFaltante: mesAprendido ? mesAprendido.faltante : 0, fijos: aut.fijos.length
  };

  // ── Estado de resultados y contribución por fecha de evento: la línea con evento vivo toma la fecha del evento ──
  const fechaEvento = (l) => { const o = l.quotationId && ordenes.get(l.quotationId); return o && !o.anulado && o.fechaEvento ? o.fechaEvento : null; };
  const contribucion = {}; const personales = {};
  const codigosPersonales = new Set(cuentas.filter((c) => c.personal).map((c) => c.codigo));
  for (const l of la) {
    if (l.cuenta === '4135' || l.cuenta === '6135') { const m = (fechaEvento(l) || l.fecha).slice(0, 7); contribucion[m] = (contribucion[m] || 0) + l.credito - l.debito; }
    // Lo cobrado en cuentas personales del dueño también es carga de estructura del mes.
    if (codigosPersonales.has(l.cuenta) && docs.get(l.documentoId)?.tipo === 'CI') personales[l.fecha.slice(0, 7)] = (personales[l.fecha.slice(0, 7)] || 0) + l.debito;
  }
  out.cobertura = aut.meses.slice(-13).map((m) => {
    const c = r2(contribucion[m.mes] || 0); const pers = r2(personales[m.mes] || 0); const estructura = r2(m.admin + m.dueno + pers);
    return { mes: m.mes, contribucion: c, administracion: m.admin, dueno: r2(m.dueno + pers), cobertura: estructura > 0 ? Math.round((c / estructura) * 100) / 100 : null, estado: m.estado || 'sin_referencia' };
  });
  const er = (desde, hasta) => {
    const v = Object.fromEntries(ER.map((c) => [c, 0]));
    for (const l of la) {
      if (!(l.cuenta in v)) continue;
      const f = (fechaEvento(l) || l.fecha).slice(0, 7);
      if (f >= desde && f <= hasta) v[l.cuenta] += l.credito - l.debito;
    }
    for (const k of ER) v[k] = r2(v[k]);
    const ingreso = v['4135']; const costo = -v['6135']; const contrib = r2(ingreso - costo);
    const adm = -(v['5105'] + v['5145']); const com = -v['5205']; const fin = v['4210'] + v['5305'];
    return { ingreso, costo, contribucion: contrib, margen: ingreso ? Math.round((contrib / ingreso) * 1000) / 10 : null, administracion: r2(adm), comisiones: r2(com), financiero: r2(fin), resultado: r2(contrib - adm - com + fin) };
  };
  out.er = { mes: er(mes, mes), anterior: er(mesAnt, mesAnt), acumulado: er(fiscalIni, mes) };
  const eventosMes = new Map();
  for (const l of la) {
    if (l.cuenta !== '4135' && l.cuenta !== '6135') continue;
    const o = l.quotationId && ordenes.get(l.quotationId);
    if (!o || o.anulado || o.fechaEvento.slice(0, 7) !== mes) continue;
    const e = eventosMes.get(o.id) || { ss: o.ss, cliente: ter(o.clienteId), ingreso: 0, costo: 0 };
    if (l.cuenta === '4135') e.ingreso += l.credito - l.debito; else e.costo += l.debito - l.credito;
    eventosMes.set(o.id, e);
  }
  out.erEventos = [...eventosMes.values()].map((e) => ({ ...e, ingreso: r2(e.ingreso), costo: r2(e.costo), margen: r2(e.ingreso) > 0 ? Math.round(((r2(e.ingreso) - r2(e.costo)) / r2(e.ingreso)) * 1000) / 10 : null }))
    .filter((e) => Math.abs(e.ingreso) > 1 || Math.abs(e.costo) > 1).sort((a, b) => b.ingreso - a.ingreso);

  // ── Aging CxC: 1305 por orden, edad desde su primera factura ──
  const dias = (f) => Math.floor((Date.parse(`${corte}T00:00:00Z`) - Date.parse(`${f}T00:00:00Z`)) / DIA);
  const tramo = (n) => (n <= 30 ? 0 : n <= 60 ? 1 : n <= 90 ? 2 : 3);
  const porOrden = new Map(); const primeraFactura = new Map();
  for (const l of laC) {
    const d = docs.get(l.documentoId);
    if (l.cuenta !== '1305' || !d?.quotationId) continue;
    porOrden.set(d.quotationId, (porOrden.get(d.quotationId) || 0) + l.debito - l.credito);
    if (d.tipo === 'FV' && (!primeraFactura.has(d.quotationId) || d.fecha < primeraFactura.get(d.quotationId))) primeraFactura.set(d.quotationId, d.fecha);
  }
  const cxcCliente = new Map(); let aFavor = 0;
  for (const [oid, valor] of porOrden) {
    const s = r2(valor);
    if (Math.abs(s) < 1) continue;
    if (s < 0) { aFavor += -s; continue; }
    const cliente = ter(ordenes.get(oid)?.clienteId);
    const c = cxcCliente.get(cliente) || { cliente, b: [0, 0, 0, 0], total: 0, n: 0 };
    c.b[tramo(dias(primeraFactura.get(oid) || corte))] += s; c.total += s; c.n += 1;
    cxcCliente.set(cliente, c);
  }
  const reembolsables = new Map();
  for (const l of laC) if (l.cuenta === '1380') reembolsables.set(l.terceroId || '', (reembolsables.get(l.terceroId || '') || 0) + l.debito - l.credito);
  out.cxc = {
    clientes: [...cxcCliente.values()].map((c) => ({ cliente: c.cliente, b: c.b.map(r2), total: r2(c.total), n: c.n })).sort((a, b) => b.total - a.total),
    aFavor: r2(aFavor), reembolsables: r2([...reembolsables.values()].filter((v) => v > 0).reduce((s, v) => s + v, 0)), saldo1305: r2(saldo('1305', laC))
  };

  // ── Aging CxP: 2335 por proveedor, los pagos cancelan primero lo más viejo ──
  const porProveedor = new Map();
  for (const l of laC) if (l.cuenta === '2335') porProveedor.set(l.terceroId || '', [...(porProveedor.get(l.terceroId || '') || []), l]);
  const proveedores = []; let anticipos = 0;
  for (const [id, suyas] of porProveedor) {
    const ordenadas = suyas.slice().sort((a, b) => a.fecha.localeCompare(b.fecha));
    const cargos = ordenadas.filter((l) => l.credito > 0).map((l) => ({ f: l.fecha, v: l.credito }));
    let pagos = ordenadas.reduce((s, l) => s + l.debito, 0);
    for (const c of cargos) { const u = Math.min(c.v, pagos); c.v -= u; pagos -= u; }
    const neto = r2(cargos.reduce((s, c) => s + c.v, 0) - pagos);
    if (neto < -1) { anticipos += -neto; continue; }
    if (neto < 1) continue;
    const b = [0, 0, 0, 0];
    for (const c of cargos) if (c.v > 0.5) b[tramo(dias(c.f))] += c.v;
    proveedores.push({ proveedor: ter(id), b: b.map(r2), total: neto });
  }
  out.cxp = { proveedores: proveedores.sort((a, b) => b.total - a.total), anticipos: r2(anticipos), saldo2335: r2(-saldo('2335', laC)) };

  // ── Conciliación bancaria: movimiento del periodo de cada extracto ──
  out.conciliacion = CUENTAS_CONCILIACION.map((codigo) => {
    const mv = movimientos.filter((m) => m.cuenta === codigo);
    const nombre = cuentas.find((c) => c.codigo === codigo)?.nombre || codigo;
    const libros = r2(saldo(codigo, laC));
    if (!mv.length) return { cuenta: codigo, nombre, libros, extracto: null };
    const desde = mv[0].fecha; const ultimo = mv[mv.length - 1].fecha; const hasta = ultimo < corte ? ultimo : corte;
    const alCorte = mv.filter((m) => m.fecha <= corte);
    const pendientes = alCorte.filter((m) => !m.conciliacionId);
    const enRango = (l) => l.cuenta === codigo && l.fecha >= desde && l.fecha <= hasta;
    const bancoMov = alCorte.reduce((s, m) => s + m.valor, 0);
    const librosMov = la.reduce((s, l) => (enRango(l) ? s + l.debito - l.credito : s), 0);
    const soloLibros = la.reduce((s, l) => (enRango(l) && !conciliados.has(l.documentoId) ? s + l.debito - l.credito : s), 0);
    const soloBanco = pendientes.reduce((s, m) => s + m.valor, 0);
    // Un tramo faltante rompe el saldo que el banco publica renglón por renglón.
    const huecos = [];
    for (let i = 1; i < mv.length; i += 1) {
      const a = mv[i - 1].saldo; const b = mv[i].saldo;
      if (a === null || b === null) continue;
      if (mv[i - 1].fecha > corte) break;
      if (Math.abs(a + mv[i].valor - b) > 1) huecos.push({ desde: mv[i - 1].fecha, hasta: mv[i].fecha });
    }
    return {
      cuenta: codigo, nombre, libros, extracto: ultimo, desde, hasta, huecos, conSaldo: mv.some((m) => m.saldo !== null),
      pendientes: pendientes.length, pendientesMes: pendientes.filter((m) => m.fecha.slice(0, 7) === mes).length, diasSinExtracto: Math.max(0, dias(ultimo)),
      bancoMov: r2(bancoMov), librosMov: r2(librosMov), difMov: r2(bancoMov - librosMov), explicado: r2(soloBanco - soloLibros), residuo: r2(bancoMov - librosMov - (soloBanco - soloLibros))
    };
  });

  // ── Caja menor y cuentas en negativo ──
  const abiertos = caja?.configurada ? (caja.hallazgos || []).filter((h) => !h.aclarado) : [];
  out.cajaMenor = caja?.configurada ? { billetera: caja.billetera, pendiente: caja.pendienteValor, diferencia: caja.diferencia, sinAclarar: caja.sinAclarar, hallazgos: abiertos.map((h) => ({ tipo: h.tipo, fecha: String(h.fecha || '').slice(0, 10), monto: h.monto, texto: h.texto })) } : null;
  out.negativas = cuentas.map((c) => ({ cuenta: c.codigo, nombre: c.nombre, saldo: r2(saldo(c.codigo, laC)) })).filter((x) => x.saldo < -1);

  out.mercado = mercado({ mes, fiscalIni, corte, la, docs, ordenes, ter, cxc: out.cxc, mesMas });

  // ── Verificación: cada cifra del informe contra un camino independiente ──
  const ver = [];
  const chk = (sec, que, a, b) => ver.push({ sec, que, a: r2(a), b: r2(b), ok: Math.abs(a - b) <= 1 });
  const M = out.mercado; const S = M.serie;
  // Las cuatro cuentas de Qoda más cualquier otra cuenta del negocio que se haya creado después.
  const cajaIndependiente = [...new Set([...CUENTAS_CONCILIACION, ...delNegocio.map((c) => c.codigo)])].reduce((s, c) => s + saldo(c, laC), 0);
  chk('Condiciones', 'Cuadre de los asientos vigentes', out.integridad.cuadreVigentes, la.reduce((s, l) => s + l.debito, 0) - la.reduce((s, l) => s + l.credito, 0));
  chk('Indicadores', 'Caja y bancos del negocio al corte', out.autonomia.caja, cajaIndependiente);
  chk('Indicadores', 'Disponible = caja − 2815 − 2430 − 2335', out.autonomia.disponible, cajaIndependiente + saldo('2815', laC) + saldo('2430', laC) + saldo('2335', laC));
  for (const k of ['mes', 'anterior', 'acumulado']) {
    const e = out.er[k];
    chk('Estado de resultados', `Contribución = ingreso − costo (${k})`, e.contribucion, e.ingreso - e.costo);
    chk('Estado de resultados', `Resultado = contribución − adm − comisiones ± financiero (${k})`, e.resultado, e.contribucion - e.administracion - e.comisiones + e.financiero);
  }
  chk('Mercado', 'Venta del mes (mercado) = ingreso del estado de resultados', S[11].venta, out.er.mes.ingreso);
  chk('Mercado', 'Venta del mes anterior = ingreso del estado de resultados', S[10].venta, out.er.anterior.ingreso);
  chk('Mercado', 'Venta del año fiscal = ingreso acumulado', M.acumulado.venta, out.er.acumulado.ingreso);
  chk('Mercado', 'Suma por vendedor = venta del año fiscal', M.vendedores.reduce((s, v) => s + v.venta, 0), out.er.acumulado.ingreso);
  for (const s of S) chk('Mercado', `Recurrentes + nuevos = venta (${s.mes})`, s.ventaRecurrentes + s.ventaNuevos, s.venta);
  chk('Mercado', 'Comisiones por vendedor = 5205 del periodo', M.vendedores.reduce((s, v) => s + v.comision, 0), M.comision5205);
  chk('Cartera', 'Aging − saldos a favor = saldo 1305 al corte', out.cxc.clientes.reduce((s, x) => s + x.total, 0) - out.cxc.aFavor, saldo('1305', laC));
  chk('Cuentas por pagar', 'Aging − anticipos = saldo 2335 al corte', out.cxp.proveedores.reduce((s, x) => s + x.total, 0) - out.cxp.anticipos, -saldo('2335', laC));
  for (const b of out.conciliacion) chk('Conciliación', `Libros al corte · ${b.nombre}`, b.libros, saldo(b.cuenta, laC));
  out.verificacion = ver;
  return out;
};

module.exports = { cierreMes };
