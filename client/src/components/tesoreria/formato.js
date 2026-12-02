// Formatos compartidos por las pantallas de tesorería.
const pesos = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const pesosConCentavos = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Como formatCurrency de Qoda: los centavos solo se escriben cuando los hay, y el signo va antes del símbolo.
export const dinero = (valor) => {
  const n = Math.round((Number(valor) || 0) * 100) / 100;
  const cifra = (Number.isInteger(n) ? pesos : pesosConCentavos).format(Math.abs(n));
  return `${n < 0 ? '-' : ''}$ ${cifra}`;
};
export const fechaCorta = (valor) => {
  const [anio, mes, dia] = String(valor || '').slice(0, 10).split('-');
  return anio && mes && dia ? `${dia}/${mes}/${anio}` : '';
};
// Hoy en Colombia (UTC-5), como AAAA-MM-DD.
export const hoyColombia = () => new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
export const numeroDocumento = (doc) => `${doc.tipo}-${String(doc.numero).padStart(4, '0')}`;

// Los ocho primeros llevan el nombre exacto del selector de Qoda; los demás se abren allá desde la orden.
export const TIPOS_NUEVO = [
  { value: 'FC', label: 'FC — Registrar obligación / Gasto / Inversión (sin pago aún)' },
  { value: 'CE', label: 'CE — Registrar pago (proveedor / anticipo / custodia)' },
  { value: 'CI', label: 'CI — Recibir dinero (recaudo SS / reembolsable / custodia)' },
  { value: 'ADV', label: 'ADV — Anticipo a colaborador' },
  { value: 'OT', label: 'OT — Obligación tributaria (IVA / Retención)' },
  { value: 'GAR', label: 'GAR — Garantía (recepción o devolución)' },
  { value: 'TR', label: 'TR — Traslado entre cuentas (SPGL)' },
  { value: 'CG', label: 'CG — Comprobante general (asiento manual)' },
  { value: 'FV', label: 'FV — Factura de venta' },
  { value: 'NC', label: 'NC — Nota crédito / Bono' },
  { value: 'CC', label: 'CC — Cruce de cuentas' },
  { value: 'DIV', label: 'DIV — Retiro del dueño' },
];

export const TITULOS_NUEVO = {
  FV: 'Nueva factura de venta', CI: 'Nuevo comprobante de ingreso', FC: 'Nueva factura de compra', CE: 'Nuevo comprobante de egreso',
  NC: 'Nueva nota crédito / bono', OT: 'Nueva obligación tributaria', GAR: 'Nueva garantía', ADV: 'Nuevo anticipo a colaborador', DIV: 'Nuevo retiro del dueño',
};

// La explicación que Qoda pone debajo de la imputación.
export const AYUDA_IMPUTACION = {
  CI: {
    recaudo: 'Recaudo: abona la cartera (1305) de la SS.',
    reembolsable: 'Cobro reembolsable: abona el saldo por cobrar (1380) del tercero. Sin retención ni SS.',
    custodia: 'Custodia: recibes dinero de un tercero para pagar sus obligaciones no operativas; queda como depósito a su favor (2815).',
  },
  CE: {
    proveedor: 'Pago de CxP: cancela lo que le debes a un proveedor (2335). Con retención si aplica.',
    reembolsable: 'Reembolsable directo: la plata sale y nace una CxC (1380) al tercero. Sin retención.',
    anticipo: 'Anticipo: giras plata para costos/gastos (1330); se legaliza luego con una FC. Sin retención.',
    custodia: 'Custodia: pagas la obligación de un tercero con el dinero que te dejó en custodia (baja 2815). Sin retención.',
  },
  FC: { reembolsable: 'Reembolsable: el campo "Tercero" es quien te reembolsa; el "Proveedor" es a quien le pagas. No es costo del negocio.' },
};


export const IMPUTACIONES = {
  CI: [['recaudo', 'Recaudo de cartera (SS)'], ['reembolsable', 'Cobro de gasto reembolsable'], ['custodia', 'Depósito en custodia (pago no operativo)']],
  FC: [['proyecto', 'Costo de proyecto'], ['estructura', 'Gasto de administración'], ['mantenimiento', 'Gasto de mantenimiento'], ['comision', 'Comisión de ventas'], ['reembolsable', 'Reembolsable (por cobrar a un tercero)'], ['inversion', 'Inversión (activo)'], ['dividendo', 'Dividendo anticipado (no operativo)']],
  CE: [['proveedor', 'Pago de CxP (proveedor)'], ['reembolsable', 'Gasto reembolsable directo (por cobrar al tercero)'], ['anticipo', 'Anticipo a legalizar (costos/gastos)'], ['custodia', 'Pago con custodia (obligación de un tercero)']],
  NC: [['bono', 'Bono redimible (saldo a favor del cliente)'], ['devolucion', 'Devolución en efectivo']],
};

// De un documento guardado a los campos del formulario, para editarlo.
export const formularioDe = (doc) => ({
  tipo: doc.tipo, numeroExterno: doc.numeroExterno || '', fecha: String(doc.fecha).slice(0, 10), quotationId: doc.quotationId || '', terceroId: doc.terceroId || '',
  detalle: (doc.detalle || '').replace(/^(IVA|ReteFuente|Devolución de garantía)(\. |$)/, ''),
  subtotal: doc.subtotal ? String(doc.subtotal) : '', iva: doc.iva ? String(doc.iva) : '', total: doc.total ? String(doc.total) : '', retencion: doc.retencion ? String(doc.retencion) : '',
  tipoCobro: doc.iva > 0 ? 'F' : 'R', imputacion: doc.tipoImputacion || '', cuentaCaja: doc.cuentaCaja || '', cuentaDestino: doc.cuentaDestino || '',
  concepto: /^ReteFuente/.test(doc.detalle || '') ? 'ReteFuente' : 'IVA', subtipo: /^Devolución/.test(doc.detalle || '') ? 'devolucion' : 'recepcion',
  legalizacion: doc.tipo === 'FC' && Boolean(doc.anticipoRef) && doc.tipoImputacion !== 'reembolsable', anticipoRef: doc.anticipoRef || '',
  proveedorId: doc.tipoImputacion === 'reembolsable' ? doc.anticipoRef || '' : '', tipoCajaMenor: doc.tipoCajaMenor || '',
  lineas: doc.tipo === 'CG' ? doc.lineas.map((l) => ({ cuenta: l.cuenta, debito: l.debito || '', credito: l.credito || '', descripcion: l.descripcion || '' })) : undefined
});

// Como _deducirFacturaPagada de Qoda: de las facturas escritas en el detalle del egreso, cuál se pagó.
// Solo si es inequívoco: queda un único renglón de factura y el valor no excede lo que se le debe,
// o el valor es exactamente lo pendiente de una sola. Si no, queda sin vínculo.
export const deducirFacturaPagada = (candidatas, detalle, monto) => {
  if (!candidatas?.length || !(monto > 0)) return '';
  const quedan = candidatas.filter((c) => c.linea && String(detalle || '').includes(c.linea));
  if (quedan.length === 1 && monto <= quedan[0].pendiente + 0.01) return quedan[0].facturaId;
  const exactas = candidatas.filter((c) => Math.abs(c.pendiente - monto) <= 0.01);
  return exactas.length === 1 ? exactas[0].facturaId : '';
};

// La SS se escribe como en Qoda: seis cifras con ceros a la izquierda.
export const formatoSS = (consecutivo) => (consecutivo === null || consecutivo === undefined || consecutivo === '' ? '—' : String(consecutivo).padStart(6, '0'));
