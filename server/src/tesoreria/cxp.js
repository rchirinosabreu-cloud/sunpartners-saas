// Ventana de cuentas por pagar de un proveedor, como la arma Qoda (openDetalleCxPProveedor):
// órdenes con saldo pendiente, sus facturas con lo que falta de cada una y el pago en una sola salida.
const prisma = require('../db');
const { TesoreriaError } = require('./errores');
const { esCuentaCaja } = require('./asientos');

const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;
const ETIQUETAS = { estructura: 'Gasto admin', mantenimiento: 'Mantenimiento', inversion: 'Inversión', dividendo: 'Dividendo · NO OPERATIVO', comision: 'Comisión', reembolsable: 'Reembolsable' };
const ETIQUETAS_FACTURA = { estructura: 'Gasto admin', mantenimiento: 'Mantenimiento', inversion: 'Inversión', dividendo: 'Dividendo · NO OPERATIVO' };
const numeroDe = (d) => d.numeroExterno || `${d.tipo}-${String(d.numero).padStart(4, '0')}`;

// lineas: las de la cuenta 2335 del proveedor, vigentes. documentos: Map id → documento. ordenes: Map id → orden.
const armarCxP = ({ lineas, documentos, ordenes }) => {
  // A qué se atribuye una línea: a una orden, a una factura sin orden ("FC-<id>") o a nada.
  const atributo = (l) => l.quotationId || (l.atribucionFactura ? `FC-${l.atribucionFactura}` : '');
  const netos = new Map();
  for (const l of lineas) {
    const clave = `${l.documentoId}|${atributo(l)}`;
    const n = netos.get(clave) || { documentoId: l.documentoId, quotationId: l.quotationId || null, factura: l.quotationId ? null : l.atribucionFactura || null, neto: 0 };
    n.neto += (l.credito || 0) - (l.debito || 0);
    netos.set(clave, n);
  }
  const pendPorOrden = new Map(); const cargoSinOrden = new Map(); const cargoPorDoc = new Map(); const pagoPorFactura = new Map();
  let abonosSinAsignar = 0;
  const sumar = (mapa, clave, valor) => mapa.set(clave, (mapa.get(clave) || 0) + valor);
  for (const g of netos.values()) {
    const neto = redondear(g.neto);
    if (Math.abs(neto) <= 0.01) continue; // se canceló solo: era una edición
    if (neto > 0) {
      const orden = documentos.get(g.documentoId)?.quotationId || null;
      sumar(cargoPorDoc, g.documentoId, neto);
      if (orden) sumar(pendPorOrden, orden, neto); else sumar(cargoSinOrden, g.documentoId, neto);
    } else if (g.factura) sumar(pagoPorFactura, g.factura, -neto);
    else if (g.quotationId && ordenes.has(g.quotationId) && !ordenes.get(g.quotationId).anulada) sumar(pendPorOrden, g.quotationId, neto);
    else abonosSinAsignar += -neto;
  }
  // Pagos con vínculo explícito a una factura.
  const pagoVinculado = new Map();
  for (const l of lineas) if (l.pagaDocumentoId) sumar(pagoVinculado, l.pagaDocumentoId, l.debito || 0);

  const facturas = [...documentos.values()].filter((d) => d.tipo === 'FC' && !d.anulado && d.propia);
  const fila = (fc, pendiente) => ({ id: fc.id, numero: fc.numeroExterno || '', fecha: fc.fecha, concepto: `${ETIQUETAS_FACTURA[fc.tipoImputacion] ? `[${ETIQUETAS_FACTURA[fc.tipoImputacion]}] ` : ''}${fc.detalle || '—'}`, total: fc.total || 0, pendiente });
  const pagosDe = (esperado) => lineas.filter((l) => atributo(l) === esperado && (l.debito || 0) > 0)
    .map((l) => ({ l, d: documentos.get(l.documentoId) })).filter(({ d }) => d && !d.anulado && (d.tipo === 'CE' || d.tipo === 'CC'))
    .map(({ l, d }) => ({ tipo: d.tipo, fecha: d.fecha, monto: redondear(l.debito), etiqueta: d.tipo === 'CC' ? (d.detalle || 'Cruce de cuentas') : `Pago CE ${d.numeroExterno || ''}${d.detalle ? ` — ${d.detalle}` : ''}` }));

  const grupos = [];
  for (const [ordenId, valor] of pendPorOrden) {
    const pendiente = redondear(valor);
    const orden = ordenes.get(ordenId);
    if (pendiente <= 0.01 || !orden) continue;
    const suyas = facturas.filter((d) => d.quotationId === ordenId).sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
    let resto = pendiente;
    const porFactura = new Map();
    for (const fc of suyas) {
      if (resto <= 0.01) break;
      const vivo = redondear((cargoPorDoc.get(fc.id) || 0) - (pagoVinculado.get(fc.id) || 0));
      if (vivo <= 0.01) continue;
      const aplica = redondear(Math.min(vivo, resto));
      porFactura.set(fc.id, aplica);
      resto = redondear(resto - aplica);
    }
    grupos.push({
      clave: ordenId, quotationId: ordenId, facturaId: null, sinEvento: false, consecutivo: orden.consecutivo, evento: orden.evento || '—',
      totalFC: redondear(suyas.reduce((s, d) => s + (d.total || 0), 0)), pendiente,
      facturas: suyas.map((fc) => fila(fc, porFactura.get(fc.id) || null)),
      residuo: resto > 0.01 ? resto : 0, porPiezas: true, pagos: pagosDe(ordenId)
    });
  }
  for (const fc of facturas.filter((d) => !d.quotationId)) {
    const pendiente = redondear((cargoSinOrden.get(fc.id) || 0) - (pagoPorFactura.get(fc.id) || 0));
    if (pendiente <= 0.01) continue;
    grupos.push({
      clave: `FC-${fc.id}`, quotationId: null, facturaId: fc.id, sinEvento: true, consecutivo: null,
      evento: `[${ETIQUETAS[fc.tipoImputacion] || 'Gasto'}] ${fc.detalle || `FC ${numeroDe(fc)}`}`,
      totalFC: fc.total || 0, pendiente, facturas: [fila(fc, null)], residuo: 0, porPiezas: false, pagos: pagosDe(`FC-${fc.id}`)
    });
  }
  return { grupos, abonosSinAsignar: redondear(abonosSinAsignar) };
};

