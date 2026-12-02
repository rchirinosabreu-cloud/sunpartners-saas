// Pendientes de Tesorería que merecen un aviso en la campana. Solo los recibe quien tiene el módulo
// de Tesorería, y nunca llevan valores: cuentan cosas y mandan a la pantalla donde se resuelven.
const contar = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

const armarAvisos = ({ eventos, cartera, cajaMenor: caja }) => {
  const avisos = [];
  const vencidos = (cartera?.filas || []).filter((f) => f.mas > 0.005).length;
  if (vencidos > 0) {
    avisos.push({ clave: 'cartera', titulo: 'Cartera vencida', detalle: `${contar(vencidos, 'cliente tiene', 'clientes tienen')} cartera de más de 60 días.`, destino: '/tesoreria?seccion=cobrar' });
  }
  const abiertas = eventos?.sinCerrar || 0;
  if (abiertas > 0) {
    const meses = contar(eventos.sinCerrarMeses || 1, 'mes vencido', 'meses vencidos');
    avisos.push({ clave: 'ordenes', titulo: 'Órdenes sin cerrar', detalle: `${contar(abiertas, 'orden', 'órdenes')} de ${meses} ${abiertas === 1 ? 'sigue abierta' : 'siguen abiertas'}.`, destino: '/tesoreria?seccion=eventos' });
  }
  const reloj = caja?.configurada ? caja.reloj : null;
  if (reloj) {
    const detalle = reloj.dias > 0
      ? `El plazo para pedir el reembolso venció hace ${contar(reloj.dias, 'día', 'días')}.`
      : reloj.pct >= caja.politica?.reposicionPctEjecutado ? 'El fondo ya llegó al tope de gasto: toca pedir el reembolso.' : null;
    if (detalle) avisos.push({ clave: 'caja', titulo: 'Caja menor', detalle, destino: '/tesoreria?seccion=caja' });
  }
  return avisos;
};

const avisosTesoreria = async () => {
  // Se cargan aquí para que las reglas de arriba se puedan probar sin base de datos.
  const tesoreria = require('./service');
  const cajaMenor = require('./cajaMenor');
  const [eventos, cartera, caja] = await Promise.all([tesoreria.eventos(), tesoreria.cartera('cobrar'), cajaMenor.analisis()]);
  return { avisos: armarAvisos({ eventos, cartera, cajaMenor: caja }) };
};

module.exports = { armarAvisos, avisosTesoreria };
