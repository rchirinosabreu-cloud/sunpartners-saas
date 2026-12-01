// Cómo queda la lista de ítems de una cotización al guardar la ventana de composición o la de ítem personalizado.
// `editing` es null al crear, o { index } al editar una fila existente. Nunca modifica la lista recibida.

export const saveComposition = (items, editing, comp) => {
  if (editing) {
    const next = [...items];
    next[editing.index] = {
      ...next[editing.index],
      customName: comp.customName,
      description: comp.description,
      isComposition: true,
      precio_pactado: comp.precio_pactado,
      precio_dia_adicional: comp.precio_dia_adicional,
      vendorCost: comp.vendorCost,
      vendorName: comp.vendorName,
      compositions: comp.items,
      saveToCatalog: comp.saveToCatalog
    };
    return next;
  }
  return [...items, {
    inventoryId: null,
    customName: comp.customName,
    description: comp.description,
    isComposition: true,
    cantidad: 1,
    dias: 1,
    precio_pactado: comp.precio_pactado,
    precio_dia_adicional: comp.precio_dia_adicional,
    clase_asignada: 'A',
    compositions: comp.items,
    saveToCatalog: comp.saveToCatalog
  }];
};

export const saveCustomItem = (items, editing, item) => {
  if (editing) {
    const next = [...items];
    next[editing.index] = { ...next[editing.index], ...item };
    return next;
  }
  return [...items, { inventoryId: null, clase_asignada: 'A', dias: 1, precio_dia_adicional: 0, ...item }];
};
