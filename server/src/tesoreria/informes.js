// Informes de tesorería. Todos se calculan en el momento a partir de los asientos vigentes:
// no se guardan ni se corrigen; si algo se ve raro, se corrige el documento que lo produjo.
const prisma = require('../db');
const { redondear } = require('./asientos');
const { fechaEventoDe, eventoEntre } = require('./eventoFecha');
const { salud } = require('./salud');

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const clave = (fecha) => fecha.getUTCFullYear() * 12 + fecha.getUTCMonth();

// Periodos de un año según la vista. El año fiscal arranca el 1 de noviembre del año anterior.
const periodosDe = (vista, anio) => {
  const tramo = (inicio, meses, nombre) => ({ nombre, desde: inicio, hasta: inicio + meses - 1 });
  const enero = anio * 12;
  if (vista === 'mensual') return MESES.map((m, i) => tramo(enero + i, 1, m));
  if (vista === 'anual') return [tramo(enero - 12, 12, String(anio - 1)), tramo(enero, 12, String(anio))];
  if (vista === 'fiscal') return ['Q1 nov-ene', 'Q2 feb-abr', 'Q3 may-jul', 'Q4 ago-oct'].map((n, i) => tramo(enero - 2 + i * 3, 3, n));
  return ['T1 ene-mar', 'T2 abr-jun', 'T3 jul-sep', 'T4 oct-dic'].map((n, i) => tramo(enero + i * 3, 3, n));
};

const lineasVigentes = (where = {}) => prisma.lineaAsiento.findMany({
  where: { documento: { anulado: false }, ...where },
  select: {
    cuenta: true, debito: true, credito: true, fecha: true, terceroId: true, descripcion: true, quotationId: true,
    quotation: { select: { evento_inicio: true, tesoreriaFecha: true, tesoreriaAnulada: true } },
    documento: { select: { id: true, tipo: true, numero: true, iva: true, detalle: true, tipoImputacion: true, ordenRef: true, quotation: { select: { evento_inicio: true, tesoreriaFecha: true, tesoreriaTipoCobro: true, vlrNeto: true, vlrTotal: true } } } }
  }
});

// Años con movimiento, del más reciente al más viejo: los de los documentos y los de los eventos.
const aniosDisponibles = async () => {
  const filas = await prisma.$queryRawUnsafe(`
    SELECT DISTINCT y FROM (
      SELECT EXTRACT(YEAR FROM fecha)::int AS y FROM "DocumentoContable"
      UNION SELECT EXTRACT(YEAR FROM "tesoreriaFecha")::int FROM "Quotation" WHERE "tesoreriaFecha" IS NOT NULL
      UNION SELECT EXTRACT(YEAR FROM "tesoreriaSolicitud")::int FROM "Quotation" WHERE "tesoreriaSolicitud" IS NOT NULL
    ) t WHERE y BETWEEN 2020 AND 2100`);
  const anios = new Set(filas.map((f) => Number(f.y)));
  anios.add(new Date(Date.now() - 5 * 3600000).getUTCFullYear());
  return [...anios].sort((a, b) => b - a);
};

