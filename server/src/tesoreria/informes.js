// Informes de tesorería. Todos se calculan en el momento a partir de los asientos vigentes:
// no se guardan ni se corrigen; si algo se ve raro, se corrige el documento que lo produjo.
const prisma = require('../db');
const { redondear } = require('./asientos');
const { fechaEventoDe, eventoEntre } = require('./eventoFecha');

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const clave = (fecha) => fecha.getUTCFullYear() * 12 + fecha.getUTCMonth();

// Periodos de un año según la vista. El año fiscal arranca el 1 de noviembre del año anterior.
const periodosDe = (vista, anio) => {
  const tramo = (inicio, meses, nombre) => ({ nombre, desde: inicio, hasta: inicio + meses - 1 });
  const enero = anio * 12;
  if (vista === 'mensual') return MESES.map((m, i) => tramo(enero + i, 1, m));
  if (vista === 'anual') return [tramo(enero, 12, String(anio))];
  if (vista === 'fiscal') return ['Q1 nov-ene', 'Q2 feb-abr', 'Q3 may-jul', 'Q4 ago-oct'].map((n, i) => tramo(enero - 2 + i * 3, 3, n));
  return ['T1 ene-mar', 'T2 abr-jun', 'T3 jul-sep', 'T4 oct-dic'].map((n, i) => tramo(enero + i * 3, 3, n));
};

const lineasVigentes = (where = {}) => prisma.lineaAsiento.findMany({
  where: { documento: { anulado: false }, ...where },
  select: {
    cuenta: true, debito: true, credito: true, fecha: true, terceroId: true, descripcion: true, quotationId: true,
    documento: { select: { id: true, tipo: true, numero: true, iva: true, detalle: true, tipoImputacion: true, ordenRef: true, quotation: { select: { evento_inicio: true, tesoreriaFecha: true, vlrNeto: true, vlrTotal: true } } } }
  }
});

