// Pestaña Bancos como la arma Qoda (_renderTesoreriaBancos): cuentas del negocio con su estado de
// conciliación, cuentas personales con los recaudos del mes, lo que es de terceros y el disponible libre.
const prisma = require('../db');
const { esCuentaCaja } = require('./asientos');
const { cuentaSugerida } = require('./conciliacion');

const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
// Lo que está en las cuentas pero no es de la empresa. El IVA descontable resta porque es a favor.
const DE_TERCEROS = [['2408', 1], ['2410', -1], ['2365', 1], ['2815', 1], ['2430', 1]];

// Estado de una cuenta de banco frente a su extracto: qué paso sigue y cuánto falta.
const estadoDe = (movimientos, saldoSistema) => {
  const meses = [...new Set(movimientos.map((m) => m.fecha.toISOString().slice(0, 7)))].sort();
  const pendientes = movimientos.filter((m) => !m.conciliacionId);
  const cargosSinImputar = pendientes.filter((m) => cuentaSugerida(m.descripcion)).length;
  const ultimo = movimientos[movimientos.length - 1];
  // Como Qoda: con extracto cargado siempre hay saldo del banco; si el archivo no lo trae, cuenta como cero.
  const saldoBanco = ultimo ? Number(ultimo.saldo) || 0 : null;
  const paso = !movimientos.length ? 'cargar' : cargosSinImputar ? 'imputar' : pendientes.length ? 'conciliar' : 'listo';
  return {
    movimientos: movimientos.length, meses, pendientes: pendientes.length, conciliados: movimientos.length - pendientes.length, cargosSinImputar,
    saldoBanco, saldoSistema, diferencia: saldoBanco === null ? null : redondear(saldoSistema - saldoBanco),
    paso, accion: { cargar: 'Cargar extracto', imputar: 'Imputar cargos bancarios', conciliar: 'Conciliar', listo: 'Ver conciliación' }[paso],
    detalle: !movimientos.length ? 'sin extracto cargado' : cargosSinImputar ? `${cargosSinImputar} cargos sin imputar` : pendientes.length ? `${pendientes.length} sin conciliar` : 'conciliada'
  };
};

const bancos = async (hoyDado = null) => {
  const hoy = hoyDado || new Date(Date.now() - 5 * 3600000);
  const inicio = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), 1));
  const fin = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() + 1, 0));
  const vigente = { documento: { anulado: false } };
  const [cuentas, sumas, delMes, extractos] = await Promise.all([
    prisma.cuentaContable.findMany({ orderBy: { codigo: 'asc' } }),
    prisma.lineaAsiento.groupBy({ by: ['cuenta'], where: vigente, _sum: { debito: true, credito: true } }),
    prisma.lineaAsiento.groupBy({ by: ['cuenta'], where: { ...vigente, fecha: { gte: inicio, lte: fin } }, _sum: { debito: true } }),
    prisma.movimientoBanco.findMany({ orderBy: [{ fecha: 'asc' }, { createdAt: 'asc' }, { orden: 'asc' }], select: { cuenta: true, fecha: true, descripcion: true, saldo: true, conciliacionId: true } })
  ]);
  const deudor = (codigo) => { const s = sumas.find((f) => f.cuenta === codigo)?._sum || {}; return redondear((s.debito || 0) - (s.credito || 0)); };
  const cajas = cuentas.filter((c) => esCuentaCaja(c.codigo) && !c.esPadre && c.activa);
  const filas = [
    ...cajas.filter((c) => !c.personal).map((c) => {
      const saldo = deudor(c.codigo);
      const base = { codigo: c.codigo, nombre: c.nombre, numero: c.numero || '', personal: false, valor: saldo };
      if (c.codigo === '1105') return { ...base, detalle: 'efectivo · no se concilia', nota: 'El efectivo no tiene extracto bancario: no se concilia.' };
      const estado = estadoDe(extractos.filter((m) => m.cuenta === c.codigo), saldo);
      if (c.cajaMenor) return { ...base, detalle: estado.detalle, nota: 'Fondo de caja menor: Nequi no entrega extracto, no es conciliable. Su control es el arqueo, en la pestaña Caja menor.' };
      return { ...base, detalle: estado.detalle, estado };
    }),
    ...cajas.filter((c) => c.personal).map((c) => ({ codigo: c.codigo, nombre: c.nombre, numero: c.numero || '', personal: true, valor: redondear(delMes.find((f) => f.cuenta === c.codigo)?._sum.debito || 0), detalle: `recaudos de ${MESES[hoy.getUTCMonth()]}`, nota: 'Cuenta personal: no se concilia contra extracto.' }))
  ];
  const total = redondear(filas.filter((f) => !f.personal).reduce((s, f) => s + f.valor, 0));
  let ajeno = 0; const detalleAjeno = [];
  for (const [codigo, signo] of DE_TERCEROS) {
    const valor = signo > 0 ? -deudor(codigo) : deudor(codigo);
    if (Math.abs(valor) < 0.01) continue;
    ajeno += signo * valor;
    if (signo > 0) detalleAjeno.push({ nombre: cuentas.find((c) => c.codigo === codigo)?.nombre || codigo, valor });
  }
  ajeno = redondear(ajeno);
  return { cuentas: filas, total, ajeno, detalleAjeno, libre: redondear(total - ajeno) };
};

module.exports = { bancos, estadoDe };