// Estado de resultados comparado por periodos, como el de Qoda. Una línea atribuida a un evento
// toma la fecha del evento, sea de la cuenta que sea; una línea sin evento conserva la suya.
const estadoResultados = async ({ vista = 'trimestral', anio, periodos: propios } = {}) => {
  const year = Number(anio) || new Date().getUTCFullYear();
  const periodos = propios || periodosDe(['mensual', 'trimestral', 'fiscal', 'anual'].includes(vista) ? vista : 'trimestral', year);
  const lineas = await lineasVigentes({ OR: [{ cuenta: { startsWith: '4' } }, { cuenta: { startsWith: '5' } }, { cuenta: { startsWith: '6' } }, { cuenta: '1345' }] });
  const vacio = () => periodos.map(() => 0);
  const v = { ventasF: vacio(), ventasR: vacio(), costos: vacio(), admin: vacio(), mantenimiento: vacio(), comisiones: vacio(), ingFin: vacio(), gasFin: vacio(), otros: vacio(), diversos: vacio(), retiros: vacio() };
  for (const l of lineas) {
    // Venta o costo de una orden anulada: el documento sigue vivo pero no es resultado de ningún evento.
    if ((l.cuenta === '4135' || l.cuenta === '6135') && l.documento.ordenRef && !l.documento.quotation) continue;
    const deEvento = l.quotation && !l.quotation.tesoreriaAnulada && fechaEventoDe(l.quotation);
    // La fecha del evento se lee en hora de Colombia (UTC-5).
    const fecha = deEvento ? new Date(deEvento.getTime() - 5 * 3600000) : l.fecha;
    // Los periodos pueden solaparse (el mes y su año fiscal): la línea suma en todos los que la contienen.
    const deudor = l.debito - l.credito;
    for (let i = 0; i < periodos.length; i += 1) {
      if (clave(fecha) < periodos[i].desde || clave(fecha) > periodos[i].hasta) continue;
      if (l.cuenta === '4135') {
        const q = l.documento.quotation;
        // Como Qoda: remisión solo si el evento dice R; un evento sin ese dato se lee por su IVA.
        const remision = q?.tesoreriaTipoCobro ? String(q.tesoreriaTipoCobro).toUpperCase() === 'R' : !(q ? q.vlrTotal > q.vlrNeto + 0.5 : l.documento.iva > 0);
        v[remision ? 'ventasR' : 'ventasF'][i] -= deudor;
      } else if (l.cuenta.startsWith('6')) v.costos[i] += deudor;
      else if (l.cuenta === '5105') v.admin[i] += deudor;
      else if (l.cuenta === '5145') v.mantenimiento[i] += deudor;
      else if (l.cuenta === '5205') v.comisiones[i] += deudor;
      else if (l.cuenta.startsWith('53')) v.gasFin[i] += deudor;
      else if (l.cuenta === '5905') v.diversos[i] += deudor;
      else if (l.cuenta === '1345') v.retiros[i] += deudor;
      else if (l.cuenta.startsWith('4')) v.ingFin[i] -= deudor;
      else v.otros[i] += deudor;
    }
  }
  const calc = (fn) => periodos.map((_, i) => redondear(fn(i)));
  const ingresos = calc((i) => v.ventasF[i] + v.ventasR[i]);
  const bruta = calc((i) => ingresos[i] - v.costos[i]);
  const operacional = calc((i) => bruta[i] - v.admin[i] - v.mantenimiento[i] - v.comisiones[i] - v.otros[i]);
  const antesDeRetiros = calc((i) => operacional[i] + v.ingFin[i] - v.gasFin[i]);
  const resultado = calc((i) => antesDeRetiros[i] - v.diversos[i]);
  const fila = (concepto, valores, tipo = 'detalle') => ({ concepto, valores: valores.map(redondear), tipo });
  const hayRetiros = v.retiros.some((x) => Math.abs(x) > 0.01);
  return {
    vista, anio: year, anios: await aniosDisponibles(), periodos: periodos.map((p) => p.nombre),
    filas: [
      fila('Ventas Factura (F)', v.ventasF), fila('Ventas Remisión (R)', v.ventasR),
      fila('= Ingresos operacionales', ingresos, 'total'),
      fila('(−) Costos de servicios', v.costos),
      fila('= Utilidad bruta', bruta, 'total'),
      { concepto: 'Margen bruto', valores: ingresos.map((ing, i) => (ing > 0 ? Math.round((bruta[i] / ing) * 1000) / 10 : null)), tipo: 'porcentaje' },
      fila('(−) Gastos de administración', v.admin), fila('(−) Mantenimiento y reparaciones', v.mantenimiento), fila('(−) Comisiones de ventas', v.comisiones),
      ...(v.otros.some((x) => Math.abs(x) > 0.005) ? [fila('(−) Otros gastos', v.otros)] : []),
      fila('= Utilidad operacional', operacional, 'total'),
      fila('(+) Ingresos financieros', v.ingFin), fila('(−) Gastos financieros', v.gasFin),
      fila('= Utilidad antes de retiros', antesDeRetiros, 'total'),
      fila('(−) Gastos diversos - retiros', v.diversos),
      fila('= Resultado del ejercicio', resultado, 'total'),
      ...(hayRetiros ? [fila('(−) Retiros y dividendos anticipados', v.retiros), fila('= Variación del patrimonio', calc((i) => resultado[i] - v.retiros[i]), 'total')] : [])
    ]
  };
};