// Estado de resultados comparado por periodos. El ingreso y el costo de un evento caen en el mes
// del evento, no en el de la factura; lo que no es de ningún evento va por la fecha de su documento.
const estadoResultados = async ({ vista = 'trimestral', anio, periodos: propios } = {}) => {
  const year = Number(anio) || new Date().getUTCFullYear();
  const periodos = propios || periodosDe(['mensual', 'trimestral', 'fiscal', 'anual'].includes(vista) ? vista : 'trimestral', year);
  const lineas = await lineasVigentes({ OR: [{ cuenta: { startsWith: '4' } }, { cuenta: { startsWith: '5' } }, { cuenta: { startsWith: '6' } }, { cuenta: '1345' }] });
  const vacio = () => periodos.map(() => 0);
  const v = { ventasF: vacio(), ventasR: vacio(), costos: vacio(), admin: vacio(), mantenimiento: vacio(), comisiones: vacio(), ingFin: vacio(), gasFin: vacio(), otros: vacio(), retiros: vacio() };
  for (const l of lineas) {
    // Venta o costo de una orden anulada: el documento sigue vivo pero no es resultado de ningún evento.
    if ((l.cuenta === '4135' || l.cuenta === '6135') && l.documento.ordenRef && !l.documento.quotation) continue;
    const deEvento = (l.cuenta === '4135' || l.cuenta === '6135') && fechaEventoDe(l.documento.quotation);
    // La fecha del evento se lee en hora de Colombia (UTC-5).
    const fecha = deEvento ? new Date(deEvento.getTime() - 5 * 3600000) : l.fecha;
    // Los periodos pueden solaparse (el mes y su año fiscal): la línea suma en todos los que la contienen.
    const deudor = l.debito - l.credito;
    for (let i = 0; i < periodos.length; i += 1) {
    if (clave(fecha) < periodos[i].desde || clave(fecha) > periodos[i].hasta) continue;
    if (l.cuenta === '4135') {
      const q = l.documento.quotation;
      const conIva = q ? q.vlrTotal > q.vlrNeto + 0.5 : l.documento.iva > 0;
      v[conIva ? 'ventasF' : 'ventasR'][i] -= deudor;
    } else if (l.cuenta === '6135') v.costos[i] += deudor;
    else if (l.cuenta === '5105') v.admin[i] += deudor;
    else if (l.cuenta === '5145') v.mantenimiento[i] += deudor;
    else if (l.cuenta === '5205') v.comisiones[i] += deudor;
    else if (l.cuenta === '5305') v.gasFin[i] += deudor;
    else if (l.cuenta === '1345') v.retiros[i] += deudor;
    else if (l.cuenta.startsWith('4')) v.ingFin[i] -= deudor;
    else v.otros[i] += deudor;
    }
  }
  const calc = (fn) => periodos.map((_, i) => redondear(fn(i)));
  const ingresos = calc((i) => v.ventasF[i] + v.ventasR[i]);
  const bruta = calc((i) => ingresos[i] - v.costos[i]);
  const operacional = calc((i) => bruta[i] - v.admin[i] - v.mantenimiento[i] - v.comisiones[i] - v.otros[i]);
  const resultado = calc((i) => operacional[i] + v.ingFin[i] - v.gasFin[i]);
  const fila = (concepto, valores, tipo = 'detalle') => ({ concepto, valores: valores.map(redondear), tipo });
  return {
    vista, anio: year, periodos: periodos.map((p) => p.nombre),
    filas: [
      fila('Ventas con factura (F)', v.ventasF), fila('Ventas por remisión (R)', v.ventasR),
      fila('= Ingresos operacionales', ingresos, 'total'),
      fila('(−) Costos de servicios', v.costos),
      fila('= Utilidad bruta', bruta, 'total'),
      { concepto: 'Margen bruto', valores: ingresos.map((ing, i) => (ing ? Math.round((bruta[i] / ing) * 1000) / 10 : null)), tipo: 'porcentaje' },
      fila('(−) Gastos de administración', v.admin), fila('(−) Mantenimiento y reparaciones', v.mantenimiento), fila('(−) Comisiones de ventas', v.comisiones),
      ...(v.otros.some((x) => Math.abs(x) > 0.005) ? [fila('(−) Otros gastos', v.otros)] : []),
      fila('= Utilidad operacional', operacional, 'total'),
      fila('(+) Ingresos financieros', v.ingFin), fila('(−) Gastos financieros', v.gasFin),
      fila('= Resultado del ejercicio', resultado, 'total'),
      fila('(−) Retiros y dividendos anticipados', v.retiros),
      fila('= Variación del patrimonio', calc((i) => resultado[i] - v.retiros[i]), 'total')
    ]
  };
};

// Débitos, créditos y saldo de cada cuenta con movimiento, y la comprobación de partida doble.
const balancePrueba = async () => {
  const [cuentas, sumas] = await Promise.all([
    prisma.cuentaContable.findMany({ orderBy: { codigo: 'asc' } }),
    prisma.lineaAsiento.groupBy({ by: ['cuenta'], where: { documento: { anulado: false } }, _sum: { debito: true, credito: true } })
  ]);
  const porCuenta = new Map(sumas.map((s) => [s.cuenta, s._sum]));
  const filas = cuentas.filter((c) => porCuenta.has(c.codigo)).map((c) => {
    const debito = redondear(porCuenta.get(c.codigo).debito || 0);
    const credito = redondear(porCuenta.get(c.codigo).credito || 0);
    return { codigo: c.codigo, nombre: c.nombre, naturaleza: c.naturaleza, debito, credito, saldo: redondear(c.naturaleza === 'CREDITO' ? credito - debito : debito - credito) };
  });
  const debitos = redondear(filas.reduce((s, f) => s + f.debito, 0));
  const creditos = redondear(filas.reduce((s, f) => s + f.credito, 0));
  return { filas, debitos, creditos, diferencia: redondear(debitos - creditos) };
};

