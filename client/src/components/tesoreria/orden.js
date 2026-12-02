// Orden de las tablas de tesorería: un solo criterio para todas, como en Qoda.
const comparable = (valor) => (typeof valor === 'number' ? valor : valor === true ? 1 : valor === false ? 0 : String(valor ?? '').toLowerCase());

export const ordenarFilas = (filas, orden, calculados = {}) => {
  if (!orden?.campo) return filas;
  const valorDe = calculados[orden.campo] || ((fila) => fila[orden.campo]);
  const sentido = orden.asc ? 1 : -1;
  return filas.slice().sort((x, y) => {
    const a = comparable(valorDe(x));
    const b = comparable(valorDe(y));
    return (a < b ? -1 : a > b ? 1 : 0) * sentido;
  });
};

export const siguienteOrden = (orden, campo) => ({ campo, asc: orden.campo === campo ? !orden.asc : true });
