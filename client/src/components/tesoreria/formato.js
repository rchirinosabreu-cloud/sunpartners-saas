// Formatos compartidos por las pantallas de tesorería.
const pesos = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
export const dinero = (valor) => `$ ${pesos.format(Math.round(Number(valor) || 0))}`;
export const fechaCorta = (valor) => {
  const [anio, mes, dia] = String(valor || '').slice(0, 10).split('-');
  return anio && mes && dia ? `${dia}/${mes}/${anio}` : '';
};
// Hoy en Colombia (UTC-5), como AAAA-MM-DD.
export const hoyColombia = () => new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
export const numeroDocumento = (doc) => `${doc.tipo}-${String(doc.numero).padStart(4, '0')}`;

export const TIPOS_NUEVO = [
  { value: 'FV', label: 'FV · Factura de venta (lo que se le cobra al cliente)' },
  { value: 'CI', label: 'CI · Recibir dinero (recaudo, reembolsable o custodia)' },
  { value: 'FC', label: 'FC · Registrar obligación, gasto o inversión (sin pago aún)' },
  { value: 'CE', label: 'CE · Registrar pago (proveedor, anticipo o custodia)' },
  { value: 'NC', label: 'NC · Nota crédito (bono o devolución)' },
  { value: 'CC', label: 'CC · Cruce de cuentas con un tercero' },
  { value: 'ADV', label: 'ADV · Anticipo a colaborador' },
  { value: 'GAR', label: 'GAR · Garantía (recepción o devolución)' },
  { value: 'DIV', label: 'DIV · Retiro del dueño' },
  { value: 'OT', label: 'OT · Obligación tributaria (IVA o retención)' },
  { value: 'TR', label: 'TR · Traslado entre cuentas propias' },
  { value: 'CG', label: 'CG · Comprobante general (asiento manual)' },
];

export const IMPUTACIONES = {
  CI: [['recaudo', 'Recaudo de cartera'], ['reembolsable', 'Cobro de gasto reembolsable'], ['custodia', 'Depósito en custodia (pago no operativo)']],
  FC: [['proyecto', 'Costo de proyecto'], ['estructura', 'Gasto de administración'], ['mantenimiento', 'Gasto de mantenimiento'], ['comision', 'Comisión de ventas'], ['reembolsable', 'Reembolsable (por cobrar a un tercero)'], ['inversion', 'Inversión (activo)'], ['dividendo', 'Dividendo anticipado (no operativo)']],
  CE: [['proveedor', 'Pago de cuenta por pagar (proveedor)'], ['reembolsable', 'Gasto reembolsable directo (por cobrar al tercero)'], ['anticipo', 'Anticipo a legalizar (costos o gastos)'], ['custodia', 'Pago con custodia (obligación de un tercero)']],
  NC: [['bono', 'Bono redimible (saldo a favor del cliente)'], ['devolucion', 'Devolución en dinero']],
};

// De un documento guardado a los campos del formulario, para editarlo.
export const formularioDe = (doc) => ({
  tipo: doc.tipo, fecha: String(doc.fecha).slice(0, 10), quotationId: doc.quotationId || '', terceroId: doc.terceroId || '',
  detalle: (doc.detalle || '').replace(/^(IVA|ReteFuente|Devolución de garantía)(\. |$)/, ''),
  subtotal: doc.subtotal ? String(doc.subtotal) : '', iva: doc.iva ? String(doc.iva) : '', total: doc.total ? String(doc.total) : '', retencion: doc.retencion ? String(doc.retencion) : '',
  tipoCobro: doc.iva > 0 ? 'F' : 'R', imputacion: doc.tipoImputacion || '', cuentaCaja: doc.cuentaCaja || '', cuentaDestino: doc.cuentaDestino || '',
  concepto: /^ReteFuente/.test(doc.detalle || '') ? 'ReteFuente' : 'IVA', subtipo: /^Devolución/.test(doc.detalle || '') ? 'devolucion' : 'recepcion',
  legalizacion: doc.tipo === 'FC' && Boolean(doc.anticipoRef) && doc.tipoImputacion !== 'reembolsable', anticipoRef: doc.anticipoRef || '',
  proveedorId: doc.tipoImputacion === 'reembolsable' ? doc.anticipoRef || '' : '', tipoCajaMenor: doc.tipoCajaMenor || '',
  lineas: doc.tipo === 'CG' ? doc.lineas.map((l) => ({ cuenta: l.cuenta, debito: l.debito || '', credito: l.credito || '', descripcion: l.descripcion || '' })) : undefined
});
