// Las cuatro cajas de arriba de Qoda (_renderResumenFinanciero): flujo de caja, capital de trabajo,
// distribución del superávit y depósitos, cada una con la tabla que abre "Ver análisis".
const { esCuentaCaja, redondear } = require('./asientos');

const calcular = ({ cuentas, por1305 }) => {
  const saldos = new Map(cuentas.map((c) => [c.codigo, c.saldo || 0]));
  const S = (codigo) => saldos.get(codigo) || 0;
  const cajas = cuentas.filter((c) => esCuentaCaja(c.codigo) && !c.esPadre);
  const negocio = cajas.filter((c) => !c.personal);
  const personales = cajas.filter((c) => c.personal);
  const suma = (lista) => redondear(lista.reduce((s, c) => s + (c.saldo || 0), 0));
  const disponible = suma(cajas);
  const dispOperativo = suma(negocio);
  const dispPersonal = suma(personales);

  // La cartera se parte: lo que deben los clientes es activo; lo recibido de más es un anticipo, pasivo.
  let cxc = 0; let anticiposClientes = 0;
  Object.values(por1305).forEach((v) => { if (v > 0.01) cxc += v; else if (v < -0.01) anticiposClientes -= v; });
  cxc = redondear(cxc); anticiposClientes = redondear(anticiposClientes);
  const partes = {
    disponible, cxc, anticiposClientes, anticipos: S('1330'), retFavor: S('1355'), ivaDesc: S('2410'),
    cxp: S('2335'), reteFte: S('2365'), ivaGen: S('2408'), depRec: S('2430'), oblLab: S('2505')
  };
  const capital = (incluir) => {
    const ac = redondear(disponible + cxc + partes.anticipos + (incluir ? partes.retFavor + partes.ivaDesc : 0));
    const pc = redondear(partes.cxp + anticiposClientes + partes.depRec + partes.oblLab + (incluir ? partes.reteFte + partes.ivaGen : 0));
    return { ac, pc, ktn: redondear(ac - pc) };
  };

  const base = dispOperativo || 1;
  const filasFlujo = [{ c: 'CUENTAS DEL NEGOCIO', head: true }];
  negocio.filter((c) => Math.abs(c.saldo || 0) > 0.01).forEach((c) => filasFlujo.push({ c: c.nombre, v: c.saldo, p: Math.round((c.saldo / base) * 100) }));
  filasFlujo.push({ c: 'Disponible operativo', v: dispOperativo, p: 100, total: true });
  const personalesConSaldo = personales.filter((c) => Math.abs(c.saldo || 0) > 0.01);
  if (personalesConSaldo.length) {
    filasFlujo.push({ c: 'CUENTAS PERSONALES DEL DUEÑO (no operativo)', head: true });
    personalesConSaldo.forEach((c) => filasFlujo.push({ c: c.nombre, v: c.saldo }));
    filasFlujo.push({ c: 'Residual en cuentas del dueño', v: dispPersonal, total: true });
  }

  const superavit = redondear(S('4135') - S('6135') - S('5105') - S('5145') - S('5205'));
  const reinvertido = S('1592');
  const retirado = redondear(S('1345') + S('5905'));
  const dispSuperavit = redondear(superavit - reinvertido - retirado);
  const t = superavit || 1;
  const pct = (v) => Math.round((v / t) * 100);

  const balanceDep = redondear(S('2430') - S('1330'));
  return {
    flujo: { valor: dispOperativo, titulo: 'Flujo de caja — disponible operativo', filas: filasFlujo },
    capital: { sin: capital(false), con: capital(true), partes },
    superavit: {
      valor: superavit, titulo: 'Distribución del superávit',
      filas: [
        { c: 'Superávit generado', v: superavit, p: 100, total: true },
        { c: 'Reinvertido en activos (1592)', v: reinvertido, p: pct(reinvertido) },
        { c: 'Retirado por el dueño (1345 + 5905)', v: retirado, p: pct(retirado) },
        { c: 'Disponible', v: dispSuperavit, p: pct(dispSuperavit) }
      ]
    },
    depositos: {
      valor: balanceDep, titulo: 'Depósitos (recibidos − girados)',
      filas: [
        { c: 'Recibidos — garantías de clientes (2430)', v: S('2430') },
        { c: 'Girados — anticipos a terceros (1330)', v: S('1330') },
        { c: 'BALANCE NETO', v: balanceDep, total: true }
      ]
    }
  };
};

const resumenFinanciero = async () => {
  const prisma = require('../db');
  const { listarCuentas } = require('./service');
  const [cuentas, cartera] = await Promise.all([
    listarCuentas(),
    prisma.lineaAsiento.groupBy({ by: ['terceroId'], where: { cuenta: '1305', documento: { anulado: false } }, _sum: { debito: true, credito: true } })
  ]);
  const por1305 = Object.fromEntries(cartera.map((f) => [f.terceroId || '', (f._sum.debito || 0) - (f._sum.credito || 0)]));
  return calcular({ cuentas, por1305 });
};

module.exports = { calcular, resumenFinanciero };
