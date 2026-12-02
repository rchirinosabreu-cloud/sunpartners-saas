// Dentro de Tesorería, entrar deja consultar. Registrar y anular tienen cada uno su casilla en Equipo.
// El servidor decide (server/src/routes/tesoreria.js); aquí solo se oculta lo que el servidor negaría.
import { useAuth } from '../../context/AuthContext';
import { can } from '../../lib/permissions';

export const permisosTesoreria = (user) => {
  const registra = can(user, 'tesoreria-registrar');
  const anula = can(user, 'tesoreria-anular');
  return { registra, anula, soloConsulta: !registra && !anula };
};

export const usePermisosTesoreria = () => permisosTesoreria(useAuth().user);

// Envuelven un botón: no se pinta para quien no tiene la casilla.
export const SiRegistra = ({ children }) => (usePermisosTesoreria().registra ? children : null);
export const SiAnula = ({ children }) => (usePermisosTesoreria().anula ? children : null);
