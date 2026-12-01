// Motor contable de tesorería (partida doble).
// Recibe un documento y devuelve sus líneas de asiento; no toca la base de datos.
// Las reglas siguen las de la tesorería que Sun Partners usaba antes (Qoda), para que
// los saldos traídos de allá y los que se registren aquí se lean igual.

const TIPOS_DOCUMENTO = Object.freeze(['FV', 'CI', 'FC', 'CE', 'DIV', 'ADV', 'GAR', 'CC', 'OT', 'NC', 'TR', 'CG', 'RB']);

const NOMBRES_TIPO = Object.freeze({
  FV: 'Factura de venta',
  CI: 'Comprobante de ingreso',
  FC: 'Factura de compra',
  CE: 'Comprobante de egreso',
  DIV: 'Retiro del dueño',
  ADV: 'Anticipo a colaborador',
  GAR: 'Garantía',
  CC: 'Cruce de cuentas',
  OT: 'Obligación tributaria',
  NC: 'Nota crédito',
  TR: 'Traslado entre cuentas',
  CG: 'Comprobante general',
  RB: 'Redención de bono'
});

// Imputaciones que ofrece cada tipo en el formulario. La primera es la habitual.
const IMPUTACIONES = Object.freeze({
  FC: ['proyecto', 'estructura', 'mantenimiento', 'inversion', 'comision', 'dividendo', 'reembolsable'],
  CE: ['proveedor', 'anticipo', 'reembolsable', 'custodia'],
  CI: ['recaudo', 'reembolsable', 'custodia'],
  NC: ['bono', 'devolucion']
});

const CUENTA_GASTO_FC = Object.freeze({
  inversion: '1592',
  estructura: '5105',
  mantenimiento: '5145',
  dividendo: '1345',
  comision: '5205',
  proyecto: '6135'
});

const redondear = (valor) => Math.round((Number(valor) || 0) * 100) / 100;

const esCuentaCaja = (codigo) => codigo === '1105' || String(codigo).startsWith('111');

