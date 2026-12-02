import { useEffect, useState } from 'react';
import { crm, dia, dinero, nombreDe } from './crmApi';
import { Semaforo, Etapa, Seguimiento, Aviso } from './piezas';

// Todas las oportunidades en una tabla, con filtros. «Ver archivadas» muestra las que se sacaron del tablero.
const Lista = ({ catalogos, version, buscar, onAbrir }) => {
  const [filtros, setFiltros] = useState({ etapa: '', origen: '', responsableId: '', semaforo: '' });
  const [archivadas, setArchivadas] = useState(false);
  const [filas, setFilas] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const consulta = Object.fromEntries(Object.entries({ ...filtros, buscar: buscar.trim(), archivadas: archivadas ? '1' : '' }).filter(([, valor]) => valor));
    const espera = setTimeout(() => crm.listar(consulta).then((lista) => { setFilas(lista); setError(''); }).catch((fallo) => setError(fallo.message)), 200);
    return () => clearTimeout(espera);
  }, [filtros, buscar, archivadas, version]);

  const filtro = (nombre, etiqueta, opciones) => (
    <select className="ui-input" style={{ width: 'auto', minWidth: 190 }} aria-label={etiqueta} value={filtros[nombre]} onChange={(e) => setFiltros((f) => ({ ...f, [nombre]: e.target.value }))} data-testid={`crm-filtro-${nombre}`}>
      <option value="">{etiqueta}</option>
      {opciones.map(([valor, nombreOpcion]) => <option key={valor} value={valor}>{nombreOpcion}</option>)}
    </select>
  );

  return (
    <div className="space-y-4" data-testid="crm-lista">
      <div className="flex flex-wrap items-center gap-2">
        {filtro('etapa', 'Todas las etapas', catalogos.etapas.map((e) => [e.valor, e.nombre]))}
        {filtro('origen', 'Todos los orígenes', catalogos.origenes.map((o) => [o.valor, o.nombre]))}
        {filtro('responsableId', 'Todos los responsables', [['NADIE', 'Sin responsable'], ...catalogos.responsables.map((r) => [r.id, r.nombre])])}
        {filtro('semaforo', 'Todos los colores', catalogos.semaforos.map((s) => [s.valor, s.nombre]))}
        <button type="button" className="ui-btn ui-btn-secondary ml-auto" onClick={() => setArchivadas((valor) => !valor)} data-testid="crm-ver-archivadas">
          {archivadas ? 'Volver a las vigentes' : 'Ver archivadas'}
        </button>
      </div>
      <Aviso>{error}</Aviso>
      <div className="ui-table-wrap">
        <table className="ui-table">
          <thead>
            <tr>
              <th>Oportunidad</th><th>Evento</th><th>Etapa</th><th>Semáforo</th><th>Responsable</th><th>Próxima acción</th><th>Seguimiento</th><th className="ui-cell-num">Valor</th>
            </tr>
          </thead>
          <tbody>
            {!filas ? <tr><td colSpan="8" className="ui-table-empty">Cargando…</td></tr>
              : filas.length === 0 ? <tr><td colSpan="8" className="ui-table-empty">{archivadas ? 'No hay oportunidades archivadas.' : 'No hay oportunidades con esos filtros.'}</td></tr>
                : filas.map((o) => (
                  <tr key={o.id} className="cursor-pointer" onClick={() => onAbrir(o.id)} data-testid="crm-fila">
                    <td>
                      <span className="ui-cell-strong block">{o.nombre}</span>
                      <span className="ui-cell-muted text-xs">{o.codigo} · {nombreDe(catalogos.origenes, o.origen)}{o.empresa && o.contacto ? ` · ${o.contacto}` : ''}</span>
                    </td>
                    <td><span className="block">{o.tipoEvento || <span className="ui-cell-muted">Por definir</span>}</span><span className="ui-cell-muted text-xs">{dia(o.fechaEvento)}</span></td>
                    <td><Etapa oportunidad={o} /></td>
                    <td><Semaforo semaforo={o.semaforo} /></td>
                    <td>{o.responsable?.nombre || <span className="ui-cell-muted">Sin responsable</span>}</td>
                    <td className="max-w-56 truncate">{o.proximaAccion || <span className="ui-cell-muted">Sin definir</span>}</td>
                    <td>{o.bandeja ? <Seguimiento oportunidad={o} /> : <span className="ui-cell-muted">No aplica</span>}</td>
                    <td className="ui-cell-num">{dinero(o.valorEstimado)}</td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default Lista;
