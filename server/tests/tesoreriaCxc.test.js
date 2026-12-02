import { describe, it, expect } from 'vitest';
import { armarCxC } from '../src/tesoreria/cxc';

const ordenes = new Map([['o1', { consecutivo: 2609, evento: 'PLAYA', anulada: false }], ['o2', { consecutivo: 2594, evento: 'LUNAS', anulada: false }], ['o3', { consecutivo: 1, evento: 'ANULADA', anulada: true }]]);
const facturas = [{ id: 'f1', quotationId: 'o1', numeroExterno: '1610', fecha: '2026-10-02', detalle: 'Montaje', total: 476000 }, { id: 'f2', quotationId: 'o2', numeroExterno: '1608', fecha: '2026-10-01', detalle: null, total: 178500 }];

describe('ventana de cartera de un cliente', () => {
  it('lista las órdenes con saldo, de menor a mayor SS, con sus facturas', () => {
    const { grupos, total } = armarCxC({ ordenes, facturas, recaudos: [], lineas: [
      { ordenDocumento: 'o1', debito: 476000, credito: 0 }, { ordenDocumento: 'o2', debito: 178500, credito: 0 },
      { ordenDocumento: 'o3', debito: 900, credito: 0 }, { ordenDocumento: null, debito: 500, credito: 0 }
    ] });
    expect(grupos.map((g) => g.consecutivo)).toEqual([2594, 2609]);
    expect(total).toBe(654500);
    expect(grupos[0]).toMatchObject({ totalFV: 178500, pendiente: 178500, facturas: [{ numero: '1608', detalle: '—' }] });
  });

  it('una orden recaudada del todo no aparece, y la retención de un recaudo por el neto también baja la cartera', () => {
    const { grupos } = armarCxC({ ordenes, facturas, lineas: [
      { ordenDocumento: 'o1', debito: 476000, credito: 0 }, { ordenDocumento: 'o1', debito: 0, credito: 476000 },
      { ordenDocumento: 'o2', debito: 178500, credito: 0 }, { ordenDocumento: 'o2', debito: 0, credito: 170000 }
    ], recaudos: [{ quotationId: 'o2', total: 170000, retencion: 8500, abonado: 170000 }] });
    expect(grupos).toEqual([]);
  });
});
