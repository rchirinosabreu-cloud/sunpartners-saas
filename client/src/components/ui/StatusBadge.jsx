// Etiqueta de estado única. El tono sale del significado, no de cada pantalla.
const TONES = {
  ACTIVO: 'ok', ACTIVA: 'ok', APROBADA: 'ok', FORMALIZADA: 'ok', FINALIZADA: 'ok',
  ENVIADA: 'info', 'PORTAL ACTIVO': 'info',
  'PENDIENTE OC': 'warn', PENDIENTE: 'warn', MANTENIMIENTO: 'warn', 'EN AJUSTES': 'warn',
  CANCELADA: 'bad', RECHAZADA: 'bad', DANADO: 'bad', 'DAÑADO': 'bad', BAJA: 'bad',
  BORRADOR: 'off', INACTIVO: 'off', INACTIVA: 'off', ARCHIVADA: 'off',
};

export const toneFor = (label) => TONES[String(label || '').toUpperCase().replace(/_/g, ' ')] || 'off';

const StatusBadge = ({ children, tone, className = '' }) => {
  const label = typeof children === 'string' ? children.replace(/_/g, ' ') : children;
  return <span className={`ui-badge ui-badge-${tone || toneFor(children)} ${className}`}>{label}</span>;
};

export default StatusBadge;
