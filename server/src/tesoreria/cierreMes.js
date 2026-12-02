// Informe de cierre de mes. Se calcula en el momento desde los asientos vigentes, con las mismas reglas
// del resto de tesorería: resultados por fecha de evento, cartera por edades con los abonos cancelando
// primero lo más viejo y conciliación mirando el extracto solo hasta el corte.
const prisma = require('../db');
const { redondear } = require('./asientos');
const { fechaEventoDe, eventoEntre } = require('./eventoFecha');
const { TesoreriaError } = require('./errores');
const { cartera } = require('./service');
const { estadoResultados, cuentasEnNegativo, salud } = require('./informes');
const cajaMenor = require('./cajaMenor');

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const ESTADOS_VIVOS = ['APROBADA', 'EJECUCION', 'CONFIRMED', 'ACCEPTED_PENDING_OC'];
const dia = (fecha) => fecha.toISOString().slice(0, 10);

// Saldo deudor de un grupo de cuentas a una fecha.
const saldoAl = async (where, corte) => {
  const r = await prisma.lineaAsiento.aggregate({ where: { documento: { anulado: false }, fecha: { lte: corte }, ...where }, _sum: { debito: true, credito: true } });
  return redondear((r._sum.debito || 0) - (r._sum.credito || 0));
};

