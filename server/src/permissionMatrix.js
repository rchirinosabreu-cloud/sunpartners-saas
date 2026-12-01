// Escribe docs/MATRIZ_DE_PERMISOS.md a partir del catálogo de permisos y de las rutas registradas.
// Se regenera con `npm run permisos:matriz`; una prueba falla si el documento quedó viejo.
const { MODULES, EXTRAS, ROLES, presetPermissions } = require('./permissions');
const { routeInventory } = require('./routeInventory');

const ROLE_NAMES = { ADMIN: 'Administrador', EDITOR: 'Editor', CONSULTOR: 'Consultor' };
const labels = Object.fromEntries([...MODULES, ...EXTRAS].map((item) => [item.key, item.label]));

const describeGuards = (route) => {
  if (!route.session) return 'Pública';
  return route.guards.map((guard) => {
    if (guard.tipo === 'admin') return 'Solo administrador';
    if (guard.tipo === 'equipo') return 'Todo el equipo';
    return guard.claves.map((key) => `\`${key}\``).join(' o ');
  }).join(' + ');
};

const renderMatrix = () => {
  const routes = routeInventory();
  const lines = [
    '# Matriz de permisos',
    '',
    'Este documento se genera solo (`npm run permisos:matriz`) a partir de `server/src/permissions.js` y de las rutas que Express tiene registradas. No se edita a mano.',
    '',
    '## Cómo funciona',
    '',
    '- Cada persona tiene un **rol** (Administrador, Editor o Consultor) y unas **casillas** por módulo que se marcan en Equipo.',
    '- El **administrador** entra a todo, siempre. Solo un administrador crea o edita personas y cambia los ajustes generales.',
    '- Al elegir un rol, Equipo propone las casillas de la tabla de abajo. Después se pueden marcar o desmarcar persona por persona.',
    '- Una persona sin casillas guardadas tiene las que propone su rol.',
    '- El servidor lee el rol y las casillas de la base en cada petición: un cambio en Equipo vale de inmediato.',
    '- Quien tiene Cotizaciones puede leer clientes, bodega y catálogo aunque no tenga esos módulos, porque los necesita para cotizar.',
    '',
    '## Lo que propone cada rol',
    '',
    `| Casilla | Clave | ${ROLES.map((role) => ROLE_NAMES[role]).join(' | ')} |`,
    `|---|---|${ROLES.map(() => '---').join('|')}|`,
    ...[...MODULES, ...EXTRAS].map((item) => `| ${item.label} | \`${item.key}\` | ${ROLES.map((role) => (presetPermissions(role)[item.key] ? 'Sí' : 'No')).join(' | ')} |`),
    '',
    '## Reglas que dependen del registro',
    '',
    '- **Cotizaciones.** Editar el contenido o el estado de una cotización exige ser quien la creó, o tener `cotizaciones-todas`. Un consultor con Cotizaciones ve solo las suyas, salvo que tenga `cotizaciones-todas`.',
    '- **Anuncios.** Los borra su autor o un administrador.',
    '- **Foto de perfil.** Cada persona cambia la suya; la de otra persona, solo un administrador.',
    '- **Rol propio.** Un administrador no puede quitarse a sí mismo el rol de administrador.',
    '',
    `## Rutas de la API (${routes.length})`,
    '',
    '`a o b`: basta una de las dos casillas. `a + b`: hacen falta las dos.',
    '',
    '| Método | Ruta | Quién puede |',
    '|---|---|---|',
    ...routes.map((route) => `| ${route.method} | \`${route.path}\` | ${describeGuards(route)} |`),
    '',
    'Las casillas se llaman así en pantalla: ' + Object.entries(labels).map(([key, label]) => `\`${key}\` = ${label}`).join('; ') + '.',
    ''
  ];
  return lines.join('\n');
};

module.exports = { renderMatrix };
