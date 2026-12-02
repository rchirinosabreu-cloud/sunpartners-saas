import { describe, it, expect } from 'vitest';
import { armarCxP } from '../src/tesoreria/cxp';

const fc = (id, extra = {}) => ({ id, tipo: 'FC', numero: 1, numeroExterno: '', fecha: '2026-02-21', total: 0, detalle: 'Logísticos', tipoImputacion: 'proyecto', quotationId: 'o1', anulado: false, propia: true, ...extra });
const ordenes = new Map([['o1', { id: 'o1', consecutivo: 2233, evento: 'MEDIA MARATON', anulada: false }]]);

describe('ventana de cuentas por pagar de un proveedor', () => {
  it('reparte lo pendiente de una orden entre sus facturas, de la más vieja a la más nueva', () => {
    const documentos = new Map([
      ['a', fc('a', { total: 80000 })], ['b', fc('b', { total: 80000 })], ['c', fc('c', { total: 50000, detalle: 'Viáticos' })], ['d', fc('d', { total: 150000, fecha: '2026-02-22' })],
      ['p', { id: 'p', tipo: 'CE', numero: 9, numeroExterno: '4026', fecha: '2026-03-04', detalle: 'Pago de facturas', quotationId: null, anulado: false, propia: true }]
    ]);
    const lineas = [
      { documentoId: 'a', quotationId: 'o1', credito: 80000, debito: 0 }, { documentoId: 'b', quotationId: 'o1', credito: 80000, debito: 0 },
      { documentoId: 'c', quotationId: 'o1', credito: 50000, debito: 0 }, { documentoId: 'd', quotationId: 'o1', credito: 150000, debito: 0 },
      { documentoId: 'p', quotationId: 'o1', credito: 0, debito: 80000 }
    ];
    const { grupos, abonosSinAsignar } = armarCxP({ lineas, documentos, ordenes });
    expect(abonosSinAsignar).toBe(0);
    expect(grupos).toHaveLength(1);
    expect(grupos[0]).toMatchObject({ consecutivo: 2233, totalFC: 360000, pendiente: 280000, residuo: 0 });
    expect(grupos[0].facturas.map((f) => f.pendiente)).toEqual([80000, 80000, 50000, 70000]);
    expect(grupos[0].pagos).toEqual([{ tipo: 'CE', fecha: '2026-03-04', monto: 80000, etiqueta: 'Pago CE 4026 — Pago de facturas' }]);
  });

  it('un pago con vínculo a una factura deja esa factura sin pendiente', () => {
    const documentos = new Map([['a', fc('a', { total: 100 })], ['b', fc('b', { total: 200 })], ['p', { id: 'p', tipo: 'CE', numero: 1, fecha: '2026-03-01', quotationId: null, anulado: false, propia: true }]]);
    const lineas = [
      { documentoId: 'a', quotationId: 'o1', credito: 100, debito: 0 }, { documentoId: 'b', quotationId: 'o1', credito: 200, debito: 0 },
      { documentoId: 'p', quotationId: 'o1', pagaDocumentoId: 'a', credito: 0, debito: 100 }
    ];
    const { grupos } = armarCxP({ lineas, documentos, ordenes });
    expect(grupos[0].pendiente).toBe(200);
    expect(grupos[0].facturas.map((f) => f.pendiente)).toEqual([null, 200]);
  });

  it('una factura sin orden sale como renglón propio con su concepto, y el pago suelto queda como abono a cuenta', () => {
    const documentos = new Map([
      ['g', fc('g', { total: 500, quotationId: null, tipoImputacion: 'estructura', detalle: 'Arriendo' })],
      ['p', { id: 'p', tipo: 'CE', numero: 1, fecha: '2026-03-01', quotationId: null, anulado: false, propia: true }],
      ['q', { id: 'q', tipo: 'CE', numero: 2, fecha: '2026-03-02', quotationId: null, anulado: false, propia: true }]
    ]);
    const lineas = [
      { documentoId: 'g', quotationId: null, credito: 500, debito: 0 },
      { documentoId: 'p', quotationId: null, pagaDocumentoId: 'g', atribucionFactura: 'g', credito: 0, debito: 200 },
      { documentoId: 'q', quotationId: null, credito: 0, debito: 50 }
    ];
    const { grupos, abonosSinAsignar } = armarCxP({ lineas, documentos, ordenes });
    expect(abonosSinAsignar).toBe(50);
    expect(grupos[0]).toMatchObject({ sinEvento: true, facturaId: 'g', evento: '[Gasto admin] Arriendo', pendiente: 300 });
  });

  it('un documento editado (cargo y reversión en el mismo documento) no cuenta', () => {
    const documentos = new Map([['a', fc('a', { total: 100 })]]);
    const lineas = [{ documentoId: 'a', quotationId: 'o1', credito: 100, debito: 0 }, { documentoId: 'a', quotationId: 'o1', credito: 0, debito: 100 }];
    expect(armarCxP({ lineas, documentos, ordenes }).grupos).toEqual([]);
  });
});