const vigentes = { anulado: false, NOT: { quotation: { is: { tesoreriaAnulada: true } } } };

const detalleCxP = async (terceroId) => {
  const tercero = await prisma.client.findFirst({ where: { id: terceroId }, select: { id: true, razon_social: true, nit_id: true, nitTesoreria: true } });
  if (!tercero) throw new TesoreriaError('El tercero no existe.', 404);
  const [lineas, anticipos, propias] = await Promise.all([
    prisma.lineaAsiento.findMany({ where: { cuenta: '2335', terceroId, documento: vigentes }, orderBy: { orden: 'asc' }, select: { documentoId: true, quotationId: true, pagaDocumentoId: true, atribucionFactura: true, debito: true, credito: true } }),
    prisma.lineaAsiento.aggregate({ where: { cuenta: '1330', terceroId, documento: vigentes }, _sum: { debito: true, credito: true } }),
    prisma.documentoContable.findMany({ where: { terceroId, tipo: 'FC', ...vigentes }, select: { id: true } })
  ]);
  const ids = [...new Set([...lineas.map((l) => l.documentoId), ...propias.map((d) => d.id)])];
  const docs = await prisma.documentoContable.findMany({ where: { id: { in: ids } }, select: { id: true, tipo: true, numero: true, numeroExterno: true, fecha: true, total: true, detalle: true, tipoImputacion: true, quotationId: true, terceroId: true, anulado: true } });
  const documentos = new Map(docs.map((d) => [d.id, { ...d, propia: d.terceroId === terceroId }]));
  const idsOrden = [...new Set([...lineas.map((l) => l.quotationId), ...docs.map((d) => d.quotationId)].filter(Boolean))];
  const cotizaciones = await prisma.quotation.findMany({ where: { id: { in: idsOrden } }, select: { id: true, consecutivo: true, nombre_evento: true, tesoreriaAnulada: true } });
  const ordenes = new Map(cotizaciones.map((q) => [q.id, { id: q.id, consecutivo: q.consecutivo, evento: q.nombre_evento, anulada: q.tesoreriaAnulada }]));
  const { grupos, abonosSinAsignar } = armarCxP({ lineas, documentos, ordenes });
  const total = redondear(lineas.reduce((s, l) => s + l.credito - l.debito, 0));
  const anticipo = redondear((anticipos._sum.debito || 0) - (anticipos._sum.credito || 0));
  return { tercero: { id: tercero.id, nombre: tercero.razon_social, nit: tercero.nit_id || tercero.nitTesoreria }, total, abonosSinAsignar, anticipo: anticipo > 0.01 ? anticipo : 0, netoSugerido: anticipo > 0.01 ? Math.max(0, redondear(total - anticipo)) : null, grupos };
};

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

