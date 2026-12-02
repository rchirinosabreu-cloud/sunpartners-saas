// Caja menor. No es un tipo de documento: es una cuenta que hace de fondo (la que trae `cajaMenor`
// en el plan de cuentas). Todo se calcula de los movimientos de esa cuenta desde su constitución.
// Este módulo no escribe asientos ni corrige nada: aclarar un hallazgo deja constancia, no cambia el dato.
const { Prisma } = require('@prisma/client');
const prisma = require('../db');
const { redondear } = require('./asientos');
const { TesoreriaError } = require('./errores');

const DIA = 24 * 60 * 60 * 1000;
const iso = (fecha) => fecha.toISOString().slice(0, 10);
const hoyColombia = () => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
const diasEntre = (desde, hasta) => Math.round((new Date(`${hasta}T00:00:00Z`) - new Date(`${desde}T00:00:00Z`)) / DIA);
const etiqueta = (d) => `${d.tipo}-${String(d.numero).padStart(4, '0')}`;

const cuentaFondo = async () => {
  const cuenta = await prisma.cuentaContable.findFirst({ where: { activa: true, cajaMenor: { not: Prisma.DbNull } }, orderBy: { codigo: 'asc' } });
  return cuenta && cuenta.cajaMenor && typeof cuenta.cajaMenor === 'object' ? cuenta : null;
};

// Efecto neto de cada documento sobre el fondo, desde la constitución.
const movimientosDelFondo = async (cuenta) => {
  const p = cuenta.cajaMenor;
  const lineas = await prisma.lineaAsiento.findMany({
    where: { cuenta: cuenta.codigo, documento: { anulado: false, fecha: { gte: new Date(`${p.fechaConstitucion}T00:00:00Z`) } } },
    select: { debito: true, credito: true, documento: { select: { id: true, tipo: true, numero: true, fecha: true, detalle: true, total: true, tercero: { select: { id: true, razon_social: true } } } } }
  });
  const porDocumento = new Map();
  for (const l of lineas) {
    const m = porDocumento.get(l.documento.id) || { documento: l.documento, neto: 0 };
    m.neto += l.debito - l.credito;
    porDocumento.set(l.documento.id, m);
  }
  return [...porDocumento.values()]
    .map((m) => ({ docId: m.documento.id, documento: etiqueta(m.documento), tipo: m.documento.tipo, fecha: iso(m.documento.fecha), detalle: m.documento.detalle, tercero: m.documento.tercero?.razon_social || null, neto: redondear(m.neto) }))
    .filter((m) => Math.abs(m.neto) > 0.01)
    .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.documento.localeCompare(b.documento)));
};

