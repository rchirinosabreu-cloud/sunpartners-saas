import { dia } from './crmApi';

const TONO_SEMAFORO = { VERDE: 'ok', AMARILLO: 'warn', ROJO: 'bad' };
const PUNTO = { VERDE: 'bg-green-600', AMARILLO: 'bg-accent', ROJO: 'bg-red-600' };

// Semáforo de la oportunidad. El motivo se lee al pasar el cursor; «a mano» avisa que alguien lo fijó.
export const Semaforo = ({ semaforo, corto = false }) => {
  if (!semaforo) return null;
  if (corto) return <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${PUNTO[semaforo.valor]}`} title={semaforo.motivo} aria-label={`Semáforo ${semaforo.valor.toLowerCase()}: ${semaforo.motivo}`} />;
  return (
    <span className={`ui-badge ui-badge-${TONO_SEMAFORO[semaforo.valor]}`} title={semaforo.motivo}>
      {semaforo.valor.toLowerCase()}{semaforo.modo === 'MANUAL' ? ' · a mano' : ''}
    </span>
  );
};

const TONO_ETAPA = { ABIERTA: 'info', APROBADA: 'ok', GANADA: 'ok', CERRADA: 'off' };
export const Etapa = ({ oportunidad }) => <span className={`ui-badge ui-badge-${TONO_ETAPA[oportunidad.grupo] || 'off'}`}>{oportunidad.etapaNombre}</span>;

const TONO_BANDEJA = { VENCIDO: 'text-red-700 font-semibold', HOY: 'text-accent font-semibold' };
export const Seguimiento = ({ oportunidad }) => {
  if (!oportunidad.proximoSeguimiento) return <span className="text-text-muted">Sin fecha</span>;
  return <span className={`whitespace-nowrap ${TONO_BANDEJA[oportunidad.bandeja] || ''}`}>{oportunidad.bandeja === 'HOY' ? 'Hoy' : dia(oportunidad.proximoSeguimiento)}{oportunidad.bandeja === 'VENCIDO' ? ' · vencido' : ''}</span>;
};

export const Campo = ({ etiqueta, children, className = '' }) => (
  <label className={`block ${className}`}>
    <span className="ui-field-label">{etiqueta}</span>
    {children}
  </label>
);

export const Aviso = ({ children }) => (children ? <p className="text-sm font-semibold text-red-700" role="alert">{children}</p> : null);
