import { useEffect, useState } from 'react';
import { crm } from './crmApi';
import { Semaforo, Seguimiento, Aviso } from './piezas';

// El trabajo del día: a quién hay que escribirle o llamar, lo vencido primero.
const Seguimientos = ({ catalogos, version, buscar, onAbrir }) => {
  const [bandejas, setBandejas] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { crm.seguimientos().then(setBandejas).catch((fallo) => setError(fallo.message)); }, [version]);
  if (!bandejas) return error ? <Aviso>{error}</Aviso> : <p className="ui-table-empty">Cargando…</p>;
  const texto = buscar.trim().toLowerCase();
  const coincide = (o) => !texto || [o.nombre, o.contacto, o.empresa, o.proximaAccion].some((v) => String(v || '').toLowerCase().includes(texto));

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-4" data-testid="crm-seguimientos">
      {catalogos.bandejas.map((bandeja) => {
        const lista = (bandejas[bandeja.valor] || []).filter(coincide);
        return (
          <section key={bandeja.valor} className="ui-card p-3" data-testid={`crm-bandeja-${bandeja.valor}`}>
            <h3 className="flex items-center justify-between px-1 pb-2 text-sm font-semibold text-text-dark">
              <span>{bandeja.nombre}</span><span className="tabular-nums text-text-muted">{lista.length}</span>
            </h3>
            <ul className="space-y-2">
              {lista.map((o) => (
                <li key={o.id}>
                  <button type="button" onClick={() => onAbrir(o.id)} className="block w-full rounded-lg border border-border-color p-3 text-left transition-colors hover:bg-zinc-50">
                    <span className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-sm font-semibold text-text-dark">{o.nombre}</span><Semaforo semaforo={o.semaforo} corto />
                    </span>
                    <span className="mt-1 block truncate text-sm text-text-dark">{o.proximaAccion || 'Definir la próxima acción'}</span>
                    <span className="mt-1 flex items-center justify-between gap-2 text-xs text-text-muted">
                      <span className="truncate">{o.etapaNombre}{o.responsable ? ` · ${o.responsable.nombre}` : ''}</span><Seguimiento oportunidad={o} />
                    </span>
                  </button>
                </li>
              ))}
              {lista.length === 0 && <li className="px-1 py-4 text-center text-xs text-text-muted">Nada pendiente</li>}
            </ul>
          </section>
        );
      })}
    </div>
  );
};

export default Seguimientos;
