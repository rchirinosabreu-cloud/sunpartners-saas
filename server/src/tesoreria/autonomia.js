// Autonomía de caja: cuántos meses de salida fija cubre el disponible del negocio.
// La salida fija no la declara nadie: se aprende de la historia, con las mismas reglas de la tesorería anterior.
//   · Gasto fijo: un tercero en una cuenta de administración que aparece en casi todos los meses en que estuvo activo.
//     Su valor típico es la mediana mensual. Deja de esperarse tras tres meses seguidos sin aparecer.
//   · Mes completo: mes cerrado donde aparecieron los gastos fijos que se esperaban. Los incompletos no se promedian,
//     porque subestimarían la salida y la autonomía mentiría a favor.
const { redondear } = require('./asientos');
const { fechaEventoDe } = require('./eventoFecha');

const ADMINISTRACION = ['5105', '5145', '5305'];
const VENTANA_MESES = 6;
const MIN_MESES_COMPLETOS = 3;
const FRECUENCIA_FIJO = 0.75;
const MIN_MESES_FIJO = 4;
const MESES_PARA_TERMINAR = 3;
const PESO_MINIMO = 0.02;
const MATERIALIDAD = 0.05;
const ES_IMPUESTO = /\bDIAN\b|IMPUESTO|SECRETARIA DE HACIENDA|TESORERIA (DISTRITAL|MUNICIPAL)/i;

