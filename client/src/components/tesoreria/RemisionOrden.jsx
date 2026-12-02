// Lo que sale al evento según su Mesa de trabajo, visto desde la orden de Tesorería.
// Solo nombres y cantidades; la remisión se imprime y se corrige en la Mesa de trabajo.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import Dialog from '../ui/Dialog';
import { useAuth } from '../../context/AuthContext';
import { can } from '../../lib/permissions';
import { fechaCorta } from './formato';
import { textoRemision } from './remision';

const RemisionOrden = ({ remision, eventoId, ss }) => {
  const [abierta, setAbierta] = useState(false);
  const { user } = useAuth();
  const mesa = can(user, 'cotizaciones') && (
    <Link to={`/cotizaciones/${eventoId}/planeador`} className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline" data-testid="tes-orden-mesa">
      Abrir mesa de trabajo <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
    </Link>
  );
  return (
    <>
      <h4 className="ui-label mb-1 mt-6 text-primary">Logística</h4>
      <div className="flex items-center gap-2 border-b border-border-color py-2 text-sm">
        {remision?.existe
          ? <button type="button" className="text-left text-xs font-semibold uppercase tracking-wide text-primary hover:underline" onClick={() => setAbierta(true)} data-testid="tes-orden-remision">Remisión</button>
          : <span className="ui-label">Remisión</span>}
        <span className="ml-auto text-right text-text-dark" data-testid="tes-orden-remision-resumen">{textoRemision(remision)}</span>
      </div>
      {mesa && <div className="mt-2">{mesa}</div>}
      {abierta && (
        <Dialog onClose={() => setAbierta(false)} title={`Remisión — SS ${ss}`} subtitle={remision.actualizadaEn ? `Mesa de trabajo actualizada el ${fechaCorta(remision.actualizadaEn)}` : null} icon="local_shipping" size="lg"
          footer={<>{mesa && <span className="mr-auto">{mesa}</span>}<button type="button" className="ui-btn ui-btn-secondary" onClick={() => setAbierta(false)}>Cerrar</button></>}>
          {remision.bloques.map((b) => (
            <section key={b.clave} className="mb-5 last:mb-0">
              <h4 className="ui-label mb-2">{b.titulo}</h4>
              <div className="ui-table-wrap"><table className="ui-table ui-table-dense">
                <thead><tr><th>Concepto</th><th>Descripción</th><th className="ui-cell-num">Cant.</th></tr></thead>
                <tbody>{b.lineas.map((l, i) => <tr key={i}><td className="ui-cell-strong">{l.nombre}</td><td className="ui-cell-muted">{l.detalle || '—'}</td><td className="ui-cell-num">{l.cantidad}</td></tr>)}</tbody>
              </table></div>
            </section>
          ))}
        </Dialog>
      )}
    </>
  );
};

export default RemisionOrden;
