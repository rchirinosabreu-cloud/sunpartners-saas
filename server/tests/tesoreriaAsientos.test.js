const { generarAsientos, TIPOS_DOCUMENTO } = require('../src/tesoreria/asientos');

// Plan de cuentas mínimo para las pruebas: dos cuentas de banco, una de ellas personal del dueño.
const CUENTAS = [
  '1105', '1305', '1330', '1345', '1355', '1380', '1592', '2335', '2365', '2408', '2410', '2430', '2815',
  '4135', '5105', '5145', '5205', '6135'
].map((codigo) => ({ codigo, nombre: `Cuenta ${codigo}`, activa: true }))
  .concat([
    { codigo: '111003', nombre: 'Banco empresa', activa: true },
    { codigo: '111001', nombre: 'Banco personal', activa: true, personal: true }
  ]);

const doc = (extra) => ({ id: 'd1', terceroId: 't1', fecha: '2026-12-01', subtotal: 0, iva: 0, retencion: 0, total: 0, ...extra });
const sum = (lineas, campo) => Math.round(lineas.reduce((s, l) => s + l[campo], 0) * 100) / 100;
const resumen = (lineas) => lineas.map((l) => `${l.cuenta}:${l.debito}/${l.credito}`);

describe('motor contable de tesorería', () => {
  it('cada tipo de documento cuadra débitos con créditos', () => {
    for (const tipo of TIPOS_DOCUMENTO) {
      const extra = tipo === 'RB' ? { anticipoRef: 'q-origen' } : tipo === 'TR' ? { cuentaDestino: '1105' } : tipo === 'CG' ? { lineas: [{ cuenta: '5105', debito: 119, credito: 0 }, { cuenta: '111003', debito: 0, credito: 119 }] } : {};
      const lineas = generarAsientos(doc({ tipo, subtotal: 100, iva: 19, retencion: 4, total: 119, ...extra }), { cuentas: CUENTAS, cuentaCaja: '111003', tipoCobro: 'F' });
      expect(sum(lineas, 'debito')).toBe(sum(lineas, 'credito'));
    }
  });

  it('factura de venta con IVA lleva el total a clientes y separa el IVA', () => {
    const lineas = generarAsientos(doc({ tipo: 'FV', subtotal: 100, iva: 19, total: 119 }), { cuentas: CUENTAS, tipoCobro: 'F' });
    expect(resumen(lineas)).toEqual(['1305:119/0', '4135:0/100', '2408:0/19']);
  });

  it('factura de venta por remisión no lleva IVA', () => {
    const lineas = generarAsientos(doc({ tipo: 'FV', subtotal: 100, iva: 19, total: 119 }), { cuentas: CUENTAS, tipoCobro: 'R' });
    expect(resumen(lineas)).toEqual(['1305:100/0', '4135:0/100']);
  });

  it('un recaudo con retención abona a clientes el bruto', () => {
    const lineas = generarAsientos(doc({ tipo: 'CI', retencion: 4, total: 96 }), { cuentas: CUENTAS, cuentaCaja: '111003' });
    expect(resumen(lineas)).toEqual(['111003:96/0', '1355:4/0', '1305:0/100']);
  });

  it('la factura de compra se imputa según su tipo', () => {
    const casos = { proyecto: '6135', estructura: '5105', mantenimiento: '5145', inversion: '1592', dividendo: '1345', comision: '5205' };
    for (const [tipoImputacion, cuenta] of Object.entries(casos)) {
      const lineas = generarAsientos(doc({ tipo: 'FC', tipoImputacion, subtotal: 100, iva: 19, total: 119 }), { cuentas: CUENTAS });
      expect(resumen(lineas)).toEqual([`${cuenta}:100/0`, '2410:19/0', '2335:0/119']);
    }
  });

  it('la legalización de un anticipo pasa de anticipos a costo', () => {
    const lineas = generarAsientos(doc({ tipo: 'FC', anticipoRef: 'd0', total: 50 }), { cuentas: CUENTAS });
    expect(resumen(lineas)).toEqual(['6135:50/0', '1330:0/50']);
  });

  it('un pago a proveedor con retención descuenta la retención del banco', () => {
    const lineas = generarAsientos(doc({ tipo: 'CE', retencion: 4, total: 100 }), { cuentas: CUENTAS, cuentaCaja: '111003' });
    expect(resumen(lineas)).toEqual(['2335:100/0', '2365:4/0', '111003:0/104']);
  });

  it('la garantía se recibe o se devuelve según el detalle', () => {
    const recibida = generarAsientos(doc({ tipo: 'GAR', total: 30, detalle: 'Depósito' }), { cuentas: CUENTAS, cuentaCaja: '111003' });
    const devuelta = generarAsientos(doc({ tipo: 'GAR', total: 30, detalle: 'Devolución' }), { cuentas: CUENTAS, cuentaCaja: '111003' });
    expect(resumen(recibida)).toEqual(['111003:30/0', '2430:0/30']);
    expect(resumen(devuelta)).toEqual(['2430:30/0', '111003:0/30']);
  });

  it('la nota crédito como bono deja saldo a favor y revierte el IVA', () => {
    const lineas = generarAsientos(doc({ tipo: 'NC', subtotal: 100, iva: 19, total: 119 }), { cuentas: CUENTAS });
    expect(resumen(lineas)).toEqual(['4135:100/0', '2408:19/0', '1305:0/119']);
  });

  it('lo que entra a una cuenta personal del dueño se dispone como dividendo', () => {
    const lineas = generarAsientos(doc({ tipo: 'CI', total: 80 }), { cuentas: CUENTAS, cuentaCaja: '111001' });
    expect(resumen(lineas)).toEqual(['111001:80/0', '1305:0/80', '1345:80/0', '111001:0/80']);
  });

  it('rechaza una cuenta que no existe o un tipo desconocido', () => {
    expect(() => generarAsientos(doc({ tipo: 'CI', total: 10 }), { cuentas: CUENTAS, cuentaCaja: '999999' })).toThrow(/Cuenta/);
    expect(() => generarAsientos(doc({ tipo: 'XX', total: 10 }), { cuentas: CUENTAS })).toThrow(/Tipo/);
  });

  it('un traslado saca de una cuenta y entra en otra, sin tercero', () => {
    const lineas = generarAsientos(doc({ tipo: 'TR', total: 500, cuentaDestino: '1105' }), { cuentas: CUENTAS, cuentaCaja: '111003' });
    expect(resumen(lineas)).toEqual(['1105:500/0', '111003:0/500']);
    expect(lineas.every((l) => l.terceroId === null)).toBe(true);
    expect(() => generarAsientos(doc({ tipo: 'TR', total: 500, cuentaDestino: '111003' }), { cuentas: CUENTAS, cuentaCaja: '111003' })).toThrow(/destino/);
  });

  it('un comprobante general exige cuentas del plan y que cuadre', () => {
    const buenas = [{ cuenta: '5105', debito: 80, credito: 0 }, { cuenta: '2335', debito: 0, credito: 80 }];
    expect(resumen(generarAsientos(doc({ tipo: 'CG', lineas: buenas }), { cuentas: CUENTAS }))).toEqual(['5105:80/0', '2335:0/80']);
    expect(() => generarAsientos(doc({ tipo: 'CG', lineas: [buenas[0], { cuenta: '2335', debito: 0, credito: 70 }] }), { cuentas: CUENTAS })).toThrow(/no cuadra/);
    expect(() => generarAsientos(doc({ tipo: 'CG', lineas: [buenas[0], { cuenta: '9999', debito: 0, credito: 80 }] }), { cuentas: CUENTAS })).toThrow(/no encontrada/);
    expect(() => generarAsientos(doc({ tipo: 'CG', lineas: [buenas[0]] }), { cuentas: CUENTAS })).toThrow(/dos líneas/);
  });
});