const balancePrueba = async (anio) => {
  const hoy = new Date(Date.now() - 5 * 3600000);
  const year = Number(anio) || hoy.getUTCFullYear();
  const corte = year === hoy.getUTCFullYear() ? hoy.toISOString().slice(0, 10) : `${year}-12-31`;
  const [cuentas, sumas] = await Promise.all([
    prisma.cuentaContable.findMany({ select: { codigo: true, nombre: true, naturaleza: true } }),
    prisma.lineaAsiento.groupBy({ by: ['cuenta'], where: { documento: { anulado: false }, fecha: { lte: new Date(`${corte}T00:00:00Z`) } }, _sum: { debito: true, credito: true } })
  ]);
  const catalogo = new Map(cuentas.map((c) => [c.codigo, c]));
  const filas = sumas.sort((x, y) => (x.cuenta < y.cuenta ? -1 : 1)).map((s) => {
    const c = catalogo.get(s.cuenta);
    const debito = redondear(s._sum.debito || 0);
    const credito = redondear(s._sum.credito || 0);
    return { codigo: s.cuenta, nombre: c ? c.nombre : '(FUERA DEL PUC)', naturaleza: c?.naturaleza || 'DEBITO', debito, credito, saldo: redondear(c?.naturaleza === 'CREDITO' ? credito - debito : debito - credito) };
  });
  const debitos = redondear(filas.reduce((s, f) => s + f.debito, 0));
  const creditos = redondear(filas.reduce((s, f) => s + f.credito, 0));
  return { anio: year, anios: await aniosDisponibles(), corte, filas, debitos, creditos, diferencia: redondear(debitos - creditos) };
};

// Retiros del dueño como los arma Qoda: el neto de la cuenta 1345 de cada documento, por fecha.
// Si el documento acredita una cuenta personal es un depósito allá; si no, un giro a un tercero.
const retiros = async () => {
  const [docs, personales] = await Promise.all([
    prisma.documentoContable.findMany({
      where: { anulado: false, lineas: { some: { cuenta: '1345' } } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, tipo: true, numeroExterno: true, detalle: true, tipoImputacion: true, tercero: { select: { razon_social: true } }, lineas: { orderBy: { orden: 'asc' }, select: { cuenta: true, debito: true, credito: true, fecha: true } } }
    }),
    prisma.cuentaContable.findMany({ where: { personal: true }, select: { codigo: true, nombre: true } })
  ]);
  const nombrePersonal = new Map(personales.map((c) => [c.codigo, c.nombre]));
  const movimientos = [];
  for (const d of docs) {
    let personal = '';
    const neto = new Map();
    for (const l of d.lineas) {
      if (nombrePersonal.has(l.cuenta) && l.credito > 0.01) personal = l.cuenta;
      if (l.cuenta !== '1345') continue;
      const f = l.fecha.toISOString().slice(0, 10);
      neto.set(f, (neto.get(f) || 0) + l.debito - l.credito);
    }
    for (const [fecha, bruto] of neto) {
      const valor = redondear(bruto);
      if (Math.abs(valor) < 0.01) continue;
      movimientos.push({
        documentoId: d.id, fecha, tipo: personal ? 'Depósito en cuenta personal' : 'Giro a tercero contra dividendo',
        beneficiario: personal ? '' : (d.tercero?.razon_social || '—'),
        fuente: personal ? nombrePersonal.get(personal) : `${d.tipo}${d.numeroExterno ? ` ${d.numeroExterno}` : ''}`,
        detalle: String(d.detalle || '').replace(/\s*\n\s*/g, ' / '),
        revisar: valor < 0 || (d.tipo === 'FC' && Boolean(d.tipoImputacion) && d.tipoImputacion !== 'dividendo'), valor
      });
    }
  }
  return { anios: await aniosDisponibles(), movimientos, total: redondear(movimientos.reduce((s, m) => s + m.valor, 0)) };
};

// Auditoría de los asientos: busca cosas rotas, no interpreta cifras. Sin hallazgos es lo normal.
// Los controles de salud contable, con el semáforo de cada uno. Los que la base de datos ya impide por
// construcción se muestran en verde con su explicación: siguen en la lista para que se sepa que se miran.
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

module.exports = { aniosDisponibles, cuentasEnNegativo, cxpSemana, estadoResultados, balancePrueba, retiros, salud, periodosDe };
