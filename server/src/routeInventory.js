// Inventario de las rutas de la API tal como Express las tiene registradas: método, dirección, si piden
// sesión y qué permiso exigen. De aquí salen docs/MATRIZ_DE_PERMISOS.md y la prueba que recorre cada ruta.
const { authMiddleware } = require('./middleware/auth');
const { hasPermission, ROLES } = require('./permissions');

// Dónde monta app.js cada archivo de rutas. La prueba comprueba que coincide con app.js.
const MOUNTS = Object.freeze({
  '/api/auth': 'auth',
  '/api/inventory': 'inventory',
  '/api/clients': 'clients',
  '/api/quotations': 'quotations',
  '/api/users': 'users',
  '/api/tasks': 'tasks',
  '/api/announcements': 'announcements',
  '/api/settings': 'settings',
  '/api/crm': 'crm',
  '/api/tesoreria': 'tesoreria'
});

const routeInventory = () => {
  const routes = [];
  for (const [prefix, file] of Object.entries(MOUNTS)) {
    const router = require(`./routes/${file}`);
    let sessionForAll = false;
    for (const layer of router.stack) {
      if (!layer.route) {
        if (layer.handle === authMiddleware) sessionForAll = true;
        continue;
      }
      const handlers = layer.route.stack.map((item) => item.handle);
      const guards = handlers.map((handler) => handler.permiso).filter(Boolean);
      for (const method of Object.keys(layer.route.methods)) {
        routes.push({
          method: method.toUpperCase(),
          path: `${prefix}${layer.route.path === '/' ? '' : layer.route.path}`,
          session: sessionForAll || handlers.includes(authMiddleware),
          guards
        });
      }
    }
  }
  return routes.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
};

// ¿Pasa esta persona los guardianes de la ruta? Todos los guardianes deben dejarla pasar.
const allowsUser = (route, user) => route.guards.every((guard) => {
  if (guard.tipo === 'admin') return user?.role === 'ADMIN';
  if (guard.tipo === 'equipo') return ROLES.includes(user?.role);
  return guard.claves.some((key) => hasPermission(user, key));
});

module.exports = { MOUNTS, routeInventory, allowsUser };