const mesDe = (fecha) => (fecha instanceof Date ? fecha.toISOString() : String(fecha || '')).slice(0, 7);
const mesMas = (mes, n = 1) => {
  const d = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const rango = (desde, hasta) => {
  const meses = [];
  for (let m = desde; m <= hasta; m = mesMas(m)) meses.push(m);
  return meses;
};
const mediana = (valores) => {
  const s = valores.slice().sort((a, b) => a - b);
  if (!s.length) return 0;
  const k = Math.floor(s.length / 2);
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
};

// lineas: { fecha, cuenta, terceroId, tercero (nombre), debito, credito, tipo, tipoImputacion } de documentos vigentes.
const aprenderGastosFijos = (lineas, ultimoCerrado) => {
  const admin = {}; const dueno = {}; const grupos = {};
  for (const l of lineas) {
    const mes = mesDe(l.fecha);
    if (!mes) continue;
    const neto = (l.debito || 0) - (l.credito || 0);
    if (ADMINISTRACION.includes(l.cuenta)) {
      // Los impuestos imputados a administración no son estructura.
      if (ES_IMPUESTO.test(l.tercero || '')) continue;
      admin[mes] = (admin[mes] || 0) + neto;
      const clave = `${l.terceroId || '—'}|${l.cuenta}`;
      const g = grupos[clave] || (grupos[clave] = { terceroId: l.terceroId || '', tercero: l.tercero || '', cuenta: l.cuenta, meses: {} });
      g.meses[mes] = (g.meses[mes] || 0) + neto;
    } else if (l.cuenta === '1345' && (l.tipo === 'DIV' || (l.tipo === 'FC' && l.tipoImputacion === 'dividendo'))) {
      // Solo lo girado al dueño desde cuentas del negocio: lo cobrado en cuentas personales nunca pasó por la caja.
      dueno[mes] = (dueno[mes] || 0) + neto;
    }
  }
  const conAdmin = Object.keys(admin).filter((m) => m <= ultimoCerrado && admin[m] > 0.01).sort();
  if (!conAdmin.length) return { fijos: [], meses: [], ultimoCerrado };
  const todos = rango(conAdmin[0], ultimoCerrado);
  const promedioAdmin = conAdmin.reduce((s, m) => s + admin[m], 0) / conAdmin.length;

  const fijos = [];
  for (const g of Object.values(grupos)) {
    const presentes = Object.keys(g.meses).filter((m) => m <= ultimoCerrado && g.meses[m] > 0.01).sort();
    if (presentes.length < MIN_MESES_FIJO) continue;
    const primero = presentes[0]; const ultimo = presentes[presentes.length - 1];
    const termino = rango(mesMas(ultimo), ultimoCerrado).length >= MESES_PARA_TERMINAR;
    const periodo = rango(primero, termino ? ultimo : ultimoCerrado);
    const frecuencia = presentes.length / periodo.length;
    if (frecuencia < FRECUENCIA_FIJO) continue;
    const tipico = mediana(presentes.map((m) => g.meses[m]));
    if (promedioAdmin > 0 && tipico < PESO_MINIMO * promedioAdmin) continue;
    fijos.push({ terceroId: g.terceroId, tercero: g.tercero, cuenta: g.cuenta, tipico: redondear(tipico), desde: primero, hasta: termino ? ultimo : null, termino, presentes, faltantes: periodo.filter((m) => !presentes.includes(m)), frecuencia });
  }
  fijos.sort((a, b) => b.tipico - a.tipico);

  const meses = todos.map((mes) => {
    const esperados = fijos.filter((f) => f.desde <= mes && (!f.hasta || mes <= f.hasta));
    const faltan = esperados.filter((f) => !f.presentes.includes(mes));
    const faltante = redondear(faltan.reduce((s, f) => s + f.tipico, 0));
    // Sin gastos fijos esperados no hay contra qué comparar; y una ausencia pequeña no invalida el mes.
    const estado = !esperados.length ? 'sin_referencia' : faltante >= MATERIALIDAD * promedioAdmin ? 'incompleto' : 'completo';
    return { mes, admin: redondear(admin[mes] || 0), dueno: redondear(dueno[mes] || 0), salida: redondear((admin[mes] || 0) + (dueno[mes] || 0)), esperados: esperados.length, faltan: faltan.map((f) => ({ tercero: f.tercero, tipico: f.tipico })), faltante, estado, completo: estado === 'completo' };
  });
  return { fijos, meses, ultimoCerrado, promedioAdmin: redondear(promedioAdmin) };
};

// Promedio de los últimos seis meses completos. Con menos de tres no hay cifra: solo disponible.
const salidaFijaMensual = (aprendido) => {
  const usados = aprendido.meses.filter((m) => m.completo).slice(-VENTANA_MESES);
  const suficiente = usados.length >= MIN_MESES_COMPLETOS;
  return {
    valor: suficiente ? redondear(usados.reduce((s, m) => s + m.salida, 0) / usados.length) : null,
    usados, suficiente,
    incompletos: aprendido.meses.slice(-12).filter((m) => m.estado === 'incompleto')
  };
};

// Impuesto recaudado que no ha salido de las cuentas del negocio. No es el saldo de la cuenta de IVA: ese incluye
// IVA facturado y todavía sin cobrar, que no está en ninguna cuenta.
// documentos: { tipo, orden, iva, total } · lineas: { tipo (del documento), orden, cuenta, debito, credito }
const impuestoRecaudado = (documentos, lineas, cuentasNegocio) => {
  const negocio = new Set(cuentasNegocio);
  const porOrden = new Map();
  for (const d of documentos) {
    if (!d.orden || (d.tipo !== 'FV' && d.tipo !== 'NC')) continue;
    const o = porOrden.get(d.orden) || { iva: 0, total: 0, cobrado: 0 };
    const signo = d.tipo === 'NC' ? -1 : 1;
    o.iva += signo * (d.iva || 0); o.total += signo * (d.total || 0);
    porOrden.set(d.orden, o);
  }
  let pagosIva = 0; let retenciones = 0;
  for (const l of lineas) {
    const neto = (l.debito || 0) - (l.credito || 0);
    if (l.tipo === 'CI' && negocio.has(l.cuenta) && l.orden && porOrden.has(l.orden)) porOrden.get(l.orden).cobrado += neto;
    if (l.tipo === 'OT' && l.cuenta === '2408') pagosIva += neto;
    if (l.cuenta === '2365') retenciones -= neto;
  }
  let ivaRecaudado = 0;
  for (const o of porOrden.values()) {
    if (o.iva <= 0.01 || o.total <= 0.01 || o.cobrado <= 0.01) continue;
    ivaRecaudado += o.iva * Math.min(1, o.cobrado / o.total);
  }
  const iva = Math.max(0, redondear(ivaRecaudado - pagosIva));
  const retenido = redondear(Math.max(0, retenciones));
  return { iva, ivaRecaudado: redondear(ivaRecaudado), pagosIva: redondear(pagosIva), retenciones: retenido, total: redondear(iva + retenido) };
};

// Lo mismo, leyendo de la base hasta una fecha de corte.
const impuestoRecaudadoAl = async (corte, cuentasNegocio) => {
  const prisma = require('../db');
  const hasta = new Date(`${corte}T00:00:00Z`);
  const orden = (x) => x.quotationId || x.ordenRef || null;
  const [documentos, lineas] = await Promise.all([
    prisma.documentoContable.findMany({ where: { anulado: false, tipo: { in: ['FV', 'NC'] }, fecha: { lte: hasta } }, select: { tipo: true, quotationId: true, ordenRef: true, iva: true, total: true } }),
    prisma.lineaAsiento.findMany({
      where: { fecha: { lte: hasta }, documento: { anulado: false }, OR: [{ cuenta: { in: ['2408', '2365'] } }, { cuenta: { in: cuentasNegocio }, documento: { anulado: false, tipo: 'CI' } }] },
      select: { cuenta: true, debito: true, credito: true, documento: { select: { tipo: true, quotationId: true, ordenRef: true } } }
    })
  ]);
  return impuestoRecaudado(
    documentos.map((d) => ({ tipo: d.tipo, orden: orden(d), iva: d.iva, total: d.total })),
    lineas.map((l) => ({ tipo: l.documento.tipo, orden: orden(l.documento), cuenta: l.cuenta, debito: l.debito, credito: l.credito })),
    cuentasNegocio
  );
};

const hoyColombia = () => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);

