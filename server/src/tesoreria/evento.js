// El evento visto desde tesorería: sus datos, el resumen de su plata y los documentos que lo sustentan.
const prisma = require('../db');
const { redondear } = require('./asientos');
const { TesoreriaError } = require('./errores');
const { fechaEventoDe } = require('./eventoFecha');
const { resumenRemision } = require('./remision');

// Comisiones, inversiones y dividendos no son costo del evento: son gasto o activo del negocio.
const FUERA_DEL_COSTO = ['inversion', 'dividendo', 'comision'];
const tipoCobro = (q) => q.tesoreriaTipoCobro || (q.vlrTotal > q.vlrNeto + 0.5 ? 'F' : 'R');
const diaColombia = (texto) => (/^\d{4}-\d{2}-\d{2}$/.test(String(texto || '')) ? new Date(`${texto}T05:00:00.000Z`) : null);

// Lo que muestran las ventanas de notas crédito, garantías y cruces de una orden: los documentos de la orden
// y los que la tocan por sus asientos, también los anulados.
const ventanasDeLaOrden = async (id) => {
  const tocan = await prisma.lineaAsiento.findMany({ where: { quotationId: id, documento: { tipo: { in: ['CC', 'NC', 'GAR'] } } }, select: { documentoId: true } });
  const documentos = await prisma.documentoContable.findMany({
    where: { OR: [{ id: { in: [...new Set(tocan.map((l) => l.documentoId))] } }, { quotationId: id, tipo: { in: ['NC', 'GAR'] } }] },
    select: { id: true, tipo: true, numero: true, fecha: true, subtotal: true, total: true, tipoImputacion: true, anulado: true, quotationId: true, lineas: { orderBy: { orden: 'asc' }, select: { cuenta: true, debito: true, credito: true, quotationId: true, quotation: { select: { consecutivo: true } } } } }
  });
  const cajas = new Map((await prisma.cuentaContable.findMany({ where: { OR: [{ codigo: '1105' }, { codigo: { startsWith: '1110' } }] }, select: { codigo: true, nombre: true } })).map((c) => [c.codigo, c.nombre]));
  const dia = (d) => d.fecha.toISOString().slice(0, 10);
  const base = (d) => ({ id: d.id, tipo: d.tipo, numero: d.numero, fecha: d.fecha, subtotal: d.subtotal, total: d.total, anulado: d.anulado === true });
  const reciente = (a, b) => dia(b).localeCompare(dia(a));
  const toca = (d, cuenta) => d.lineas.some((l) => l.cuenta === cuenta && l.quotationId === id);
  return {
    notas: documentos.filter((d) => d.tipo === 'NC' && (d.quotationId === id || toca(d, '4135'))).sort(reciente).map((d) => ({ ...base(d), clase: d.tipoImputacion === 'devolucion' ? 'Devolución' : 'Bono redimible' })),
    garantias: documentos.filter((d) => d.tipo === 'GAR' && (d.quotationId === id || toca(d, '2430'))).sort((a, b) => reciente(b, a)).map((d) => {
      const de2430 = d.lineas.find((l) => l.cuenta === '2430'); const deCaja = d.lineas.find((l) => cajas.has(l.cuenta));
      return { ...base(d), devolucion: de2430 ? de2430.debito > 0 : false, cuenta: deCaja ? cajas.get(deCaja.cuenta) : '—' };
    }),
    cruces: documentos.filter((d) => d.tipo === 'CC' && d.lineas.some((l) => l.quotationId === id)).sort(reciente).map((d) => {
      const propia = d.lineas.find((l) => l.quotationId === id);
      const otra = d.lineas.find((l) => ['1305', '2335'].includes(l.cuenta) && l.quotationId !== id);
      return { ...base(d), efecto: propia.cuenta === '1305' ? 'Reduce CxC' : propia.cuenta === '2335' ? 'Reduce CxP' : '—', contraparte: otra?.quotation ? String(otra.quotation.consecutivo).padStart(6, '0') : '—' };
    })
  };
};