// Todo lo que salió a título personal: lo que cayó en cuentas personales y lo que se giró a terceros.
const retiros = async () => {
  const lineas = await lineasVigentes({ cuenta: '1345' });
  const terceros = await prisma.client.findMany({ where: { id: { in: [...new Set(lineas.map((l) => l.terceroId).filter(Boolean))] } }, select: { id: true, razon_social: true } });
  const nombre = new Map(terceros.map((t) => [t.id, t.razon_social]));
  const grupos = new Map();
  for (const l of lineas) {
    const personal = /^Dividendo anticipado \(/.test(l.descripcion || '');
    const tipo = personal ? 'Depósito en cuenta personal' : 'Giro a tercero contra dividendo';
    const beneficiario = personal ? (l.descripcion.match(/\((.+)\)/)?.[1] || 'Cuenta personal') : (nombre.get(l.terceroId) || 'Sin beneficiario');
    const llave = `${tipo}|${beneficiario}`;
    const g = grupos.get(llave) || { tipo, beneficiario, total: 0, movimientos: [] };
    const valor = redondear(l.debito - l.credito);
    g.total = redondear(g.total + valor);
    g.movimientos.push({ fecha: l.fecha, documento: { id: l.documento.id, tipo: l.documento.tipo, numero: l.documento.numero }, detalle: l.documento.detalle, valor, revisar: valor < 0 || (l.documento.tipo === 'FC' && l.documento.tipoImputacion !== 'dividendo') });
    grupos.set(llave, g);
  }
  const lista = [...grupos.values()].sort((a, b) => b.total - a.total);
  for (const g of lista) g.movimientos.sort((a, b) => b.fecha - a.fecha);
  return { grupos: lista, total: redondear(lista.reduce((s, g) => s + g.total, 0)) };
};

// Auditoría de los asientos: busca cosas rotas, no interpreta cifras. Sin hallazgos es lo normal.
const salud = async () => {
  const lineas = await lineasVigentes();
  const porDocumento = new Map();
  const hallazgos = [];
  const hoy = new Date();
  const maxima = new Date(Date.UTC(hoy.getUTCFullYear() + 1, 11, 31));
  const minima = new Date(Date.UTC(2020, 0, 1));
  const etiqueta = (d) => `${d.tipo}-${String(d.numero).padStart(4, '0')}`;
  const vistos = new Set();
  for (const l of lineas) {
    const d = porDocumento.get(l.documento.id) || { documento: l.documento, debito: 0, credito: 0 };
    d.debito += l.debito; d.credito += l.credito;
    porDocumento.set(l.documento.id, d);
    if (l.debito > 0.005 && l.credito > 0.005) hallazgos.push({ gravedad: 'media', tipo: 'Débito y crédito juntos', documento: etiqueta(l.documento), documentoId: l.documento.id, fecha: l.fecha, detalle: `Cuenta ${l.cuenta}` });
    if ((l.fecha < minima || l.fecha > maxima) && !vistos.has(l.documento.id)) {
      vistos.add(l.documento.id);
      hallazgos.push({ gravedad: 'media', tipo: 'Fecha sospechosa', documento: etiqueta(l.documento), documentoId: l.documento.id, fecha: l.fecha, detalle: 'Fuera del rango en que opera el negocio' });
    }
  }
  let debitos = 0; let creditos = 0;
  for (const d of porDocumento.values()) {
    debitos += d.debito; creditos += d.credito;
    if (Math.abs(d.debito - d.credito) > 0.01) hallazgos.push({ gravedad: 'alta', tipo: 'Documento descuadrado', documento: etiqueta(d.documento), documentoId: d.documento.id, fecha: null, detalle: `Débitos ${redondear(d.debito)} · créditos ${redondear(d.credito)}` });
  }
  const sinLineas = await prisma.documentoContable.findMany({ where: { anulado: false, lineas: { none: {} } }, select: { id: true, tipo: true, numero: true, fecha: true } });
  for (const d of sinLineas) hallazgos.push({ gravedad: 'alta', tipo: 'Documento sin asientos', documento: etiqueta(d), documentoId: d.id, fecha: d.fecha, detalle: 'Editar y volver a guardar para generar su contabilidad' });
  const orden = { alta: 0, media: 1, baja: 2 };
  hallazgos.sort((a, b) => orden[a.gravedad] - orden[b.gravedad]);
  return { cuadra: Math.abs(debitos - creditos) <= 0.01, debitos: redondear(debitos), creditos: redondear(creditos), documentos: porDocumento.size, hallazgos };
};

const SIGLAS = { mantenimiento: 'GM', estructura: 'GA', comision: 'GC', inversion: 'INV', dividendo: 'RET', reembolsable: 'REE' };

// Lo que se le debe a cada proveedor por una semana de operación (lunes a domingo). Entra todo costo de
// un evento de esa semana, sin importar cuándo se registró la factura, más el mantenimiento de la semana.
// Lo pagado se reparte por antigüedad, porque el egreso dice a quién se pagó pero no qué factura.
const cxpSemana = async (lunesTexto) => {
  const hoy = new Date(Date.now() - 5 * 3600000);
  const base = /^\d{4}-\d{2}-\d{2}$/.test(lunesTexto || '') ? new Date(`${lunesTexto}T00:00:00Z`) : hoy;
  const lunes = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() - ((base.getUTCDay() + 6) % 7)));
  const finSemana = new Date(lunes.getTime() + 7 * 86400000);
  const enSemana = (fecha) => fecha >= lunes && fecha < finSemana;
  const lineas = await prisma.lineaAsiento.findMany({
    where: { cuenta: '2335', terceroId: { not: null }, documento: { anulado: false } },
    orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
    select: { terceroId: true, debito: true, credito: true, fecha: true, documento: { select: { id: true, tipo: true, numero: true, detalle: true, tipoImputacion: true, quotation: { select: { id: true, consecutivo: true, nombre_evento: true, evento_inicio: true, tesoreriaFecha: true, tesoreriaCerrada: true } } } } }
  });
  const porTercero = new Map();
  for (const l of lineas) {
    const t = porTercero.get(l.terceroId) || { cargos: [], pagado: 0 };
    if (l.credito > 0) t.cargos.push({ valor: l.credito, fecha: l.fecha, documento: l.documento });
    t.pagado += l.debito;
    porTercero.set(l.terceroId, t);
  }
  const terceros = await prisma.client.findMany({ where: { id: { in: [...porTercero.keys()] } }, select: { id: true, razon_social: true } });
  const nombre = new Map(terceros.map((t) => [t.id, t.razon_social]));
  const bloques = [];
  for (const [terceroId, t] of porTercero) {
    let porAplicar = t.pagado;
    const cargos = []; let arrastre = 0;
    for (const c of t.cargos) {
      const pagado = Math.min(porAplicar, c.valor);
      porAplicar -= pagado;
      const q = c.documento.quotation;
      const fechaOperacion = fechaEventoDe(q) ? new Date(fechaEventoDe(q).getTime() - 5 * 3600000) : c.fecha;
      const deLaSemana = enSemana(fechaOperacion) && (q || c.documento.tipoImputacion === 'mantenimiento');
      if (!deLaSemana) { if (fechaOperacion < lunes) arrastre += c.valor - pagado; continue; }
      cargos.push({ documentoId: c.documento.id, documento: `${c.documento.tipo}-${String(c.documento.numero).padStart(4, '0')}`, fecha: c.fecha, ss: q ? String(q.consecutivo) : SIGLAS[c.documento.tipoImputacion] || 'GA', evento: q?.nombre_evento || null, detalle: c.documento.detalle, causado: redondear(c.valor), pagado: redondear(pagado), saldo: redondear(c.valor - pagado) });
    }
    if (cargos.length) bloques.push({ terceroId, nombre: nombre.get(terceroId) || 'Tercero sin ficha', cargos, arrastre: redondear(arrastre), causado: redondear(cargos.reduce((s, c) => s + c.causado, 0)), pagado: redondear(cargos.reduce((s, c) => s + c.pagado, 0)), saldo: redondear(cargos.reduce((s, c) => s + c.saldo, 0)) });
  }
  bloques.sort((a, b) => b.saldo - a.saldo);
  const eventosSemana = await prisma.quotation.findMany({
    where: { evento_inicio: { gte: new Date(lunes.getTime() + 5 * 3600000), lt: new Date(finSemana.getTime() + 5 * 3600000) }, estado: { in: ['APROBADA', 'EJECUCION', 'CONFIRMED', 'ACCEPTED_PENDING_OC'] } },
    select: { id: true, consecutivo: true, nombre_evento: true, tesoreriaCerrada: true }
  });
  const conCosto = new Set(lineas.filter((l) => l.credito > 0 && l.documento.quotation).map((l) => l.documento.quotation.id));
  return {
    lunes: lunes.toISOString().slice(0, 10), domingo: new Date(finSemana.getTime() - 86400000).toISOString().slice(0, 10),
    bloques, total: redondear(bloques.reduce((s, b) => s + b.saldo, 0)),
    sinCerrar: eventosSemana.filter((e) => !e.tesoreriaCerrada).map((e) => ({ consecutivo: e.consecutivo, evento: e.nombre_evento })),
    sinCostos: eventosSemana.filter((e) => !conCosto.has(e.id)).map((e) => ({ consecutivo: e.consecutivo, evento: e.nombre_evento }))
  };
};

