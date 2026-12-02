import { describe, expect, it } from 'vitest';
import { resumenRemision } from '../src/tesoreria/remision';

const planning = (materiales, extra = {}) => ({ materiales, updatedAt: new Date('2026-12-01T15:00:00Z'), ...extra });

describe('remisión de la orden', () => {
  it('sin mesa de trabajo, o con la lista vacía, no hay remisión', () => {
    const vacia = { existe: false, renglones: 0, unidades: 0, bloques: [], actualizadaEn: null };
    expect(resumenRemision(null)).toEqual(vacia);
    expect(resumenRemision(planning([]))).toEqual(vacia);
    expect(resumenRemision(planning(null))).toEqual(vacia);
    expect(resumenRemision(planning([{ category: 'EQUIPAMIENTO', nombre: '   ', cantidad: 3 }]))).toEqual(vacia);
  });

  it('agrupa lo que sale en los mismos bloques y orden que imprime la remisión', () => {
    const r = resumenRemision(planning([
      { category: 'TRANSPORTE', nombre: 'Camión turbo', cantidad: 1 },
      { category: 'EQUIPAMIENTO', nombre: 'Silla Eames', cantidad: '12', notas: 'De: Set sillas' },
      { category: 'INSUMOS', nombre: 'Cinta doble faz', cantidad: 4 },
      { category: 'EQUIPAMIENTO', nombre: 'Mesa bar', cantidad: 2 }
    ]));
    expect(r.existe).toBe(true);
    expect(r.bloques.map((b) => b.titulo)).toEqual(['Inventario asignado al evento', 'Materiales e insumos', 'Transporte']);
    expect(r.bloques[0]).toEqual({
      clave: 'EQUIPAMIENTO', titulo: 'Inventario asignado al evento', renglones: 2, unidades: 14,
      lineas: [{ nombre: 'Silla Eames', detalle: 'De: Set sillas', cantidad: 12 }, { nombre: 'Mesa bar', detalle: '', cantidad: 2 }]
    });
    expect(r.renglones).toBe(4);
    expect(r.unidades).toBe(19);
    expect(r.actualizadaEn).toEqual(new Date('2026-12-01T15:00:00Z'));
  });

  it('una cantidad vacía o inválida cuenta como una unidad, igual que en la mesa de trabajo', () => {
    const r = resumenRemision(planning([{ category: 'HERRAMIENTAS', nombre: 'Taladro', cantidad: '' }, { category: 'HERRAMIENTAS', nombre: 'Escalera' }]));
    expect(r.unidades).toBe(2);
    expect(r.bloques[0].titulo).toBe('Otras herramientas y equipos de preproducción');
  });

  it('no trae costos ni proveedores: eso queda en la mesa de trabajo', () => {
    const r = resumenRemision(planning([{ category: 'EQUIPAMIENTO', nombre: 'Tarima', cantidad: 1, costo: 500000, proveedor: 'Otro', isExternal: true }]));
    expect(JSON.stringify(r)).not.toMatch(/costo|proveedor|500000/);
  });

  it('lo que tenga una categoría desconocida no se pierde', () => {
    const r = resumenRemision(planning([{ category: 'RARO', nombre: 'Cosa', cantidad: 2 }]));
    expect(r.bloques).toEqual([{ clave: 'OTROS', titulo: 'Otros', renglones: 1, unidades: 2, lineas: [{ nombre: 'Cosa', detalle: '', cantidad: 2 }] }]);
  });
});