// Orden de registro de un documento: los primeros de Qoda traen un número corrido, los demás el instante en su identificador; lo creado aquí usa su fecha de creación.
const registradoEn = (d) => {
  const origen = String(d.origenId || '');
  if (/^\d+$/.test(origen)) return Number(origen);
  const m = /^k([0-9a-z]{8})/.exec(origen);
  const t = m ? parseInt(m[1], 36) : 0;
  return t > 1.5e12 && t < 4e12 ? t : d.createdAt.getTime();
};

const detalleEvento = async (id) => {
  const q = await prisma.quotation.findFirst({
    where: { id },
    select: { id: true, tesoreriaAnulada: true, tesoreriaSS: true, consecutivo: true, nombre_evento: true, estado: true, vlrNeto: true, vlrTotal: true, evento_inicio: true, createdAt: true, tesoreriaFecha: true, tesoreriaTipoCobro: true, tesoreriaSolicitud: true, tesoreriaVendedorId: true, tesoreriaCerrada: true, numeroFactura: true, client: { select: { id: true, razon_social: true } }, consultant: { select: { nombre: true } }, tesoreriaVendedor: { select: { id: true, razon_social: true, comisionPct: true } }, tipo_evento: true, planning: { select: { materiales: true, updatedAt: true } } }
  });
  if (!q) throw new TesoreriaError('El evento no existe.', 404);
  const [documentos, lineas] = await Promise.all([
    prisma.documentoContable.findMany({ where: { quotationId: id }, orderBy: [{ fecha: 'asc' }, { numero: 'asc' }], select: { origenId: true, createdAt: true, id: true, tipo: true, numero: true, numeroExterno: true, fecha: true, subtotal: true, iva: true, retencion: true, total: true, detalle: true, tipoImputacion: true, cuentaCaja: true, anulado: true, tercero: { select: { razon_social: true } } } }),
    // Cruces, bonos y garantías tocan al evento por sus líneas aunque el documento sea de otro evento.
    prisma.lineaAsiento.findMany({ where: { quotationId: id, documento: { anulado: false }, cuenta: { in: ['1305', '2335', '2430'] } }, select: { cuenta: true, debito: true, credito: true, documentoId: true, documento: { select: { id: true, tipo: true, numero: true, numeroExterno: true, fecha: true, total: true, detalle: true, tipoImputacion: true, quotationId: true, tercero: { select: { razon_social: true } } } } } })
  ]);
  // Las ventanas listan los documentos en el orden en que se registraron, como Qoda.
  documentos.sort((x, y) => registradoEn(x) - registradoEn(y));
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
  const ventanas = await ventanasDeLaOrden(id);
  const fila = (d) => ({ id: d.id, tipo: d.tipo, numero: d.numero, numeroExterno: d.numeroExterno, fecha: d.fecha, subtotal: d.subtotal, iva: d.iva, retencion: d.retencion, total: d.total, detalle: d.detalle, imputacion: d.tipoImputacion, cuentaCaja: d.cuentaCaja, anulado: d.anulado === true, tercero: d.tercero?.razon_social || '' });
  return {
    evento: {
      id: q.id, consecutivo: q.consecutivo ?? q.tesoreriaSS, nombre: q.nombre_evento, cliente: q.client?.razon_social || '', clienteId: q.client?.id || null,
      vendedor: q.tesoreriaVendedor?.razon_social || '', vendedorId: q.tesoreriaVendedorId, comisionPct: q.tesoreriaVendedor?.comisionPct || null, consultor: q.consultant?.nombre || '',
      estado: q.tesoreriaCerrada ? 'CERRADO' : vigentes.some((d) => d.tipo === 'FC') ? 'EN PRODUCCIÓN' : 'CONTRATADO',
      tipoCobro: tipoCobro(q), fechaEvento: fechaEventoDe(q), fechaCotizacion: q.evento_inicio, fechaSolicitud: q.tesoreriaSolicitud || q.createdAt,
      anulada: q.tesoreriaAnulada, cerrado: q.tesoreriaCerrada, numeroFactura: q.numeroFactura, cotizado: q.vlrNeto,
      // Las órdenes viejas traídas de Qoda no tienen cotización ni mesa de trabajo en EventSuite.
      historica: q.tipo_evento === 'Histórico de tesorería'
    },
    resumen: {
      facturado: redondear(facturado), notasCredito: redondear(notas),
      cartera: redondear(suma(['FV'], 'total') - suma(['CI'], 'total') - suma(['CI'], 'retencion') - cruceCobrar - bono + redimido),
      costos: redondear(costos), garantias: redondear(garantias), porPagar: redondear(porPagar), cruces: redondear(cruceCobrar + crucePagar),
      resultado: redondear(resultado), comision: redondear(comision), inversion: redondear(inversion), despuesDeInversion: redondear(resultado - inversion)
    },
    documentos: documentos.map(fila),
    cruces: [...cruces.values()].map(fila),
    garantias: [...deGarantia.values()].filter((d) => d.quotationId !== id).map(fila),
    ventanas,
    // Lo que sale al evento según su Mesa de trabajo: une la logística con la misma orden.
    remision: resumenRemision(q.planning)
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

// Una orden que nace en tesorería, sin cotización: toma el siguiente consecutivo y queda archivada para ventas.
const crearOrden = async (entrada = {}) => {
  const cliente = entrada.clienteId ? await prisma.client.findFirst({ where: { id: String(entrada.clienteId) }, select: { id: true } }) : null;
  if (!cliente) throw new TesoreriaError('Elige el cliente de la orden.');
  const fecha = diaColombia(entrada.fechaEvento);
  if (!fecha) throw new TesoreriaError('La fecha del evento es obligatoria.');
  const solicitud = entrada.fechaSolicitud ? diaColombia(entrada.fechaSolicitud) : null;
  if (entrada.fechaSolicitud && !solicitud) throw new TesoreriaError('La fecha de solicitud no es válida.');
  const cobro = entrada.tipoCobro || 'F';
  if (!['F', 'R'].includes(cobro)) throw new TesoreriaError('El tipo de cobro es F (factura) o R (remisión).');
  let vendedorId = null;
  if (entrada.vendedorId) {
    const vendedor = await prisma.client.findFirst({ where: { id: String(entrada.vendedorId), esVendedor: true }, select: { id: true } });
    if (!vendedor) throw new TesoreriaError('Ese tercero no está marcado como vendedor.');
    vendedorId = vendedor.id;
  }
  const pedido = entrada.consecutivo === undefined || entrada.consecutivo === null || entrada.consecutivo === '' ? null : Number(entrada.consecutivo);
  if (pedido !== null && (!Number.isInteger(pedido) || pedido <= 0)) throw new TesoreriaError('El número de la orden debe ser un entero.');
  const nombre = typeof entrada.evento === 'string' ? entrada.evento.trim().slice(0, 200) : '';
  for (let intento = 0; intento < 3; intento += 1) {
    // Se mira la tabla entera: una cotización borrada sigue ocupando su número.
    const [ultimo] = await prisma.$queryRaw`SELECT MAX("consecutivo")::int AS n FROM "Quotation"`;
    const consecutivo = pedido || (ultimo?.n || 2340) + 1;
    if (await prisma.$queryRaw`SELECT 1 FROM "Quotation" WHERE "consecutivo" = ${consecutivo} LIMIT 1`.then((r) => r.length)) {
      if (pedido) throw new TesoreriaError(`Ya existe una orden con el número ${consecutivo}.`);
      continue;
    }
    try {
      const creada = await prisma.quotation.create({
        data: {
          nombre_evento: nombre || `Orden ${consecutivo}`, tipo_evento: 'Orden de tesorería', ubicacion: 'Sin registrar', estado: 'APROBADA',
          montaje_inicio: fecha, montaje_fin: fecha, evento_inicio: fecha, evento_fin: fecha, desmontaje_inicio: fecha, desmontaje_fin: fecha,
          vlrNeto: 0, vlrTotal: 0, clientId: cliente.id, consecutivo, archivedAt: new Date(),
          tesoreriaFecha: fecha, tesoreriaSolicitud: solicitud || new Date(), tesoreriaTipoCobro: cobro, tesoreriaVendedorId: vendedorId,
          bitacora: 'Orden creada desde tesorería, sin cotización.'
        },
        select: { id: true }
      });
      return detalleEvento(creada.id);
    } catch (error) {
      if (error.code !== 'P2002' || pedido || intento === 2) throw error;
    }
  }
  throw new TesoreriaError('No se pudo tomar el número de la orden. Intenta de nuevo.');
};

const MOTIVO_ORDEN = 'Orden anulada';
// Documento que no se anuló con su orden: en Qoda no cuenta en ningún saldo mientras la orden siga anulada, y vuelve con ella.
const MOTIVO_EN_ESPERA = 'Su orden está anulada';
const MOTIVO_QODA = 'Orden anulada en Qoda';

// Anular una orden la saca de los eventos. Con sus documentos, se anulan también; sin ellos, siguen vivos
// pero dejan de contar para el evento, igual que en la tesorería anterior.
const anularOrden = async (id, { cascada = false } = {}) => {
  const q = await prisma.quotation.findFirst({ where: { id }, select: { id: true, consecutivo: true, tesoreriaAnulada: true } });
  if (!q) throw new TesoreriaError('El evento no existe.', 404);
  if (q.tesoreriaAnulada) throw new TesoreriaError('La orden ya estaba anulada.');
  return prisma.$transaction(async (tx) => {
    const vivos = await tx.documentoContable.findMany({ where: { quotationId: id, anulado: false }, select: { id: true } });
    const ids = vivos.map((d) => d.id);
    await tx.documentoContable.updateMany({ where: { id: { in: ids } }, data: { anulado: true, motivoAnulacion: cascada ? MOTIVO_ORDEN : MOTIVO_EN_ESPERA } });
    await tx.quotation.update({ where: { id }, data: { tesoreriaAnulada: true } });
    return { id, anulada: true, documentos: ids.length, cascada: Boolean(cascada) };
  });
};

const reactivarOrden = async (id, { cascada = false } = {}) => {
  const q = await prisma.quotation.findFirst({ where: { id }, select: { id: true, consecutivo: true, tesoreriaAnulada: true } });
  if (!q) throw new TesoreriaError('El evento no existe.', 404);
  if (!q.tesoreriaAnulada) throw new TesoreriaError('La orden no está anulada.');
  if (!q.consecutivo) throw new TesoreriaError('Esta orden anulada comparte su número con otra orden: no se puede reactivar.');
  return prisma.$transaction(async (tx) => {
    let documentos = 0;
    // Los documentos que quedaron sueltos al anular vuelven a su evento.
    if (q.consecutivo) {
      const sueltos = await tx.documentoContable.findMany({ where: { quotationId: null, ordenRef: String(q.consecutivo) }, select: { id: true } });
      const ids = sueltos.map((d) => d.id);
      await tx.lineaAsiento.updateMany({ where: { documentoId: { in: ids }, quotationId: null }, data: { quotationId: id } });
      await tx.documentoContable.updateMany({ where: { id: { in: ids } }, data: { quotationId: id, ordenRef: null } });
      documentos += ids.length;
    }
    // Vuelven los que solo esperaban a su orden; con la cascada, todos los anulados de la orden, como en Qoda.
    const r = await tx.documentoContable.updateMany({ where: { quotationId: id, anulado: true, ...(cascada ? {} : { motivoAnulacion: { in: [MOTIVO_EN_ESPERA, MOTIVO_QODA] } }) }, data: { anulado: false, motivoAnulacion: null } });
    documentos = Math.max(documentos, r.count);
    await tx.quotation.update({ where: { id }, data: { tesoreriaAnulada: false } });
    return { id, anulada: false, documentos, cascada: Boolean(cascada) };
  });
};

module.exports = { detalleEvento, actualizarEvento, crearOrden, anularOrden, reactivarOrden };