// Tramos en que una cuenta de caja o banco queda por debajo de cero. Un banco real no puede estar
// sobregirado: cada tramo señala ingresos sin registrar, o egresos con la fecha o la cuenta equivocada.
// Es un detector, no un bloqueo. Se agrupa por tramos porque un solo faltante arrastra muchos días.
const cuentasEnNegativo = async () => {
  const [cuentas, lineas] = await Promise.all([
    prisma.cuentaContable.findMany({ where: { esPadre: false, OR: [{ codigo: '1105' }, { codigo: { startsWith: '1110' } }] }, select: { codigo: true, nombre: true } }),
    prisma.lineaAsiento.findMany({ where: { documento: { anulado: false }, OR: [{ cuenta: '1105' }, { cuenta: { startsWith: '1110' } }] }, select: { cuenta: true, fecha: true, debito: true, credito: true } })
  ]);
  const tramos = [];
  for (const cuenta of cuentas) {
    const porFecha = new Map();
    for (const l of lineas) if (l.cuenta === cuenta.codigo) { const f = l.fecha.toISOString().slice(0, 10); porFecha.set(f, (porFecha.get(f) || 0) + l.debito - l.credito); }
    let saldo = 0; let tramo = null;
    for (const fecha of [...porFecha.keys()].sort()) {
      saldo = redondear(saldo + porFecha.get(fecha));
      if (saldo < -0.01) {
        if (!tramo) tramo = { codigo: cuenta.codigo, cuenta: cuenta.nombre, desde: fecha, hasta: fecha, peor: saldo, peorFecha: fecha, abierto: false };
        else { tramo.hasta = fecha; if (saldo < tramo.peor) { tramo.peor = saldo; tramo.peorFecha = fecha; } }
      } else if (tramo) { tramo.hasta = fecha; tramos.push(tramo); tramo = null; }
    }
    if (tramo) { tramo.abierto = true; tramo.saldoHoy = saldo; tramos.push(tramo); }
  }
  tramos.sort((a, b) => a.peor - b.peor);
  return { tramos };
};

module.exports = { cuentasEnNegativo, cxpSemana, estadoResultados, balancePrueba, retiros, salud, periodosDe };