const analisis = async (hoy = hoyColombia()) => {
  const cuenta = await cuentaFondo();
  if (!cuenta) return { configurada: false };
  const p = cuenta.cajaMenor;
  const [movimientos, solicitudes, aclaraciones] = await Promise.all([
    movimientosDelFondo(cuenta),
    prisma.solicitudCajaMenor.findMany({ where: { cuenta: cuenta.codigo }, orderBy: { numero: 'asc' } }),
    prisma.aclaracionCajaMenor.findMany()
  ]);
  const aclarado = new Map(aclaraciones.map((a) => [a.clave, a.texto]));
  const hallazgos = [];
  const hall = (h) => hallazgos.push({ ...h, aclaracion: aclarado.get(h.clave) || null });

  const ingresos = movimientos.filter((m) => m.neto > 0);
  const egresos = movimientos.filter((m) => m.neto < 0).map((m) => ({ ...m, valor: -m.neto }));
  const constitucion = ingresos.filter((m) => m.tipo === 'TR' && m.fecha === p.fechaConstitucion);
  const reposiciones = ingresos.filter((m) => m.tipo === 'TR' && m.fecha !== p.fechaConstitucion);
  // Un fondo se constituye una sola vez: el primer traslado de ese día es la constitución y los demás sobran.
  const constituido = redondear(constitucion[0]?.neto || 0);
  if (constitucion.length && Math.abs(constituido - p.fondoAutorizado) > 0.01) {
    hall({ clave: `const-monto:${constitucion[0].docId}`, tipo: 'Constitución', monto: redondear(constituido - p.fondoAutorizado), fecha: p.fechaConstitucion, documento: constitucion[0].documento, detalle: 'El fondo se constituyó por un valor distinto al autorizado.' });
  }
  for (const extra of constitucion.slice(1)) {
    hall({ clave: `const-extra:${extra.docId}`, tipo: 'Constitución', monto: extra.neto, fecha: extra.fecha, documento: extra.documento, detalle: 'El fondo recibió otro traslado con la fecha de la constitución. Un fondo se constituye una sola vez.' });
  }
  for (const m of ingresos.filter((x) => x.tipo !== 'TR')) {
    hall({ clave: `ingreso:${m.docId}`, tipo: 'Ingreso no autorizado', monto: m.neto, fecha: m.fecha, documento: m.documento, detalle: 'Al fondo solo entra plata por traslado desde un banco de la empresa.' });
  }
  for (const m of egresos) {
    if (!['CE', 'ADV', 'TR'].includes(m.tipo)) hall({ clave: `salida:${m.docId}`, tipo: 'Salida sin soporte', monto: m.neto, fecha: m.fecha, documento: m.documento, detalle: 'Del fondo se sale con comprobante de egreso o anticipo.' });
    if (m.tipo === 'CE' && m.valor > p.topeGastoIndividual + 0.01) hall({ clave: `tope:${m.docId}`, tipo: 'Gasto sobre el tope', monto: null, fecha: m.fecha, documento: m.documento, detalle: `Gasto de ${m.valor} por encima del tope de ${p.topeGastoIndividual}.` });
  }

  // Cada reposición paga la solicitud pendiente más antigua.
  const estadoSolicitudes = solicitudes.map((s) => ({ id: s.id, numero: s.numero, desde: iso(s.desde), hasta: iso(s.hasta), total: s.total, gastos: s.gastos, creada: iso(s.createdAt), estado: 'PENDIENTE', reposicion: null }));
  const sinSolicitud = [];
  for (const r of reposiciones) {
    const pendiente = estadoSolicitudes.find((s) => s.estado === 'PENDIENTE' && s.creada <= r.fecha);
    if (!pendiente) { sinSolicitud.push(r); continue; }
    pendiente.estado = 'REEMBOLSADA';
    pendiente.reposicion = { documento: r.documento, fecha: r.fecha, valor: r.neto };
    if (Math.abs(r.neto - pendiente.total) > 0.01) hall({ clave: `reemb-desc:${r.docId}`, tipo: 'Reembolso descuadrado', monto: redondear(r.neto - pendiente.total), fecha: r.fecha, documento: r.documento, detalle: `Se repuso un valor distinto al de la solicitud ${pendiente.numero}.` });
    if (diasEntre(pendiente.creada, r.fecha) > p.reposicionDias) hall({ clave: `tarde:${r.docId}`, tipo: 'Reembolso tardío', monto: null, fecha: r.fecha, documento: r.documento, detalle: `Llegó ${diasEntre(pendiente.creada, r.fecha)} días después de la solicitud ${pendiente.numero}.` });
  }
  if (sinSolicitud.length) {
    hall({ clave: `legado:${sinSolicitud[0].docId}`, tipo: 'Reembolsos sin solicitud', monto: redondear(sinSolicitud.reduce((s, r) => s + r.neto, 0)), fecha: sinSolicitud[sinSolicitud.length - 1].fecha, documento: sinSolicitud[sinSolicitud.length - 1].documento, detalle: `${sinSolicitud.length} traslados al fondo sin una solicitud que los respalde.` });
  }

  // Ciclo en curso: lo gastado después de la última solicitud.
  const ultima = estadoSolicitudes[estadoSolicitudes.length - 1];
  const yaPedidos = new Set(estadoSolicitudes.flatMap((s) => (Array.isArray(s.gastos) ? s.gastos.map((g) => g.docId) : [])));
  const ciclo = egresos.filter((m) => m.tipo !== 'TR' && !yaPedidos.has(m.docId));
  const inicioCiclo = ultima ? ultima.creada : p.fechaConstitucion;
  const gastadoCiclo = redondear(ciclo.reduce((s, m) => s + m.valor, 0));
  const solicitado = redondear(estadoSolicitudes.filter((s) => s.estado === 'PENDIENTE').reduce((s, x) => s + x.total, 0));
  const billetera = redondear(movimientos.reduce((s, m) => s + m.neto, 0));
  const pendienteReembolso = redondear(gastadoCiclo + solicitado);
  const porBeneficiario = [...ciclo.reduce((mapa, m) => mapa.set(m.tercero || 'Sin tercero', redondear((mapa.get(m.tercero || 'Sin tercero') || 0) + m.valor)), new Map())]
    .map(([nombre, valor]) => ({ nombre, valor })).sort((a, b) => b.valor - a.valor);
  const dias = diasEntre(inicioCiclo, hoy);
  const avisos = [];
  if (gastadoCiclo >= p.fondoAutorizado * p.reposicionPctEjecutado) avisos.push(`Ya se ejecutó el ${Math.round((gastadoCiclo / p.fondoAutorizado) * 100)} % del fondo: toca pedir el reembolso.`);
  if (ciclo.length && dias >= p.reposicionDias) avisos.push(`Van ${dias} días desde el último corte: la política pide reponer cada ${p.reposicionDias} días.`);
  const vencidas = estadoSolicitudes.filter((s) => s.estado === 'PENDIENTE' && diasEntre(s.creada, hoy) > p.reposicionDias);
  if (vencidas.length) avisos.push(`${vencidas.length} solicitud de reembolso lleva más de ${p.reposicionDias} días sin reponerse.`);

  return {
    configurada: true,
    cuenta: { codigo: cuenta.codigo, nombre: cuenta.nombre },
    politica: p,
    fondoAutorizado: p.fondoAutorizado, billetera, pendienteReembolso, gastadoCiclo, solicitado,
    diferencia: redondear(p.fondoAutorizado - billetera - pendienteReembolso),
    inicioCiclo, avisos, ciclo, porBeneficiario,
    solicitudes: estadoSolicitudes.reverse(),
    hallazgos,
    sinAclarar: hallazgos.filter((h) => !h.aclaracion).length,
    movimientos: movimientos.slice().reverse()
  };
};

