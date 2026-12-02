// Encabezado que ordena la tabla al hacer clic, y muestra hacia dónde va el orden.
const Columna = ({ campo, children, num, orden, onOrdenar }) => (
  <th className={num ? 'ui-cell-num' : ''} aria-sort={orden.campo === campo ? (orden.asc ? 'ascending' : 'descending') : 'none'}>
    <button type="button" className={`inline-flex items-center gap-1 uppercase tracking-wide hover:text-text-dark ${orden.campo === campo ? 'text-text-dark' : ''}`} onClick={() => onOrdenar(campo)} data-testid={`tes-orden-${campo}`} title="Ordenar por esta columna">
      {children}{orden.campo === campo && <span aria-hidden="true">{orden.asc ? '↑' : '↓'}</span>}
    </button>
  </th>
);

export default Columna;
