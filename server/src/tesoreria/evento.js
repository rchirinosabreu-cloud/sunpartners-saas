// El evento visto desde tesorería: sus datos, el resumen de su plata y los documentos que lo sustentan.
const prisma = require('../db');
const { redondear } = require('./asientos');
const { TesoreriaError } = require('./errores');
const { fechaEventoDe } = require('./eventoFecha');

// Comisiones, inversiones y dividendos no son costo del evento: son gasto o activo del negocio.
const FUERA_DEL_COSTO = ['inversion', 'dividendo', 'comision'];
const tipoCobro = (q) => q.tesoreriaTipoCobro || (q.vlrTotal > q.vlrNeto + 0.5 ? 'F' : 'R');
const diaColombia = (texto) => (/^\d{4}-\d{2}-\d{2}$/.test(String(texto || '')) ? new Date(`${texto}T05:00:00.000Z`) : null);

const detalleEvento = async (id) => {
  const q = await prisma.quotation.findFirst({
    where: { id },
    select: { id: true, consecutivo: true, nombre_evento: true, estado: true, vlrNeto: true, vlrTotal: true, evento_inicio: true, createdAt: true, tesoreriaFecha: true, tesoreriaTipoCobro: true, tesoreriaSolicitud: true, tesoreriaVendedorId: true, tesoreriaCerrada: true, numeroFactura: true, client: { select: { id: true, razon_social: true } }, consultant: { select: { nombre: true } }, tesoreriaVendedor: { select: { id: true, razon_social: true, comisionPct: true } } }
  });
  if (!q) throw new TesoreriaError('El evento no existe.', 404);
  const [documentos, lineas] = await Promise.all([
    prisma.documentoContable.findMany({ where: { quotationId: id }, orderBy: [{ fecha: 'asc' }, { numero: 'asc' }], select: { id: true, tipo: true, numero: true, numeroExterno: true, fecha: true, subtotal: true, iva: true, retencion: true, total: true, detalle: true, tipoImputacion: true, cuentaCaja: true, anulado: true, tercero: { select: { razon_social: true } } } }),
    // Cruces, bonos y garantías tocan al evento por sus líneas aunque el documento sea de otro evento.
    prisma.lineaAsiento.findMany({ where: { quotationId: id, documento: { anulado: false }, cuenta: { in: ['1305', '2335', '2430'] } }, select: { cuenta: true, debito: true, credito: true, documentoId: true, documento: { select: { id: true, tipo: true, numero: true, numeroExterno: true, fecha: true, total: true, detalle: true, tipoImputacion: true, quotationId: true, tercero: { select: { razon_social: true } } } } } })
  ]);
  const vigentes = documentos.filter((d) => !d.anulado);
  const suma = (tipos, campo, filtro = () => true) => vigentes.filter((d) => tipos.includes(d.tipo) && filtro(d)).reduce((s, d) => s + (d[campo] || 0), 0);
  let cruceCobrar = 0; let crucePagar = 0; let bono = 0; let redimido = 0; let porPagar = 0; let garantias = 0;
  const cruces = new Map(); const deGarantia = new Map();
  for (const l of lineas) {
    const d = l.documento;
    if (l.cuenta === '2335') porPagar += l.credito - l.debito;
    if (l.cuenta === '2430') { garantias += l.credito - l.debito; deGarantia.set(d.id, d); }
    if (d.tipo === 'CC') {
      if (l.cuenta === '1305') cruceCobrar += l.credito;
      if (l.cuenta === '2335') crucePagar += l.debito;
      if (l.cuenta !== '2430') cruces.set(d.id, d);
    } else if (d.tipo === 'NC' && d.tipoImputacion === 'bono' && l.cuenta === '1305') bono += l.credito;
    else if (d.tipo === 'RB' && l.cuenta === '1305') redimido += l.debito - l.credito;
  }
  const facturado = suma(['FV'], 'subtotal');
  const costos = suma(['FC'], 'subtotal', (d) => !FUERA_DEL_COSTO.includes(d.tipoImputacion));
  const notas = suma(['NC'], 'subtotal');
  const inversion = suma(['FC'], 'subtotal', (d) => d.tipoImputacion === 'inversion');
  const comision = suma(['FC'], 'subtotal', (d) => d.tipoImputacion === 'comision');
  const resultado = facturado - costos - notas;
  const fila = (d) => ({ id: d.id, tipo: d.tipo, numero: d.numero, numeroExterno: d.numeroExterno, fecha: d.fecha, subtotal: d.subtotal, iva: d.iva, retencion: d.retencion, total: d.total, detalle: d.detalle, imputacion: d.tipoImputacion, cuentaCaja: d.cuentaCaja, anulado: d.anulado === true, tercero: d.tercero?.razon_social || '' });
  return {
    evento: {
      id: q.id, consecutivo: q.consecutivo, nombre: q.nombre_evento, cliente: q.client?.razon_social || '', clienteId: q.client?.id || null,
      vendedor: q.tesoreriaVendedor?.razon_social || '', vendedorId: q.tesoreriaVendedorId, comisionPct: q.tesoreriaVendedor?.comisionPct || null, consultor: q.consultant?.nombre || '',
      estado: q.tesoreriaCerrada ? 'CERRADO' : vigentes.some((d) => d.tipo === 'FC') ? 'EN PRODUCCIÓN' : 'CONTRATADO',
      tipoCobro: tipoCobro(q), fechaEvento: fechaEventoDe(q), fechaCotizacion: q.evento_inicio, fechaSolicitud: q.tesoreriaSolicitud || q.createdAt,
      cerrado: q.tesoreriaCerrada, numeroFactura: q.numeroFactura, cotizado: q.vlrNeto
    },
    resumen: {
      facturado: redondear(facturado), notasCredito: redondear(notas),
      cartera: redondear(suma(['FV'], 'total') - suma(['CI'], 'total') - suma(['CI'], 'retencion') - cruceCobrar - bono + redimido),
      costos: redondear(costos), garantias: redondear(garantias), porPagar: redondear(porPagar), cruces: redondear(cruceCobrar + crucePagar),
      resultado: redondear(resultado), comision: redondear(comision), inversion: redondear(inversion), despuesDeInversion: redondear(resultado - inversion)
    },
    documentos: documentos.map(fila),
    cruces: [...cruces.values()].map(fila),
    garantias: [...deGarantia.values()].filter((d) => d.quotationId !== id).map(fila)
  };
};