const generarAsientos = (documento, { cuentas = [], cuentaCaja, tipoCobro } = {}) => {
  const porCodigo = new Map(cuentas.map((c) => [String(c.codigo), c]));
  const cuenta = (codigo) => {
    const encontrada = porCodigo.get(String(codigo));
    if (!encontrada || encontrada.activa === false) throw new Error(`Cuenta contable no encontrada o inactiva: ${codigo}`);
    return encontrada;
  };

  const caja = String(cuentaCaja || documento.cuentaCaja || '1105');
  const tercero = documento.terceroId || null;
  const sub = redondear(documento.subtotal);
  const iva = redondear(documento.iva);
  const ret = redondear(documento.retencion);
  const tot = redondear(documento.total);
  const imputacion = documento.tipoImputacion || '';

  const linea = (codigo, debito, credito, descripcion, terceroId = tercero) => {
    cuenta(codigo);
    return { cuenta: String(codigo), terceroId, debito: redondear(debito), credito: redondear(credito), descripcion };
  };
  const nombreCaja = () => cuenta(caja).nombre;

  let lineas;
  switch (documento.tipo) {
    case 'FV':
      lineas = tipoCobro === 'F'
        ? [linea('1305', tot, 0, 'Clientes por cobrar'), linea('4135', 0, sub, 'Ingreso por servicios'), linea('2408', 0, iva, 'IVA generado')]
        : [linea('1305', sub, 0, 'Clientes por cobrar'), linea('4135', 0, sub, 'Ingreso por servicios')];
      break;

    case 'CI':
      if (imputacion === 'reembolsable') {
        lineas = [linea(caja, tot, 0, nombreCaja()), linea('1380', 0, tot, 'Cobro de gasto reembolsable')];
      } else if (imputacion === 'custodia') {
        lineas = [linea(caja, tot, 0, nombreCaja()), linea('2815', 0, tot, 'Depósito en custodia')];
      } else {
        lineas = [linea(caja, tot, 0, nombreCaja())];
        if (ret > 0) lineas.push(linea('1355', ret, 0, 'Retención a favor'));
        lineas.push(linea('1305', 0, tot + ret, 'Abono a clientes por cobrar'));
      }
      break;

    case 'FC':
      if (imputacion === 'reembolsable') {
        lineas = [linea('1380', tot, 0, 'Gasto reembolsable por cobrar'), linea('2335', 0, tot, 'Cuenta por pagar al proveedor', documento.anticipoRef || tercero)];
      } else if (documento.anticipoRef) {
        lineas = [linea('6135', tot, 0, 'Legalización: costo del servicio'), linea('1330', 0, tot, 'Legalización del anticipo')];
      } else {
        lineas = [linea(CUENTA_GASTO_FC[imputacion] || '6135', sub, 0, 'Costo o gasto')];
        if (iva > 0) lineas.push(linea('2410', iva, 0, 'IVA descontable'));
        lineas.push(linea('2335', 0, tot, 'Cuenta por pagar'));
      }
      break;

    case 'CE':
      if (imputacion === 'reembolsable') {
        lineas = [linea('1380', tot, 0, 'Gasto reembolsable por cobrar'), linea(caja, 0, tot, nombreCaja())];
      } else if (imputacion === 'anticipo') {
        lineas = [linea('1330', tot, 0, 'Anticipo por legalizar'), linea(caja, 0, tot, nombreCaja())];
      } else if (imputacion === 'custodia') {
        lineas = [linea('2815', tot, 0, 'Pago con dinero en custodia'), linea(caja, 0, tot, nombreCaja())];
      } else {
        lineas = [linea('2335', tot, 0, 'Pago de cuenta por pagar')];
        if (ret > 0) lineas.push(linea('2365', ret, 0, 'Retención en la fuente'));
        lineas.push(linea(caja, 0, tot + ret, nombreCaja()));
      }
      break;

    case 'DIV':
      lineas = [linea('1345', tot, 0, 'Retiro del dueño'), linea(caja, 0, tot, nombreCaja())];
      break;

    case 'ADV':
      lineas = [linea('1330', tot, 0, 'Anticipo a colaborador'), linea(caja, 0, tot, nombreCaja())];
      break;

    case 'GAR':
      lineas = /devoluc/i.test(documento.detalle || '')
        ? [linea('2430', tot, 0, 'Devolución de garantía'), linea(caja, 0, tot, nombreCaja())]
        : [linea(caja, tot, 0, nombreCaja()), linea('2430', 0, tot, 'Garantía recibida')];
      break;

    case 'CC':
      lineas = [linea('2335', tot, 0, 'Cruce: cuenta por pagar'), linea('1305', 0, tot, 'Cruce: cuenta por cobrar')];
      break;

    case 'OT': {
      const concepto = String(documento.detalle || '');
      lineas = [linea(/rete/i.test(concepto) ? '2365' : '2408', tot, 0, `Obligación tributaria ${concepto}`.trim()), linea(caja, 0, tot, nombreCaja())];
      break;
    }

    case 'NC': {
      const devolucion = imputacion === 'devolucion';
      lineas = [linea('4135', sub, 0, 'Menor ingreso por servicios')];
      if (iva > 0) lineas.push(linea('2408', iva, 0, 'Reversa de IVA generado'));
      lineas.push(devolucion ? linea(caja, 0, tot, `Devolución desde ${nombreCaja()}`) : linea('1305', 0, tot, 'Bono a favor del cliente'));
      break;
    }

    case 'TR': {
      const destino = String(documento.cuentaDestino || '');
      if (!esCuentaCaja(destino) || destino === caja) throw new Error('El traslado necesita una cuenta de destino distinta a la de origen.');
      lineas = [linea(destino, tot, 0, `Traslado desde ${nombreCaja()}`, null), linea(caja, 0, tot, `Traslado hacia ${cuenta(destino).nombre}`, null)];
      break;
    }

    case 'RB':
      // El bono que el cliente tenía a favor en un evento se usa para bajar lo que debe en otro. No mueve dinero.
      if (!documento.anticipoRef) throw new Error('La redención necesita el evento donde está el bono.');
      lineas = [
        { ...linea('1305', tot, 0, 'Bono redimido'), quotationId: documento.anticipoRef },
        linea('1305', 0, tot, 'Abono con bono')
      ];
      break;

    case 'CG':
      // Asiento manual: las líneas las escribe la persona; aquí solo se validan cuentas y cuadre.
      lineas = (documento.lineas || []).map((l) => linea(l.cuenta, l.debito, l.credito, l.descripcion || 'Comprobante general', l.terceroId || null));
      if (lineas.length < 2) throw new Error('El comprobante general necesita al menos dos líneas.');
      if (lineas.some((l) => l.debito > 0 && l.credito > 0)) throw new Error('Una línea no puede llevar débito y crédito a la vez.');
      break;

    default:
      throw new Error(`Tipo de documento no reconocido: ${documento.tipo}`);
  }

  // Lo que entra a una cuenta personal del dueño se dispone de inmediato como dividendo
  // anticipado, para que esa cuenta quede en cero y no se lea como caja del negocio.
  const disposiciones = (documento.tipo === 'CG' ? [] : lineas)
    .filter((l) => l.debito > 0.01 && cuenta(l.cuenta).personal)
    .flatMap((l) => [
      linea('1345', l.debito, 0, `Dividendo anticipado (${cuenta(l.cuenta).nombre})`),
      linea(l.cuenta, 0, l.debito, 'Disposición personal del dueño')
    ]);
  lineas = lineas.concat(disposiciones).filter((l) => l.debito !== 0 || l.credito !== 0);

  const debitos = redondear(lineas.reduce((s, l) => s + l.debito, 0));
  const creditos = redondear(lineas.reduce((s, l) => s + l.credito, 0));
  if (Math.abs(debitos - creditos) > 0.01) {
    throw new Error(`El asiento no cuadra (${documento.tipo}): débitos ${debitos}, créditos ${creditos}`);
  }
  return lineas;
};

module.exports = { generarAsientos, TIPOS_DOCUMENTO, NOMBRES_TIPO, IMPUTACIONES, esCuentaCaja, redondear };
