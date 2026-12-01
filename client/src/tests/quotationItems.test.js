import { describe, expect, it } from 'vitest';
import { saveComposition, saveCustomItem } from '../components/quotation/quotationItems';

const comp = { customName: 'Sala lounge', description: 'Sofá y mesa', precio_pactado: 100, precio_dia_adicional: 20, vendorCost: 5, vendorName: 'Proveedor', items: [{ quantity: 2 }], saveToCatalog: true };

describe('ítems del constructor de cotizaciones', () => {
  it('una composición nueva se agrega al final con cantidad y días en 1', () => {
    const items = saveComposition([{ customName: 'Otro' }], null, comp);
    expect(items).toHaveLength(2);
    expect(items[1]).toEqual({
      inventoryId: null, customName: 'Sala lounge', description: 'Sofá y mesa', isComposition: true, cantidad: 1, dias: 1,
      precio_pactado: 100, precio_dia_adicional: 20, clase_asignada: 'A', compositions: [{ quantity: 2 }], saveToCatalog: true
    });
  });

  it('editar una composición conserva su cantidad y sus días y no toca las demás filas', () => {
    const before = [{ customName: 'Otro' }, { customName: 'Vieja', cantidad: 3, dias: 2, inventoryId: 'x' }];
    const items = saveComposition(before, { index: 1 }, comp);
    expect(items[0]).toBe(before[0]);
    expect(items[1]).toMatchObject({ customName: 'Sala lounge', cantidad: 3, dias: 2, inventoryId: 'x', vendorCost: 5, vendorName: 'Proveedor', compositions: [{ quantity: 2 }] });
    expect(before[1].customName).toBe('Vieja');
  });

  it('un ítem personalizado nuevo trae clase A, un día y sin día adicional, salvo que el ítem diga otra cosa', () => {
    expect(saveCustomItem([], null, { customName: 'Tarima', dias: 4 })).toEqual([
      { inventoryId: null, clase_asignada: 'A', dias: 4, precio_dia_adicional: 0, customName: 'Tarima' }
    ]);
  });

  it('editar un ítem personalizado mezcla los cambios sobre la fila', () => {
    const items = saveCustomItem([{ customName: 'Tarima', cantidad: 2 }], { index: 0 }, { customName: 'Tarima grande' });
    expect(items).toEqual([{ customName: 'Tarima grande', cantidad: 2 }]);
  });
});