// Tesorería corrige lo que es suyo del evento sin tocar la cotización: mes, solicitud, cobro y vendedor.
const actualizarEvento = async (id, entrada = {}) => {
  const q = await prisma.quotation.findFirst({ where: { id }, select: { id: true } });
  if (!q) throw new TesoreriaError('El evento no existe.', 404);
  const data = {};
  if ('fechaEvento' in entrada) {
    data.tesoreriaFecha = entrada.fechaEvento ? diaColombia(entrada.fechaEvento) : null;
    if (entrada.fechaEvento && !data.tesoreriaFecha) throw new TesoreriaError('La fecha del evento no es válida.');
  }
  if ('fechaSolicitud' in entrada) {
    data.tesoreriaSolicitud = entrada.fechaSolicitud ? diaColombia(entrada.fechaSolicitud) : null;
    if (entrada.fechaSolicitud && !data.tesoreriaSolicitud) throw new TesoreriaError('La fecha de solicitud no es válida.');
  }
  if ('tipoCobro' in entrada) {
    if (!['F', 'R'].includes(entrada.tipoCobro)) throw new TesoreriaError('El tipo de cobro es F (factura) o R (remisión).');
    data.tesoreriaTipoCobro = entrada.tipoCobro;
  }
  if ('vendedorId' in entrada) {
    if (entrada.vendedorId) {
      const vendedor = await prisma.client.findFirst({ where: { id: String(entrada.vendedorId), esVendedor: true }, select: { id: true } });
      if (!vendedor) throw new TesoreriaError('Ese tercero no está marcado como vendedor.');
      data.tesoreriaVendedorId = vendedor.id;
    } else data.tesoreriaVendedorId = null;
  }
  await prisma.quotation.update({ where: { id }, data });
  return detalleEvento(id);
};

module.exports = { detalleEvento, actualizarEvento };