// Congela los gastos del ciclo en una solicitud numerada. La reposición se registra después como traslado (TR).
const crearSolicitud = async (userId) => {
  const a = await analisis();
  if (!a.configurada) throw new TesoreriaError('No hay una cuenta configurada como caja menor.');
  if (!a.ciclo.length) throw new TesoreriaError('No hay gastos nuevos por reembolsar.');
  return prisma.solicitudCajaMenor.create({
    data: {
      cuenta: a.cuenta.codigo,
      desde: new Date(`${a.ciclo[0].fecha}T00:00:00Z`),
      hasta: new Date(`${a.ciclo[a.ciclo.length - 1].fecha}T00:00:00Z`),
      total: a.gastadoCiclo,
      gastos: a.ciclo.map((m) => ({ docId: m.docId, documento: m.documento, fecha: m.fecha, tercero: m.tercero, detalle: m.detalle, valor: m.valor })),
      createdById: userId || null
    }
  });
};

const aclarar = async (clave, texto, userId) => {
  const nota = typeof texto === 'string' ? texto.trim().slice(0, 600) : '';
  if (!nota) throw new TesoreriaError('Escribe la aclaración.');
  const a = await analisis();
  if (!a.configurada || !a.hallazgos.some((h) => h.clave === clave)) throw new TesoreriaError('Ese hallazgo ya no existe.', 404);
  return prisma.aclaracionCajaMenor.upsert({ where: { clave }, create: { clave, texto: nota, createdById: userId || null }, update: { texto: nota, createdById: userId || null } });
};

module.exports = { analisis, crearSolicitud, aclarar };