// Lee los asientos y arma la autonomía a una fecha de corte (por defecto, hoy).
const autonomia = async ({ corte = null, disponible = null, hoy = hoyColombia() } = {}) => {
  const prisma = require('../db');
  const hasta = corte || hoy;
  const [lineasFijas, lineasEvento, carteraSuma] = await Promise.all([
    prisma.lineaAsiento.findMany({
      where: { documento: { anulado: false }, cuenta: { in: [...ADMINISTRACION, '1345'] } },
      select: { fecha: true, cuenta: true, terceroId: true, debito: true, credito: true, tercero: { select: { razon_social: true } }, documento: { select: { tipo: true, tipoImputacion: true } } }
    }),
    prisma.lineaAsiento.findMany({
      where: { documento: { anulado: false }, cuenta: { in: ['4135', '6135'] } },
      select: { fecha: true, cuenta: true, debito: true, credito: true, quotation: { select: { tesoreriaFecha: true, evento_inicio: true } } }
    }),
    prisma.lineaAsiento.aggregate({ where: { documento: { anulado: false }, cuenta: '1305', fecha: { lte: new Date(`${hasta}T00:00:00Z`) } }, _sum: { debito: true, credito: true } })
  ]);
  const aprendido = aprenderGastosFijos(lineasFijas.map((l) => ({ fecha: l.fecha, cuenta: l.cuenta, terceroId: l.terceroId, tercero: l.tercero?.razon_social || '', debito: l.debito, credito: l.credito, tipo: l.documento.tipo, tipoImputacion: l.documento.tipoImputacion })), mesMas(hoy.slice(0, 7), -1));
  const salida = salidaFijaMensual(aprendido);

  // Rotación de cartera: lo que deben los clientes sobre la venta diaria de los últimos 90 días.
  const hace90 = new Date(Date.parse(`${hasta}T00:00:00Z`) - 90 * 86400000).toISOString().slice(0, 10);
  let ventas90 = 0; const contribucion = {};
  for (const l of lineasEvento) {
    const dia = l.fecha.toISOString().slice(0, 10);
    const valor = l.credito - l.debito;
    if (l.cuenta === '4135' && dia > hace90 && dia <= hasta) ventas90 += valor;
    // La contribución de cada mes va por fecha del evento, como el estado de resultados.
    const evento = fechaEventoDe(l.quotation);
    const mes = evento ? new Date(evento.getTime() - 5 * 3600000).toISOString().slice(0, 7) : dia.slice(0, 7);
    contribucion[mes] = (contribucion[mes] || 0) + valor;
  }
  const cartera = redondear((carteraSuma._sum.debito || 0) - (carteraSuma._sum.credito || 0));
  const diasCartera = ventas90 > 0 ? redondear(cartera / (ventas90 / 90)) : null;

  // Trimestre valle (noviembre a enero): cuánto faltó el año anterior, si esos tres meses están completos.
  const anio = Number(hoy.slice(0, 4)); const mesHoy = Number(hoy.slice(5, 7));
  const noviembre = mesHoy === 1 ? anio - 1 : anio;
  const valleMeses = [`${noviembre - 1}-11`, `${noviembre - 1}-12`, `${noviembre}-01`];
  const porMes = new Map(aprendido.meses.map((m) => [m.mes, m]));
  const baseCompleta = valleMeses.every((m) => porMes.get(m)?.completo);
  const deficit = baseCompleta ? redondear(Math.max(0, -valleMeses.reduce((s, m) => s + (contribucion[m] || 0) - porMes.get(m).salida, 0))) : null;

  const valor = salida.valor;
  const uno = (n) => Math.round(n * 10) / 10;
  return {
    salidaFija: valor,
    mesesUsados: salida.usados.map((m) => m.mes),
    mesesIncompletos: salida.incompletos.map((m) => ({ mes: m.mes, faltan: m.faltan, faltante: m.faltante })),
    autonomia: valor && valor > 0 && disponible !== null ? uno(disponible / valor) : null,
    requerida: valor && valor > 0 && diasCartera !== null ? uno(diasCartera / 30 + (deficit ? deficit / valor : 0)) : null,
    diasCartera, cartera,
    valle: { meses: valleMeses, baseCompleta, deficit },
    fijos: aprendido.fijos.map((f) => ({ tercero: f.tercero, cuenta: f.cuenta, tipico: f.tipico, desde: f.desde, hasta: f.hasta, presentes: f.presentes.length, faltantes: f.faltantes })),
    meses: aprendido.meses.slice(-13)
  };
};

module.exports = { aprenderGastosFijos, salidaFijaMensual, autonomia, impuestoRecaudado, impuestoRecaudadoAl };