// Un solo comprobante de egreso que paga varias obligaciones del mismo proveedor: una línea por factura
// cuando se sabe cuál es, cada una con su vínculo, y una sola salida de la cuenta.
const pagarCxP = async (input, userId) => {
  const terceroId = String(input.terceroId || '');
  if (!(await prisma.client.findFirst({ where: { id: terceroId }, select: { id: true } }))) throw new TesoreriaError('El tercero no existe.');
  if (!FECHA.test(String(input.fecha || ''))) throw new TesoreriaError('La fecha es obligatoria.');
  const cuenta = await prisma.cuentaContable.findUnique({ where: { codigo: String(input.cuentaCaja || '') } });
  if (!cuenta || !esCuentaCaja(cuenta.codigo) || cuenta.activa === false) throw new TesoreriaError('Elige la cuenta de pago.');
  const items = Array.isArray(input.items) ? input.items.slice(0, 60) : [];
  const fecha = new Date(`${input.fecha}T00:00:00.000Z`);
  const lineas = [];
  for (const i of items) {
    const etiqueta = String(i.etiqueta || '').slice(0, 80);
    const piezas = i.facturaId ? [{ facturaId: i.facturaId, monto: i.monto, etiqueta: '' }]
      : Array.isArray(i.desglose) && i.desglose.length ? i.desglose : [{ facturaId: null, monto: i.monto, etiqueta: '' }];
    for (const p of piezas) {
      const monto = redondear(p.monto);
      if (monto <= 0.01) continue;
      lineas.push({ cuenta: '2335', terceroId, quotationId: i.facturaId ? null : i.quotationId || null, pagaDocumentoId: p.facturaId || null, atribucionFactura: i.facturaId || null, debito: monto, credito: 0, descripcion: `CE — CxP ${etiqueta}${p.etiqueta ? ` · ${String(p.etiqueta).slice(0, 60)}` : ''}`.slice(0, 200), fecha });
    }
  }
  const total = redondear(lineas.reduce((s, l) => s + l.debito, 0));
  if (total <= 0) throw new TesoreriaError('Nada que pagar.');
  const ordenIds = [...new Set(lineas.map((l) => l.quotationId).filter(Boolean))];
  const facturaIds = [...new Set(lineas.map((l) => l.pagaDocumentoId).filter(Boolean))];
  if ((await prisma.quotation.count({ where: { id: { in: ordenIds } } })) !== ordenIds.length) throw new TesoreriaError('Una de las órdenes no existe.');
  if ((await prisma.documentoContable.count({ where: { id: { in: facturaIds }, tipo: 'FC', terceroId } })) !== facturaIds.length) throw new TesoreriaError('Una de las facturas no es de este proveedor.');
  lineas.push({ cuenta: cuenta.codigo, terceroId, quotationId: null, debito: 0, credito: total, descripcion: `CE — ${cuenta.nombre}`.slice(0, 200), fecha });
  for (let intento = 0; intento < 3; intento += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        const ultimo = await tx.documentoContable.aggregate({ where: { tipo: 'CE' }, _max: { numero: true } });
        return tx.documentoContable.create({
          data: {
            tipo: 'CE', numero: (ultimo._max.numero || 0) + 1, fecha, terceroId, subtotal: total, iva: 0, retencion: 0, total,
            detalle: String(input.detalle || '').slice(0, 2000) || `Pago en lote (${items.length} SS)`, numeroExterno: String(input.numero || '').trim().slice(0, 60) || null,
            tipoImputacion: 'proveedor', cuentaCaja: cuenta.codigo, createdById: userId || null, lineas: { create: lineas }
          },
          include: { lineas: true }
        });
      });
    } catch (error) {
      if (error.code !== 'P2002' || intento === 2) throw error;
    }
  }
  return null;
};

module.exports = { armarCxP, detalleCxP, pagarCxP };
