// Resumen de una línea de la remisión de una orden (lo calcula server/src/tesoreria/remision.js).
export const textoRemision = (remision) => {
  if (!remision?.existe) return 'Sin mesa de trabajo todavía';
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  return `${plural(remision.renglones, 'renglón', 'renglones')} · ${plural(remision.unidades, 'unidad', 'unidades')}`;
};
