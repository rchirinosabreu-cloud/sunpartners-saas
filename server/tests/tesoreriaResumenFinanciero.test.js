const { calcular } = require('../src/tesoreria/resumenFinanciero');

// Las cuatro cajas de arriba de Qoda: flujo de caja, capital de trabajo, superávit y depósitos.
describe('resumen financiero como en Qoda', () => {
  const cuenta = (codigo, saldo, extra = {}) => ({ codigo, nombre: `Cuenta ${codigo}`, saldo, esPadre: false, ...extra });
  const cuentas = [
    cuenta('1105', 100, { nombre: 'Caja general' }), cuenta('111001', 900, { nombre: 'Bancolombia' }), cuenta('111002', 50, { nombre: 'Personal', personal: true }),
    cuenta('1330', 30), cuenta('1355', 7), cuenta('2410', 19), cuenta('2335', 200), cuenta('2365', 5), cuenta('2408', 38), cuenta('2430', 80), cuenta('2505', 10),
    cuenta('4135', 1000), cuenta('6135', 400), cuenta('5105', 100), cuenta('5145', 20), cuenta('5205', 30), cuenta('1592', 60), cuenta('1345', 90), cuenta('5905', 10)
  ];
  // Un cliente debe 300 y a otro se le recibió 40 de más.
  const r = calcular({ cuentas, por1305: { a: 300, b: -40 } });

  it('el flujo de caja es lo disponible en las cuentas del negocio, sin las personales', () => {
    expect(r.flujo.valor).toBe(1000);
    expect(r.flujo.filas.map((f) => f.c)).toEqual(['CUENTAS DEL NEGOCIO', 'Caja general', 'Bancolombia', 'Disponible operativo', 'CUENTAS PERSONALES DEL DUEÑO (no operativo)', 'Personal', 'Residual en cuentas del dueño']);
    expect(r.flujo.filas[2]).toMatchObject({ v: 900, p: 90 });
  });

  it('el capital de trabajo deja por fuera IVA y retención, y los incluye si se pide', () => {
    // Activo: 1050 de caja + 300 de cartera + 30 de anticipos. Pasivo: 200 + 40 + 80 + 10.
    expect(r.capital.sin).toEqual({ ac: 1380, pc: 330, ktn: 1050 });
    expect(r.capital.con).toEqual({ ac: 1406, pc: 373, ktn: 1033 });
    expect(r.capital.partes).toMatchObject({ disponible: 1050, cxc: 300, anticiposClientes: 40, anticipos: 30, retFavor: 7, ivaDesc: 19, cxp: 200, reteFte: 5, ivaGen: 38, depRec: 80, oblLab: 10 });
  });

  it('el superávit se reparte entre reinvertido, retirado y disponible', () => {
    expect(r.superavit.valor).toBe(450);
    expect(r.superavit.filas.map((f) => [f.v, f.p])).toEqual([[450, 100], [60, 13], [100, 22], [290, 64]]);
  });

  it('los depósitos son lo recibido en garantía menos los anticipos girados', () => {
    expect(r.depositos.valor).toBe(50);
    expect(r.depositos.filas.map((f) => f.v)).toEqual([80, 30, 50]);
  });
});
