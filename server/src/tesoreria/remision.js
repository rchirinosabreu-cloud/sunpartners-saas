// Lo que sale a un evento según su Mesa de trabajo, resumido para la orden de Tesorería.
// Usa los mismos bloques y el mismo orden que imprime la remisión (client/src/utils/pdfGenerator.js).
// Solo nombres y cantidades: los costos y proveedores planeados se quedan en la Mesa de trabajo.
const BLOQUES = [
  ['EQUIPAMIENTO', 'Inventario asignado al evento'],
  ['HERRAMIENTAS', 'Otras herramientas y equipos de preproducción'],
  ['INSUMOS', 'Materiales e insumos'],
  ['TRANSPORTE', 'Transporte'],
  ['OTROS', 'Otros']
];
const CONOCIDOS = new Set(BLOQUES.map(([clave]) => clave));

// Igual que la Mesa de trabajo: una cantidad vacía o inválida vale una unidad.
const cantidadDe = (m) => parseInt(m.cantidad, 10) || 1;

const resumenRemision = (planning) => {
  const materiales = (Array.isArray(planning?.materiales) ? planning.materiales : [])
    .filter((m) => m && String(m.nombre || '').trim());
  if (materiales.length === 0) return { existe: false, renglones: 0, unidades: 0, bloques: [], actualizadaEn: null };
  const bloques = BLOQUES.map(([clave, titulo]) => {
    const lineas = materiales
      .filter((m) => (CONOCIDOS.has(m.category) ? m.category : 'OTROS') === clave)
      .map((m) => ({ nombre: String(m.nombre).trim(), detalle: String(m.notas || '').trim(), cantidad: cantidadDe(m) }));
    return { clave, titulo, renglones: lineas.length, unidades: lineas.reduce((suma, l) => suma + l.cantidad, 0), lineas };
  }).filter((b) => b.renglones > 0);
  return {
    existe: true,
    renglones: bloques.reduce((suma, b) => suma + b.renglones, 0),
    unidades: bloques.reduce((suma, b) => suma + b.unidades, 0),
    bloques,
    actualizadaEn: planning.updatedAt || null
  };
};

module.exports = { resumenRemision };
