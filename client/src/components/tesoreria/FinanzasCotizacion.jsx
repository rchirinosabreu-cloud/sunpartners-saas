import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import StatusBadge from '../ui/StatusBadge';
import { dinero } from './formato';
import { finanzasDeLaCotizacion } from './finanzasCotizacion';

const Renglon = ({ nombre, valor, fuerte, alerta }) => (
  <div className="flex items-baseline justify-between gap-4 border-b border-border-color py-2 text-sm last:border-b-0">
    <dt className="ui-label">{nombre}</dt>
    <dd className={`tabular-nums ${fuerte ? 'font-semibold' : ''} ${alerta ? 'text-brand-alert' : 'text-text-dark'}`} data-testid={`fin-${nombre.toLowerCase().replace(/\s+/g, '-')}`}>{valor}</dd>
  </div>
);

// Tarjeta de la cotización con su plata según Tesorería: lo facturado, lo que falta por cobrar, los costos
// y el resultado. Solo la ve quien tiene el módulo de Tesorería; las cifras son las mismas de la orden allá.
const FinanzasCotizacion = ({ quotationId }) => {
  const [finanzas, setFinanzas] = useState(null);
  useEffect(() => {
    let vigente = true;
    axios.get(`/api/tesoreria/eventos/${quotationId}`, { withCredentials: true })
      .then(({ data }) => { if (vigente) setFinanzas(finanzasDeLaCotizacion(data)); })
      .catch(() => { if (vigente) setFinanzas(null); });
    return () => { vigente = false; };
  }, [quotationId]);
  if (!finanzas) return null;

  return (
    <section className="ui-card p-6" data-testid="cotizacion-finanzas">
      <h3 className="mb-4 flex items-center gap-2 text-xs font-semibold tracking-widest text-zinc-500">
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">account_balance</span>
        Tesorería
        {finanzas.estado && <StatusBadge tone={finanzas.estado === 'ANULADA' ? 'bad' : finanzas.estado === 'CERRADO' ? 'ok' : 'info'} className="ml-auto">{finanzas.estado}</StatusBadge>}
      </h3>
      {!finanzas.hayMovimientos ? (
        <p className="text-sm text-text-muted">Todavía no tiene documentos en Tesorería.</p>
      ) : (
        <dl>
          <Renglon nombre="Facturado" valor={dinero(finanzas.facturado)} />
          {finanzas.porFacturar > 0 && <Renglon nombre="Por facturar" valor={dinero(finanzas.porFacturar)} />}
          <Renglon nombre="Por cobrar" valor={dinero(finanzas.porCobrar)} alerta={finanzas.porCobrar > 0} />
          <Renglon nombre="Costos" valor={dinero(finanzas.costos)} />
          {finanzas.porPagar !== 0 && <Renglon nombre="Por pagar" valor={dinero(finanzas.porPagar)} />}
          <Renglon nombre="Resultado" valor={`${dinero(finanzas.resultado)}${finanzas.margen === null ? '' : ` · ${String(finanzas.margen).replace('.', ',')} %`}`} fuerte alerta={finanzas.resultado < 0} />
        </dl>
      )}
      <Link to="/tesoreria" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
        Abrir Tesorería<span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
      </Link>
    </section>
  );
};

export default FinanzasCotizacion;
