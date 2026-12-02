// Cruce de cuentas de un tercero que es cliente y proveedor: compensa lo que debe en una orden con lo que
// se le debe en otra, sin mover caja. Sigue las reglas de la ventana "Cruce de cuentas" de Qoda.
const prisma = require('../db');
const { TesoreriaError } = require('./errores');

const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;
const ss = (n) => String(n).padStart(6, '0');
const dinero = (n) => `$ ${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 }).format(n)}`;

// Cartera por la orden del documento y cuentas por pagar por la orden de cada línea; solo órdenes no anuladas.
const opcionesCruce = async (terceroId) => {
  const tercero = await prisma.client.findFirst({ where: { id: terceroId }, select: { id: true, razon_social: true } });
  if (!tercero) throw new TesoreriaError('El tercero no existe.', 404);
  const lineas = await prisma.lineaAsiento.findMany({
    where: { cuenta: { in: ['1305', '2335'] }, terceroId, documento: { anulado: false } },
    select: { cuenta: true, debito: true, credito: true, quotationId: true, documento: { select: { quotationId: true } } }
  });
  const cobrar = new Map(); const pagar = new Map();
  for (const l of lineas) {
    const orden = l.cuenta === '1305' ? l.documento.quotationId : l.quotationId;
    if (!orden) continue;
    const mapa = l.cuenta === '1305' ? cobrar : pagar;
    mapa.set(orden, (mapa.get(orden) || 0) + (l.cuenta === '1305' ? l.debito - l.credito : l.credito - l.debito));
  }
  const ordenes = new Map((await prisma.quotation.findMany({ where: { id: { in: [...cobrar.keys(), ...pagar.keys()] }, tesoreriaAnulada: false, consecutivo: { not: null } }, select: { id: true, consecutivo: true, nombre_evento: true } })).map((q) => [q.id, q]));
  const lista = (mapa) => [...mapa].map(([id, saldo]) => ({ id, saldo: redondear(saldo), orden: ordenes.get(id) })).filter((x) => x.orden && x.saldo > 0.01)
    .map((x) => ({ id: x.id, consecutivo: x.orden.consecutivo, evento: x.orden.nombre_evento || '', saldo: x.saldo })).sort((a, b) => a.consecutivo - b.consecutivo);
  const cxc = lista(cobrar); const cxp = lista(pagar);
  const total = (filas) => redondear(filas.reduce((s, f) => s + f.saldo, 0));
  return { tercero: { id: tercero.id, nombre: tercero.razon_social }, cxc, cxp, totalCxC: total(cxc), totalCxP: total(cxp) };
};

const registrarCruce = async (terceroId, input, userId) => {
  const { cxc, cxp } = await opcionesCruce(terceroId);
  const debe = cxc.find((o) => o.id === input.ordenCxC); const leDebo = cxp.find((o) => o.id === input.ordenCxP);
  if (!debe || !leDebo) throw new TesoreriaError('Órdenes no válidas');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(input.fecha || ''))) throw new TesoreriaError('La fecha es obligatoria');
  const monto = redondear(input.monto);
  if (!(monto > 0)) throw new TesoreriaError('El monto debe ser mayor que 0');
  if (monto > debe.saldo + 0.01) throw new TesoreriaError(`El monto excede el CxC de la SS ${ss(debe.consecutivo)} (saldo: ${dinero(debe.saldo)})`);
  if (monto > leDebo.saldo + 0.01) throw new TesoreriaError(`El monto excede el CxP de la SS ${ss(leDebo.consecutivo)} (saldo: ${dinero(leDebo.saldo)})`);
  const concepto = typeof input.detalle === 'string' ? input.detalle.trim().slice(0, 300) : '';
  const detalle = `Cruce CxC SS ${ss(debe.consecutivo)} ↔ CxP SS ${ss(leDebo.consecutivo)}${concepto ? ` — ${concepto}` : ''}`;
  // El documento es de la orden que debe; su línea de cuentas por pagar lleva la orden a la que se le debía.
  const documento = await require('./service').crearDocumento({ tipo: 'CC', fecha: input.fecha, terceroId, quotationId: debe.id, subtotal: monto, total: monto, detalle }, userId);
  await prisma.lineaAsiento.updateMany({ where: { documentoId: documento.id, cuenta: '2335' }, data: { quotationId: leDebo.id } });
  return { id: documento.id, numero: documento.numero, total: monto, detalle };
};

module.exports = { opcionesCruce, registrarCruce };
