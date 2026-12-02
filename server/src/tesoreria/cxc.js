// Ventana de cartera de un cliente y su historial de recaudos, como las arma Qoda
// (openDetalleCxCCliente y openHistorialRecaudos).
const prisma = require('../db');
const { TesoreriaError } = require('./errores');
const { esCuentaCaja } = require('./asientos');

const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;
const vigentes = { anulado: false, NOT: { quotation: { is: { tesoreriaAnulada: true } } } };

// lineas: las 1305 del cliente con la orden de su documento. recaudos: CI vigentes con retención.
const armarCxC = ({ lineas, recaudos, ordenes, facturas }) => {
  const saldos = new Map();
  for (const l of lineas) {
    if (!l.ordenDocumento) continue;
    saldos.set(l.ordenDocumento, (saldos.get(l.ordenDocumento) || 0) + (l.debito || 0) - (l.credito || 0));
  }
  // Recaudos viejos que abonaron el neto y no el bruto: la retención también baja la cartera.
  for (const r of recaudos) {
    if (!r.quotationId || !(r.retencion > 0) || !saldos.has(r.quotationId)) continue;
    if (Math.abs(r.abonado - r.total) < 1) saldos.set(r.quotationId, Math.max(0, saldos.get(r.quotationId) - r.retencion));
  }
  const grupos = [];
  for (const [ordenId, saldo] of saldos) {
    const pendiente = redondear(saldo);
    const orden = ordenes.get(ordenId);
    if (pendiente <= 0.01 || !orden || orden.anulada) continue;
    const suyas = facturas.filter((f) => f.quotationId === ordenId);
    grupos.push({ quotationId: ordenId, consecutivo: orden.consecutivo, evento: orden.evento || '—', pendiente, totalFV: redondear(suyas.reduce((s, f) => s + (f.total || 0), 0)), facturas: suyas.map((f) => ({ id: f.id, numero: f.numeroExterno || '', fecha: f.fecha, detalle: f.detalle || '—', total: f.total || 0 })) });
  }
  grupos.sort((a, b) => Number(a.consecutivo) - Number(b.consecutivo));
  return { grupos, total: redondear(grupos.reduce((s, g) => s + g.pendiente, 0)) };
};

const detalleCxC = async (terceroId) => {
  const tercero = await prisma.client.findFirst({ where: { id: terceroId }, select: { id: true, razon_social: true, nit_id: true, nitTesoreria: true, esProveedor: true } });
  if (!tercero) throw new TesoreriaError('El tercero no existe.', 404);
  const [lineas, otras, recaudosCI] = await Promise.all([
    prisma.lineaAsiento.findMany({ where: { cuenta: '1305', terceroId, documento: vigentes }, select: { quotationId: true, debito: true, credito: true, documento: { select: { quotationId: true } } } }),
    prisma.lineaAsiento.groupBy({ by: ['cuenta'], where: { cuenta: { in: ['1380', '2335'] }, terceroId, documento: vigentes }, _sum: { debito: true, credito: true } }),
    prisma.documentoContable.findMany({ where: { tipo: 'CI', retencion: { gt: 0 }, quotationId: { not: null }, ...vigentes }, select: { quotationId: true, total: true, retencion: true, lineas: { where: { cuenta: '1305' }, select: { credito: true } } } })
  ]);
  const idsOrden = [...new Set(lineas.flatMap((l) => [l.quotationId, l.documento.quotationId]).filter(Boolean))];
  const [cotizaciones, facturas] = await Promise.all([
    prisma.quotation.findMany({ where: { id: { in: idsOrden } }, select: { id: true, consecutivo: true, nombre_evento: true, tesoreriaAnulada: true } }),
    prisma.documentoContable.findMany({ where: { tipo: 'FV', anulado: false, quotationId: { in: idsOrden } }, orderBy: { fecha: 'asc' }, select: { id: true, quotationId: true, numeroExterno: true, fecha: true, detalle: true, total: true } })
  ]);
  const ordenes = new Map(cotizaciones.map((q) => [q.id, { consecutivo: q.consecutivo, evento: q.nombre_evento, anulada: q.tesoreriaAnulada }]));
  const { grupos, total } = armarCxC({
    lineas: lineas.map((l) => ({ ordenDocumento: l.documento.quotationId, debito: l.debito, credito: l.credito })),
    recaudos: recaudosCI.map((d) => ({ quotationId: d.quotationId, total: d.total, retencion: d.retencion, abonado: d.lineas.reduce((s, l) => s + l.credito, 0) })),
    ordenes, facturas
  });
  // Saldo por la SS de cada línea: lo negativo es bono a favor del cliente.
  const porSS = new Map();
  for (const l of lineas) if (l.quotationId) porSS.set(l.quotationId, (porSS.get(l.quotationId) || 0) + l.debito - l.credito);
  const porEvento = [...porSS].map(([id, saldo]) => ({ quotationId: id, consecutivo: ordenes.get(id)?.consecutivo || null, evento: ordenes.get(id)?.evento || 'Sin evento', saldo: redondear(saldo) })).filter((e) => Math.abs(e.saldo) > 0.01);
  const saldo = (cuenta, pasivo) => { const s = otras.find((f) => f.cuenta === cuenta)?._sum || {}; return redondear(pasivo ? (s.credito || 0) - (s.debito || 0) : (s.debito || 0) - (s.credito || 0)); };
  const porPagar = saldo('2335', true);
  return {
    tercero: { id: tercero.id, nombre: tercero.razon_social, nit: tercero.nit_id || tercero.nitTesoreria }, total, grupos, porEvento,
    reembolsable: Math.max(0, saldo('1380', false)), porPagar: tercero.esProveedor && porPagar > 0.01 ? porPagar : 0,
    bono: redondear(porEvento.filter((e) => e.saldo < -0.01).reduce((s, e) => s - e.saldo, 0))
  };
};

