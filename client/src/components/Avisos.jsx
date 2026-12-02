// La campana de arriba. Hoy trae los pendientes de Tesorería, y solo a quien tiene ese módulo:
// las cifras de Tesorería son confidenciales, así que los avisos cuentan cosas y no llevan valores.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { can } from '../lib/permissions';

const ICONOS = { cartera: 'request_quote', ordenes: 'event_busy', caja: 'savings' };

const Avisos = () => {
  const { user } = useAuth();
  const [avisos, setAvisos] = useState([]);
  const [abierto, setAbierto] = useState(false);
  const caja = useRef(null);
  const conTesoreria = can(user, 'tesoreria');

  useEffect(() => {
    if (!conTesoreria) return undefined;
    let vigente = true;
    axios.get('/api/tesoreria/avisos', { withCredentials: true })
      .then((r) => { if (vigente) setAvisos(Array.isArray(r.data?.avisos) ? r.data.avisos : []); })
      .catch(() => { if (vigente) setAvisos([]); });
    return () => { vigente = false; };
  }, [conTesoreria]);

  useEffect(() => {
    if (!abierto) return undefined;
    const fuera = (e) => { if (caja.current && !caja.current.contains(e.target)) setAbierto(false); };
    const tecla = (e) => { if (e.key === 'Escape') setAbierto(false); };
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', tecla); };
  }, [abierto]);

  const visibles = conTesoreria ? avisos : [];
  const nombre = visibles.length ? `Avisos: ${visibles.length} ${visibles.length === 1 ? 'pendiente' : 'pendientes'}` : 'Avisos';
  return (
    <div className="relative" ref={caja}>
      <button type="button" aria-label={nombre} title={nombre} aria-expanded={abierto} aria-haspopup="true" onClick={() => setAbierto(!abierto)} data-testid="avisos-campana"
        className="relative flex size-11 items-center justify-center rounded border border-zinc-200 text-zinc-500 transition-colors hover:bg-zinc-50 hover:text-zinc-900 lg:size-9">
        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">notifications</span>
        {visibles.length > 0 && <span className="absolute right-2 top-2 size-2 rounded-full bg-alert" data-testid="avisos-punto" />}
      </button>
      {abierto && (
        <div className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-border-color bg-surface shadow-lg" data-testid="avisos-panel">
          <p className="ui-label border-b border-border-color px-4 py-3">Avisos</p>
          {visibles.length === 0
            ? <p className="px-4 py-5 text-sm text-text-muted">No tienes avisos pendientes.</p>
            : (
              <ul>
                {visibles.map((a) => (
                  <li key={a.clave} className="border-b border-border-color last:border-b-0">
                    <Link to={a.destino} onClick={() => setAbierto(false)} className="flex items-start gap-3 px-4 py-3 hover:bg-background-light">
                      <span className="material-symbols-outlined mt-0.5 text-[20px] text-primary" aria-hidden="true">{ICONOS[a.clave] || 'notifications'}</span>
                      <span><span className="block text-sm font-semibold text-text-dark">{a.titulo}</span><span className="block text-sm text-text-muted">{a.detalle}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
        </div>
      )}
    </div>
  );
};

export default Avisos;