const cierreMes = async (mesTexto) => {
  const hoy = new Date(Date.now() - 5 * 3600000);
  const anterior = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - 1, 1));
  const mes = /^\d{4}-\d{2}$/.test(mesTexto || '') ? mesTexto : dia(anterior).slice(0, 7);
  const [anio, numero] = mes.split('-').map(Number);
  if (numero < 1 || numero > 12) throw new TesoreriaError('Mes no válido.');
  const inicio = new Date(Date.UTC(anio, numero - 1, 1));
  const corte = new Date(Date.UTC(anio, numero, 0));
  const clave = anio * 12 + numero - 1;
  // El año fiscal arranca el 1 de noviembre.
  const inicioFiscal = numero >= 11 ? anio * 12 + 10 : (anio - 1) * 12 + 10;

  const cuentas = await prisma.cuentaContable.findMany({ where: { esPadre: false, OR: [{ codigo: '1105' }, { codigo: { startsWith: '1110' } }] } });
  const delNegocio = cuentas.filter((c) => !c.personal);
  const bancos = delNegocio.filter((c) => c.codigo !== '1105' && !c.cajaMenor);

  const [resultados, cobrar, pagar, negativos, auditoria, caja, sinCerrar, tardios, movimientos, enlaces] = await Promise.all([
    estadoResultados({ periodos: [{ nombre: MESES[numero - 1], desde: clave, hasta: clave }, { nombre: 'Año fiscal', desde: inicioFiscal, hasta: clave }, { nombre: 'Mes anterior', desde: clave - 1, hasta: clave - 1 }] }),
    cartera('cobrar', corte, corte),
    cartera('pagar', corte, corte),
    cuentasEnNegativo(),
    salud(),
    cajaMenor.analisis().catch(() => ({ configurada: false })),
    prisma.quotation.findMany({ where: { tesoreriaCerrada: false, estado: { in: ESTADOS_VIVOS }, ...eventoEntre({ lt: new Date(corte.getTime() + 29 * 3600000) }), lineasAsiento: { some: { documento: { anulado: false } } } }, orderBy: { evento_inicio: 'asc' }, select: { id: true, consecutivo: true, nombre_evento: true, evento_inicio: true, tesoreriaFecha: true } }),
    prisma.documentoContable.findMany({ where: { anulado: false, origen: null, fecha: { gte: inicio, lte: corte }, createdAt: { gt: new Date(corte.getTime() + 29 * 3600000) } }, orderBy: { createdAt: 'desc' }, take: 200, select: { id: true, tipo: true, numero: true, fecha: true, createdAt: true, total: true } }),
    prisma.movimientoBanco.findMany({ where: { cuenta: { in: bancos.map((b) => b.codigo) } }, orderBy: [{ fecha: 'asc' }, { createdAt: 'asc' }, { orden: 'asc' }], select: { cuenta: true, fecha: true, valor: true, saldo: true, conciliacionId: true } }),
    prisma.conciliacionDocumento.findMany({ select: { documentoId: true, cuenta: true } })
  ]);

  // ── Conciliación de cada banco, mirando el extracto solo hasta el corte ──
  const conciliados = new Set(enlaces.map((e) => `${e.cuenta}|${e.documentoId}`));
  const conciliacion = [];
  for (const banco of bancos) {
    const propios = movimientos.filter((m) => m.cuenta === banco.codigo);
    const alCorte = propios.filter((m) => m.fecha <= corte);
    const pendientes = alCorte.filter((m) => !m.conciliacionId);
    // Un tramo faltante rompe el saldo que el banco publica renglón por renglón.
    let rupturas = 0;
    for (let i = 1; i < propios.length; i += 1) {
      const a = propios[i - 1]; const b = propios[i];
      if (a.saldo !== null && b.saldo !== null && b.fecha <= new Date(corte.getTime() + 5 * 86400000) && Math.abs(redondear(a.saldo + b.valor) - b.saldo) > 0.01) rupturas += 1;
    }
    const lineas = await prisma.lineaAsiento.findMany({ where: { cuenta: banco.codigo, fecha: { lte: corte }, documento: { anulado: false } }, select: { documentoId: true, debito: true, credito: true, fecha: true } });
    const primerDia = propios[0]?.fecha || null;
    const netos = new Map();
    for (const l of lineas) if (primerDia && l.fecha >= primerDia) netos.set(l.documentoId, redondear((netos.get(l.documentoId) || 0) + l.debito - l.credito));
    const docsPendientes = [...netos.entries()].filter(([id, v]) => Math.abs(v) > 0.005 && !conciliados.has(`${banco.codigo}|${id}`));
    const ultima = propios[propios.length - 1]?.fecha || null;
    const cubre = Boolean(ultima && ultima >= new Date(corte.getTime() - 3 * 86400000));
    conciliacion.push({
      codigo: banco.codigo, nombre: banco.nombre,
      extractoHasta: ultima ? dia(ultima) : null, cubreElCorte: cubre,
      movimientosPendientes: pendientes.length, valorMovimientosPendientes: redondear(pendientes.reduce((s, m) => s + m.valor, 0)),
      documentosPendientes: docsPendientes.length, valorDocumentosPendientes: redondear(docsPendientes.reduce((s, [, v]) => s + v, 0)),
      rupturas,
      alDia: cubre && !pendientes.length && !docsPendientes.length && !rupturas
    });
  }

  // ── Disponible y autonomía de caja al corte ──
  const codigosNegocio = delNegocio.map((c) => c.codigo);
  const [cajaNegocio, custodia, garantias, porPagar, ivaPorPagar, retencion, porCobrar] = await Promise.all([
    saldoAl({ cuenta: { in: codigosNegocio } }, corte),
    saldoAl({ cuenta: '2815' }, corte), saldoAl({ cuenta: '2430' }, corte), saldoAl({ cuenta: '2335' }, corte),
    saldoAl({ cuenta: { in: ['2408', '2410'] } }, corte), saldoAl({ cuenta: '2365' }, corte), saldoAl({ cuenta: '1305' }, corte)
  ]);
  const disponible = redondear(cajaNegocio + custodia + garantias + porPagar);
  // Salida fija: estructura (administración y mantenimiento) más lo girado al dueño desde cuentas del
  // negocio, promediado sobre los tres meses que terminan en el corte.
  const tresMeses = new Date(Date.UTC(anio, numero - 3, 1));
  const salidas = await prisma.lineaAsiento.findMany({ where: { documento: { anulado: false }, fecha: { gte: tresMeses, lte: corte }, cuenta: { in: ['5105', '5145', '1345'] } }, select: { cuenta: true, debito: true, credito: true, descripcion: true } });
  const salidaTotal = salidas.filter((l) => l.cuenta !== '1345' || !/^Dividendo anticipado \(/.test(l.descripcion || '')).reduce((s, l) => s + l.debito - l.credito, 0);
  const salidaFija = redondear(salidaTotal / 3);

  // ── Eventos del mes ──
  const delMes = await prisma.lineaAsiento.findMany({
    where: { documento: { anulado: false }, cuenta: { in: ['4135', '6135'] }, quotation: eventoEntre({ gte: new Date(inicio.getTime() + 5 * 3600000), lt: new Date(corte.getTime() + 29 * 3600000) }) },
    select: { cuenta: true, debito: true, credito: true, quotation: { select: { id: true, consecutivo: true, nombre_evento: true, tesoreriaCerrada: true, client: { select: { razon_social: true } } } } }
  });
  const eventos = new Map();
  for (const l of delMes) {
    const e = eventos.get(l.quotation.id) || { id: l.quotation.id, consecutivo: l.quotation.consecutivo, evento: l.quotation.nombre_evento, cliente: l.quotation.client?.razon_social || '', cerrado: l.quotation.tesoreriaCerrada, ingreso: 0, costo: 0 };
    if (l.cuenta === '4135') e.ingreso = redondear(e.ingreso + l.credito - l.debito); else e.costo = redondear(e.costo + l.debito - l.credito);
    eventos.set(e.id, e);
  }
  const listaEventos = [...eventos.values()].map((e) => ({ ...e, resultado: redondear(e.ingreso - e.costo), margen: e.ingreso ? Math.round(((e.ingreso - e.costo) / e.ingreso) * 1000) / 10 : null })).sort((a, b) => b.ingreso - a.ingreso);
  const porCliente = new Map();
  for (const e of listaEventos) porCliente.set(e.cliente, redondear((porCliente.get(e.cliente) || 0) + e.ingreso));
  const ventaMes = redondear(listaEventos.reduce((s, e) => s + e.ingreso, 0));

  // ── Condiciones de cierre ──
  const negativosAlCorte = negativos.tramos.filter((t) => t.desde <= dia(corte) && (t.abierto || t.hasta >= dia(inicio)));
  const graves = auditoria.hallazgos.filter((h) => h.gravedad === 'alta').length;
  const bancosPendientes = conciliacion.filter((b) => !b.alDia);
  const condicion = (clave2, titulo, ok, detalle, destino) => ({ clave: clave2, titulo, ok, detalle, destino });
  const condiciones = [
    condicion('partida', 'Los asientos cuadran', auditoria.cuadra && !graves, auditoria.cuadra && !graves ? 'Débitos y créditos iguales, sin documentos rotos.' : `${graves} hallazgo(s) graves en salud contable.`, 'salud'),
    condicion('ordenes', 'Eventos del mes y anteriores cerrados', sinCerrar.length === 0, sinCerrar.length ? `${sinCerrar.length} evento(s) con movimientos siguen abiertos.` : 'No queda ningún evento abierto hasta el corte.', 'eventos'),
    condicion('conciliacion', 'Bancos conciliados hasta el corte', bancos.length > 0 && bancosPendientes.length === 0, !bancos.length ? 'No hay bancos de la empresa.' : bancosPendientes.length ? bancosPendientes.map((b) => `${b.nombre}: ${!b.extractoHasta ? 'sin extracto' : !b.cubreElCorte ? `extracto hasta ${b.extractoHasta}` : `${b.movimientosPendientes + b.documentosPendientes} pendiente(s)`}`).join(' · ') : 'Todos los bancos al día.', 'bancos'),
    condicion('negativo', 'Ninguna cuenta en negativo', negativosAlCorte.length === 0, negativosAlCorte.length ? `${negativosAlCorte.length} tramo(s) en descubierto tocan este mes.` : 'Ninguna cuenta de caja o banco quedó bajo cero.', 'negativo'),
    condicion('cajaMenor', 'Caja menor sin hallazgos por aclarar', !caja.configurada || !caja.sinAclarar, !caja.configurada ? 'No hay fondo de caja menor configurado.' : caja.sinAclarar ? `${caja.sinAclarar} hallazgo(s) sin aclarar.` : 'Sin hallazgos pendientes.', 'cajaMenor'),
    condicion('tardios', 'Sin documentos registrados después del corte', tardios.length === 0, tardios.length ? `${tardios.length} documento(s) del mes se registraron después del corte.` : 'Todo lo del mes se registró a tiempo.', null)
  ];

  const fila = (nombre) => resultados.filas.find((f) => f.concepto === nombre)?.valores || [0, 0, 0];
  const resumenAging = (c) => ({ total: c.totales.total, d30: c.totales.d30, d60: c.totales.d60, mas: c.totales.mas, terceros: c.totales.terceros, filas: c.filas.slice(0, 15) });
  return {
    mes, nombre: `${MESES[numero - 1]} de ${anio}`, corte: dia(corte),
    listo: condiciones.every((c) => c.ok),
    condiciones,
    indicadores: {
      ventas: fila('= Ingresos operacionales')[0], ventasAnterior: fila('= Ingresos operacionales')[2], ventasFiscal: fila('= Ingresos operacionales')[1],
      utilidadBruta: fila('= Utilidad bruta')[0], margenBruto: fila('Margen bruto')[0],
      resultado: fila('= Resultado del ejercicio')[0], resultadoFiscal: fila('= Resultado del ejercicio')[1],
      porCobrar, porPagar: redondear(-porPagar),
      disponible, salidaFija, autonomia: salidaFija > 0 ? Math.round((disponible / salidaFija) * 10) / 10 : null
    },
    disponible: { caja: cajaNegocio, custodia: redondear(-custodia), garantias: redondear(-garantias), porPagar: redondear(-porPagar), disponible, impuestos: { iva: redondear(-ivaPorPagar), retencion: redondear(-retencion) } },
    resultados: { periodos: resultados.periodos, filas: resultados.filas },
    cobrar: resumenAging(cobrar), pagar: resumenAging(pagar),
    conciliacion,
    eventos: listaEventos,
    clientes: [...porCliente.entries()].map(([cliente, venta]) => ({ cliente, venta, parte: ventaMes ? Math.round((venta / ventaMes) * 1000) / 10 : 0 })).sort((a, b) => b.venta - a.venta).slice(0, 10),
    sinCerrar: sinCerrar.slice(0, 50).map((q) => ({ id: q.id, consecutivo: q.consecutivo, evento: q.nombre_evento, fecha: fechaEventoDe(q) })),
    tardios: tardios.map((d) => ({ id: d.id, documento: `${d.tipo}-${String(d.numero).padStart(4, '0')}`, fecha: d.fecha, registrado: d.createdAt, total: d.total }))
  };
};

module.exports = { cierreMes };