// Todos los recaudos (CI) y cruces (CC) del cliente, vigentes y anulados, del más reciente al más viejo.
const recaudosTercero = async (terceroId) => {
  const tercero = await prisma.client.findFirst({ where: { id: terceroId }, select: { id: true, razon_social: true, nit_id: true, nitTesoreria: true } });
  if (!tercero) throw new TesoreriaError('El tercero no existe.', 404);
  const [docs, cuentas] = await Promise.all([
    prisma.documentoContable.findMany({ where: { terceroId, tipo: { in: ['CI', 'CC'] } }, orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }], select: { id: true, tipo: true, numero: true, numeroExterno: true, fecha: true, total: true, retencion: true, anulado: true, ordenRef: true, quotation: { select: { consecutivo: true } }, lineas: { orderBy: { orden: 'asc' }, select: { cuenta: true, debito: true, quotation: { select: { consecutivo: true } } } } } }),
    prisma.cuentaContable.findMany({ select: { codigo: true, nombre: true } })
  ]);
  const nombre = new Map(cuentas.map((c) => [c.codigo, c.nombre]));
  const filas = docs.map((d) => {
    const cruce = d.tipo === 'CC';
    const caja = d.lineas.find((l) => l.debito > 0 && esCuentaCaja(l.cuenta));
    const cxp = d.lineas.find((l) => l.cuenta === '2335');
    return {
      id: d.id, fecha: d.fecha, tipo: cruce ? 'Cruce' : 'Recaudo', numero: d.numeroExterno || '', consecutivo: d.quotation?.consecutivo ?? d.ordenRef ?? null,
      recibido: cruce ? null : d.total, retencion: !cruce && d.retencion > 0 ? d.retencion : null, valor: redondear(cruce ? d.total : d.total + d.retencion),
      origen: cruce ? `Cruce ↔ CxP SS ${cxp?.quotation?.consecutivo ? String(cxp.quotation.consecutivo).padStart(6, '0') : '—'}` : caja ? nombre.get(caja.cuenta) || caja.cuenta : '—',
      anulado: d.anulado
    };
  });
  const vivos = docs.filter((d) => !d.anulado);
  const de = (tipo) => docs.filter((d) => d.tipo === tipo);
  return {
    tercero: { id: tercero.id, nombre: tercero.razon_social, nit: tercero.nit_id || tercero.nitTesoreria }, filas,
    recaudos: { cuantos: de('CI').length, total: redondear(vivos.filter((d) => d.tipo === 'CI').reduce((s, d) => s + d.total + d.retencion, 0)) },
    cruces: { cuantos: de('CC').length, total: redondear(vivos.filter((d) => d.tipo === 'CC').reduce((s, d) => s + d.total, 0)) }
  };
};

module.exports = { armarCxC, detalleCxC, recaudosTercero };
