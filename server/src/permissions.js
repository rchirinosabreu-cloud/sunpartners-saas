// Una sola lista de permisos para toda la plataforma. De aquí salen las casillas de la ventana de Equipo,
// lo que propone cada rol, lo que se guarda en `User.modulePermissions` y la decisión de quién entra,
// en el servidor y en la pantalla. Un módulo nuevo se añade aquí. Regla completa: docs/MATRIZ_DE_PERMISOS.md.
//
// `roles`: qué roles lo traen marcado al elegir el rol. El administrador entra siempre a todo.
// Los valores de `roles` reproducen lo que cada rol podía hacer antes de este sistema (1 de diciembre de 2026),
// así que una persona sin permisos guardados no gana ni pierde nada.

const ROLES = Object.freeze(['ADMIN', 'EDITOR', 'CONSULTOR']);
const TODOS = ['EDITOR', 'CONSULTOR'];

const MODULES = Object.freeze([
  { key: 'cotizaciones', label: 'Cotizaciones', path: '/cotizaciones', roles: ['EDITOR'] },
  { key: 'tareas', label: 'Tasks', path: '/tasks', roles: TODOS },
  { key: 'inventario', label: 'Bodega', path: '/inventario', roles: TODOS },
  { key: 'comercial', label: 'Catálogo', path: '/comercial', roles: TODOS },
  { key: 'clientes', label: 'Clientes', path: '/clientes', roles: TODOS },
  { key: 'crm', label: 'CRM', path: '/crm', roles: [] },
  { key: 'equipo', label: 'Equipo', path: '/equipo', roles: ['EDITOR'] },
  { key: 'tesoreria', label: 'Tesorería', path: '/tesoreria', roles: [] }
].map((item) => Object.freeze(item)));

// Casillas sin entrada propia en el menú: acciones delicadas dentro de un módulo.
// `requires`: basta tener uno de esos módulos para que la casilla se ofrezca y cuente.
const EXTRAS = Object.freeze([
  { key: 'cotizaciones-todas', label: 'Editar y archivar cotizaciones de cualquier persona', hint: 'Sin esta casilla solo edita las suyas.', requires: ['cotizaciones'], roles: [] },
  { key: 'inventario-borrar', label: 'Borrar productos de bodega y catálogo', requires: ['inventario', 'comercial'], roles: ['EDITOR'] },
  { key: 'clientes-borrar', label: 'Borrar clientes', requires: ['clientes'], roles: [] },
  { key: 'tareas-borrar', label: 'Borrar tareas', requires: ['tareas'], roles: ['EDITOR'] },
  { key: 'tesoreria-registrar', label: 'Registrar y editar en Tesorería', hint: 'Sin esta casilla solo consulta.', requires: ['tesoreria'], roles: [] },
  { key: 'tesoreria-anular', label: 'Anular, cerrar y deshacer en Tesorería', hint: 'Anular documentos y órdenes, cerrar o reabrir órdenes y deshacer conciliaciones.', requires: ['tesoreria'], roles: [] }
].map((item) => Object.freeze(item)));

const PERMISSION_KEYS = Object.freeze([...MODULES, ...EXTRAS].map((item) => item.key));
const KNOWN_KEYS = new Set(PERMISSION_KEYS);

const presetPermissions = (role) => Object.fromEntries(
  [...MODULES, ...EXTRAS].map((item) => [item.key, role === 'ADMIN' || item.roles.includes(role)])
);

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// Una casilla extra solo cuenta si la persona tiene alguno de sus módulos.
const dropOrphanExtras = (permissions) => {
  for (const extra of EXTRAS) {
    if (!extra.requires.some((key) => permissions[key])) permissions[extra.key] = false;
  }
  return permissions;
};

const effectivePermissions = (user) => {
  if (!user || !ROLES.includes(user.role)) return Object.fromEntries(PERMISSION_KEYS.map((key) => [key, false]));
  const preset = presetPermissions(user.role);
  if (user.role === 'ADMIN' || !isPlainObject(user.modulePermissions)) return preset;
  const merged = { ...preset };
  for (const key of PERMISSION_KEYS) {
    if (typeof user.modulePermissions[key] === 'boolean') merged[key] = user.modulePermissions[key];
  }
  return dropOrphanExtras(merged);
};

const hasPermission = (user, key) => KNOWN_KEYS.has(key) && effectivePermissions(user)[key] === true;

// Lo que llega del formulario de Equipo: solo claves del catálogo, solo verdadero o falso.
const sanitizePermissions = (input) => {
  if (!isPlainObject(input)) return null;
  const clean = Object.fromEntries(PERMISSION_KEYS.map((key) => [key, Object.hasOwn(input, key) && input[key] === true]));
  return dropOrphanExtras(clean);
};

const deny = (res) => res.status(403).json({ error: 'No tienes permiso para esta acción.', message: 'No tienes permiso para esta acción.' });

// Deja pasar a quien tenga al menos uno de los permisos nombrados.
const requirePermission = (...keys) => {
  const unknown = keys.filter((key) => !KNOWN_KEYS.has(key));
  if (keys.length === 0 || unknown.length > 0) throw new Error(`Permiso desconocido en requirePermission: ${unknown.join(', ') || '(ninguno)'}`);
  const guard = (req, res, next) => (keys.some((key) => hasPermission(req.user, key)) ? next() : deny(res));
  // Etiqueta que lee el inventario de rutas (server/src/routeInventory.js) para la matriz y sus pruebas.
  guard.permiso = { tipo: 'permiso', claves: keys };
  return guard;
};

const requireAdmin = (req, res, next) => (req.user?.role === 'ADMIN' ? next() : deny(res));
requireAdmin.permiso = { tipo: 'admin' };

// Rutas de todo el equipo: cualquier persona con sesión y un rol conocido.
const todoElEquipo = (req, res, next) => (ROLES.includes(req.user?.role) ? next() : deny(res));
todoElEquipo.permiso = { tipo: 'equipo' };

const permissionCatalog = () => ({
  modules: MODULES.map(({ key, label, path }) => ({ key, label, path })),
  extras: EXTRAS.map(({ key, label, hint, requires }) => ({ key, label, hint: hint || null, requires })),
  presets: Object.fromEntries(ROLES.map((role) => [role, presetPermissions(role)]))
});

module.exports = {
  ROLES, MODULES, EXTRAS, PERMISSION_KEYS, presetPermissions, effectivePermissions, hasPermission,
  sanitizePermissions, requirePermission, requireAdmin, todoElEquipo, permissionCatalog
};
