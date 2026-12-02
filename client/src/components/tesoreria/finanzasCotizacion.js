// Lo que la cotización muestra de su tesorería, a partir del detalle del evento (GET /api/tesoreria/eventos/:id).
// Función pura para poder probarla sin pantalla.
export const finanzasDeLaCotizacion = (detalle) => {
  if (!detalle?.resumen) return null;
  const { resumen, evento, documentos = [] } = detalle;
  const vigentes = documentos.filter((d) => !d.anulado);
  const cotizado = Number(evento?.cotizado) || 0;
  const facturado = resumen.facturado || 0;
  return {
    hayMovimientos: vigentes.length > 0,
    estado: evento?.anulada ? 'ANULADA' : evento?.estado || '',
    cotizado,
    facturado,
    // Lo que falta por facturar frente a lo cotizado; nunca negativo.
    porFacturar: Math.max(0, Math.round((cotizado - facturado) * 100) / 100),
    porCobrar: resumen.cartera || 0,
    costos: resumen.costos || 0,
    porPagar: resumen.porPagar || 0,
    resultado: resumen.resultado || 0,
    // Margen sobre lo facturado. Sin facturación no hay margen que mostrar.
    margen: facturado > 0 ? Math.round((resumen.resultado / facturado) * 1000) / 10 : null
  };
};

// Estados de la cotización en los que ya hay algo que facturar.
const APROBADAS = ['APROBADA', 'ACCEPTED_PENDING_OC', 'CONFIRMED', 'EJECUCION'];

// Datos con los que se abre la factura de venta desde la cotización, para no digitarla: la orden, el cliente
// y lo que falta por facturar. null cuando no corresponde facturar (sin aprobar, anulada, cerrada o ya facturada).
export const facturaDesdeCotizacion = (detalle, estadoCotizacion) => {
  const finanzas = finanzasDeLaCotizacion(detalle);
  const evento = detalle?.evento;
  if (!finanzas || !evento?.id || evento.consecutivo === null || evento.consecutivo === undefined) return null;
  if (evento.anulada || evento.cerrado || finanzas.porFacturar <= 0) return null;
  if (!APROBADAS.includes(estadoCotizacion) && !finanzas.hayMovimientos) return null;
  return { tipo: 'FV', quotationId: evento.id, terceroId: evento.clienteId || '', subtotal: String(finanzas.porFacturar), detalle: evento.nombre || '' };
};
