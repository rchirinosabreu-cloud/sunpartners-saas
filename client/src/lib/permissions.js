// Qué puede hacer la persona en sesión. El servidor decide y lo envía en `user.permissions`
// (catálogo y reglas: server/src/permissions.js). La pantalla solo oculta lo que el servidor negaría.
export const can = (user, key) => Boolean(user) && (user.role === 'ADMIN' || user.permissions?.[key] === true);

// Primera pantalla a la que la persona sí puede entrar (el inicio es de todo el equipo).
export const HOME_PATH = '/';
