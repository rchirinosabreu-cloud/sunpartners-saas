// Conciliación bancaria. El sistema no empareja solo: lee el extracto sin alterarlo, evita cargues
// repetidos y solo deja confirmar cuando los montos de los dos lados coinciden.
const crypto = require('crypto');
const prisma = require('../db');
const { redondear, esCuentaCaja } = require('./asientos');
const { TesoreriaError } = require('./errores');

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const etiqueta = (d) => `${d.tipo}-${String(d.numero).padStart(4, '0')}`;

const cuentaDeBanco = async (codigo) => {
  const cuenta = await prisma.cuentaContable.findUnique({ where: { codigo: String(codigo) } });
  if (!cuenta || !esCuentaCaja(cuenta.codigo) || cuenta.codigo === '1105' || cuenta.personal) throw new TesoreriaError('Esa cuenta no se concilia: solo los bancos de la empresa tienen extracto.', 404);
  return cuenta;
};

// Carga los renglones de un extracto. Volver a cargar el mismo archivo no duplica nada.
// Comprueba el archivo contra las sumas de control que trae el propio banco. Si algo no da, se rechaza
// completo: un cargue a medias es peor que ninguno.
const verificarExtracto = (cabecera, renglones) => {
  const c = cabecera || {};
  const pruebas = [];
  const tiene = (campo) => Number.isFinite(Number(c[campo])) && c[campo] !== null && c[campo] !== '';
  const abonos = redondear(renglones.filter((r) => r.valor > 0).reduce((s, r) => s + r.valor, 0));
  const cargos = redondear(-renglones.filter((r) => r.valor < 0).reduce((s, r) => s + r.valor, 0));
  const igual = (a, b) => Math.abs(a - b) < 0.01;
  if (tiene('totalAbonos')) pruebas.push({ nombre: 'La suma de abonos coincide con el encabezado', ok: igual(abonos, Number(c.totalAbonos)), detalle: `${abonos} frente a ${Number(c.totalAbonos)}` });
  if (tiene('totalCargos')) pruebas.push({ nombre: 'La suma de cargos coincide con el encabezado', ok: igual(cargos, Number(c.totalCargos)), detalle: `${cargos} frente a ${Number(c.totalCargos)}` });
  if (tiene('saldoAnterior') && tiene('saldoActual')) {
    const final = redondear(Number(c.saldoAnterior) + abonos - cargos);
    pruebas.push({ nombre: 'Saldo anterior más abonos menos cargos da el saldo final', ok: igual(final, Number(c.saldoActual)), detalle: `${final} frente a ${Number(c.saldoActual)}` });
  }
  const conSaldo = renglones.filter((r) => r.saldo !== null && r.saldo !== undefined).length;
  if (conSaldo === 0) pruebas.push({ nombre: 'Saldo renglón por renglón', ok: true, omitida: true, detalle: 'Este archivo no trae saldo por renglón: no se puede comprobar que no falte ninguno.' });
  else if (tiene('saldoAnterior')) {
    let corrido = Number(c.saldoAnterior); let rupturas = 0;
    for (const r of renglones) { corrido = redondear(corrido + r.valor); if (r.saldo === null || r.saldo === undefined || !igual(corrido, r.saldo)) rupturas += 1; }
    pruebas.push({ nombre: `El saldo encadena en los ${renglones.length} renglones`, ok: rupturas === 0, detalle: rupturas ? `${rupturas} renglones no encadenan: falta o sobra algún movimiento.` : 'Sin rupturas' });
  }
  return pruebas;
};

const cargarExtracto = async (codigo, renglones, cabecera, archivo) => {
  const cuenta = await cuentaDeBanco(codigo);
  if (!Array.isArray(renglones) || !renglones.length) throw new TesoreriaError('El archivo no trae movimientos.');
  if (renglones.length > 3000) throw new TesoreriaError('El archivo trae demasiados movimientos; cárgalo por meses.');
  const repetidosEnArchivo = new Map();
  const datos = renglones.map((r, i) => {
    const fecha = String(r.fecha || '');
    const valor = redondear(Number(r.valor));
    const descripcion = String(r.descripcion || '').trim().slice(0, 300);
    if (!FECHA.test(fecha) || !Number.isFinite(Number(r.valor)) || valor === 0) throw new TesoreriaError(`El renglón ${i + 1} no tiene fecha o valor válido.`);
    // Dos renglones idénticos en el mismo archivo son dos movimientos reales: se distinguen por su orden.
    const base = `${fecha}|${valor}|${descripcion}`;
    const orden = repetidosEnArchivo.get(base) || 0;
    repetidosEnArchivo.set(base, orden + 1);
    const saldo = r.saldo === null || r.saldo === undefined || r.saldo === '' || !Number.isFinite(Number(r.saldo)) ? null : redondear(Number(r.saldo));
    return { cuenta: cuenta.codigo, fecha: new Date(`${fecha}T00:00:00Z`), descripcion, valor, saldo, orden: i, archivo: archivo ? String(archivo).slice(0, 200) : null, huella: crypto.createHash('sha1').update(`${base}|${orden}`).digest('hex') };
  });
  const pruebas = verificarExtracto(cabecera, datos);
  const fallas = pruebas.filter((p) => !p.ok);
  if (fallas.length) throw new TesoreriaError(`El archivo no pasa la verificación y no se cargó nada. ${fallas.map((p) => `${p.nombre}: ${p.detalle}`).join(' ')}`);
  const { count } = await prisma.movimientoBanco.createMany({ data: datos, skipDuplicates: true });
  return { nuevos: count, repetidos: datos.length - count, pruebas };
};

// Efecto neto de cada documento vigente sobre la cuenta. Como en Qoda, el corte y la fecha del documento
// salen de sus asientos en esa cuenta: la fecha es la del primero.
const documentosDeLaCuenta = async (codigo, hasta) => {
  const lineas = await prisma.lineaAsiento.findMany({
    where: { cuenta: codigo, documento: { anulado: false }, ...(hasta ? { fecha: { lte: hasta } } : {}) },
    select: { debito: true, credito: true, fecha: true, documento: { select: { id: true, tipo: true, numero: true, numeroExterno: true, detalle: true, tercero: { select: { razon_social: true } } } } }
  });
  const netos = new Map();
  for (const l of lineas) {
    const d = netos.get(l.documento.id) || { id: l.documento.id, documento: etiqueta(l.documento), tipo: l.documento.tipo, numero: l.documento.numeroExterno || String(l.documento.numero), fecha: l.fecha, detalle: l.documento.detalle, tercero: l.documento.tercero?.razon_social || null, valor: 0 };
    d.valor += l.debito - l.credito;
    if (l.fecha < d.fecha) d.fecha = l.fecha;
    netos.set(d.id, d);
  }
  return [...netos.values()].map((d) => ({ ...d, valor: redondear(d.valor) })).filter((d) => Math.abs(d.valor) >= 0.01);
};

const dia = (textoFecha) => (FECHA.test(textoFecha || '') ? new Date(`${textoFecha}T00:00:00Z`) : null);

const estado = async (codigo, filtro = {}) => {
  const cuenta = await cuentaDeBanco(codigo);
  const desde = dia(filtro.desde); const hasta = dia(filtro.hasta);
  const [movimientos, documentos, enlaces, hechas] = await Promise.all([
    prisma.movimientoBanco.findMany({ where: { cuenta: cuenta.codigo }, orderBy: [{ fecha: 'asc' }, { createdAt: 'asc' }, { orden: 'asc' }] }),
    documentosDeLaCuenta(cuenta.codigo, hasta),
    prisma.conciliacionDocumento.findMany({ where: { cuenta: cuenta.codigo }, select: { documentoId: true, conciliacionId: true } }),
    prisma.conciliacion.findMany({ where: { cuenta: cuenta.codigo }, orderBy: { createdAt: 'desc' }, take: 200, include: { movimientos: { select: { id: true, fecha: true, descripcion: true, valor: true } }, documentos: { select: { documentoId: true } } } })
  ]);
  const conciliados = new Set(enlaces.map((e) => e.documentoId));
  const porId = new Map(documentos.map((d) => [d.id, d]));
  const sinConciliar = movimientos.filter((m) => !m.conciliacionId && (!desde || m.fecha >= desde) && (!hasta || m.fecha <= hasta));
  // Como en Qoda: del más viejo al más nuevo y, en el mismo día, primero el de mayor valor.
  const pendientes = documentos.filter((d) => !conciliados.has(d.id) && (!desde || d.fecha >= desde)).sort((a, b) => a.fecha - b.fecha || Math.abs(b.valor) - Math.abs(a.valor));
  const meses = [...movimientos.reduce((mapa, m) => {
    const mes = m.fecha.toISOString().slice(0, 7);
    const actual = mapa.get(mes) || { mes, movimientos: 0, conciliados: 0 };
    actual.movimientos += 1; if (m.conciliacionId) actual.conciliados += 1;
    return mapa.set(mes, actual);
  }, new Map()).values()].sort((a, b) => (a.mes < b.mes ? 1 : -1));
  return {
    cuenta: { codigo: cuenta.codigo, nombre: cuenta.nombre },
    paso: movimientos.length === 0 ? 'cargar' : sinConciliar.some((m) => cuentaSugerida(m.descripcion)) ? 'imputar' : sinConciliar.length ? 'conciliar' : 'al-dia',
    cargosSinImputar: sinConciliar.filter((m) => cuentaSugerida(m.descripcion)).length,
    // El saldo del banco es el que publica el último renglón; sin ese dato, la suma de lo cargado.
    saldoExtracto: movimientos.length && movimientos[movimientos.length - 1].saldo !== null ? movimientos[movimientos.length - 1].saldo : redondear(movimientos.reduce((s, m) => s + m.valor, 0)),
    saldoLibros: redondear(documentos.reduce((s, d) => s + d.valor, 0)),
    movimientos: sinConciliar.map((m) => ({ id: m.id, fecha: m.fecha, descripcion: m.descripcion, valor: m.valor })),
    documentos: pendientes,
    meses,
    hechas: hechas.map((c) => ({ id: c.id, fecha: c.createdAt, valor: c.valor, movimientos: c.movimientos, documentos: c.documentos.map((d) => porId.get(d.documentoId)?.documento || 'Documento anulado') }))
  };
};

// Empareja uno o varios movimientos con uno o varios documentos. Los montos de los dos lados deben coincidir.
const conciliar = async (codigo, input, userId) => {
  const cuenta = await cuentaDeBanco(codigo);
  const movIds = [...new Set(Array.isArray(input.movimientos) ? input.movimientos.map(String) : [])];
  const docIds = [...new Set(Array.isArray(input.documentos) ? input.documentos.map(String) : [])];
  if (!movIds.length || !docIds.length) throw new TesoreriaError('Marca al menos un movimiento del extracto y un documento.');
  const [movimientos, documentos, yaEnlazados] = await Promise.all([
    prisma.movimientoBanco.findMany({ where: { id: { in: movIds }, cuenta: cuenta.codigo, conciliacionId: null } }),
    documentosDeLaCuenta(cuenta.codigo),
    prisma.conciliacionDocumento.count({ where: { cuenta: cuenta.codigo, documentoId: { in: docIds } } })
  ]);
  const elegidos = documentos.filter((d) => docIds.includes(d.id));
  if (movimientos.length !== movIds.length || elegidos.length !== docIds.length || yaEnlazados) throw new TesoreriaError('Alguno de los elegidos ya estaba conciliado o no es de esta cuenta. Actualiza la pantalla.');
  const totalMov = redondear(movimientos.reduce((s, m) => s + m.valor, 0));
  const totalDoc = redondear(elegidos.reduce((s, d) => s + d.valor, 0));
  if (Math.abs(totalMov - totalDoc) > 0.01) throw new TesoreriaError(`Los montos deben coincidir: extracto ${totalMov}, documentos ${totalDoc}.`);
  return prisma.$transaction(async (tx) => {
    const creada = await tx.conciliacion.create({ data: { cuenta: cuenta.codigo, valor: totalMov, createdById: userId || null, documentos: { create: docIds.map((documentoId) => ({ documentoId, cuenta: cuenta.codigo })) } } });
    await tx.movimientoBanco.updateMany({ where: { id: { in: movIds } }, data: { conciliacionId: creada.id } });
    return { id: creada.id, valor: totalMov };
  });
};

const deshacer = async (id) => {
  const existe = await prisma.conciliacion.findUnique({ where: { id }, select: { id: true } });
  if (!existe) throw new TesoreriaError('Esa conciliación no existe.', 404);
  await prisma.conciliacion.delete({ where: { id } });
  return { deshecha: true };
};

// Borra el cargue de un mes para volver a subirlo. Si ya tiene conciliaciones, primero hay que deshacerlas.
const eliminarMes = async (codigo, mes) => {
  const cuenta = await cuentaDeBanco(codigo);
  if (!/^\d{4}-\d{2}$/.test(mes || '')) throw new TesoreriaError('Mes no válido.');
  const [anio, m] = mes.split('-').map(Number);
  const where = { cuenta: cuenta.codigo, fecha: { gte: new Date(Date.UTC(anio, m - 1, 1)), lt: new Date(Date.UTC(anio, m, 1)) } };
  if (await prisma.movimientoBanco.count({ where: { ...where, conciliacionId: { not: null } } })) throw new TesoreriaError('Ese mes ya tiene movimientos conciliados: primero deshaz esas conciliaciones.');
  const { count } = await prisma.movimientoBanco.deleteMany({ where });
  return { eliminados: count };
};

// ── Tablero a fecha de corte ──
// Solo aritmética. El saldo del banco no se calcula: se lee del extracto. El del sistema sale de los
// asientos. La diferencia se parte en lo que la explica: la apertura, lo que el banco tiene y el sistema
// no, y lo que el sistema tiene y el banco no.
const tablero = async (codigo, hastaTexto) => {
  const cuenta = await cuentaDeBanco(codigo);
  // Sin fecha, el corte es el último día con extracto de cualquier cuenta; si no hay ninguno, hoy.
  const ultimaCargada = dia(hastaTexto) ? null : await prisma.movimientoBanco.findFirst({ orderBy: { fecha: 'desc' }, select: { fecha: true } });
  const hasta = dia(hastaTexto) || ultimaCargada?.fecha || new Date(new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10));
  const todos = await prisma.movimientoBanco.findMany({ where: { cuenta: cuenta.codigo }, orderBy: [{ fecha: 'asc' }, { createdAt: 'asc' }, { orden: 'asc' }] });
  if (!todos.length) return { cuenta: { codigo: cuenta.codigo, nombre: cuenta.nombre }, hasta: hasta.toISOString().slice(0, 10), sinExtracto: true };
  const desde = todos[0].fecha;
  const alCorte = todos.filter((m) => m.fecha <= hasta);
  const ultimo = alCorte[alCorte.length - 1];
  const traeSaldo = todos[0].saldo !== null;
  // Como Qoda: un renglón sin saldo cuenta como cero, y sin renglones hasta el corte no hay saldo del banco.
  const aperturaBanco = redondear((Number(todos[0].saldo) || 0) - todos[0].valor);
  const saldoBanco = ultimo ? Number(ultimo.saldo) || 0 : null;
  const [documentos, enlaces] = await Promise.all([
    documentosDeLaCuenta(cuenta.codigo, hasta),
    prisma.conciliacionDocumento.findMany({ where: { cuenta: cuenta.codigo }, select: { documentoId: true } })
  ]);
  const conciliados = new Set(enlaces.map((e) => e.documentoId));
  const saldoSistema = redondear(documentos.reduce((s, d) => s + d.valor, 0));
  const aperturaSistema = redondear(documentos.filter((d) => d.fecha < desde).reduce((s, d) => s + d.valor, 0));
  const movPend = alCorte.filter((m) => !m.conciliacionId);
  // Lo anterior al primer día con extracto ya está dentro de la apertura.
  const docPend = documentos.filter((d) => d.fecha >= desde && !conciliados.has(d.id));
  const suma = (lista) => redondear(lista.reduce((s, x) => s + x.valor, 0));
  const diferenciaApertura = aperturaBanco === null ? null : redondear(aperturaSistema - aperturaBanco);
  const diferencia = saldoBanco === null ? null : redondear(saldoSistema - saldoBanco);
  const explicada = diferenciaApertura === null ? null : redondear(diferenciaApertura + suma(docPend) - suma(movPend));
  return {
    cuenta: { codigo: cuenta.codigo, nombre: cuenta.nombre },
    desde: desde.toISOString().slice(0, 10), hasta: hasta.toISOString().slice(0, 10),
    extractoHasta: todos[todos.length - 1].fecha.toISOString().slice(0, 10),
    traeSaldo, aperturaBanco, aperturaSistema, diferenciaApertura,
    saldoBanco, saldoSistema, diferencia,
    soloBanco: { cantidad: movPend.length, valor: suma(movPend) },
    soloSistema: { cantidad: docPend.length, valor: suma(docPend) },
    explicada, sinExplicar: diferencia === null || explicada === null ? null : redondear(diferencia - explicada),
    cuadra: diferencia !== null && Math.abs(diferencia) < 0.01 && !movPend.length && !docPend.length
  };
};

// ── Cargos bancarios ──
// Cuatro por mil, IVA, comisiones y rendimientos son muchos renglones y poca plata. Se imputan por
// regla: cada concepto del extracto va a una cuenta que la persona ve y confirma antes de aplicar.
// Cada banco nombra distinto lo mismo; gana el primer patrón que coincida.
const CONCEPTOS_BANCARIOS = [
  ['ABONO INTERESES', '4210'], ['RENDIMIENTOS', '4210'],
  ['REV ', '5305'],
  ['IMPTO GOBIERNO', '5305'], ['GRAVAMEN A LOS MOV', '5305'], ['4X1000', '5305'],
  ['COBRO IVA', '5305'], ['IVA COBRO', '5305'], ['IVA CUOTA', '5305'], ['IVA POR SERVICIO', '5305'],
  ['SERVICIO PAGO', '5305'], ['SERVICIO POR PAGOS', '5305'], ['SERVICIO EMPRESARIAL', '5305'],
  ['CUOTA PLAN', '5305'], ['CUOTA MANEJO', '5305'], ['CUOTA DE MANEJO', '5305'], ['CUOT MANEJ', '5305'], ['COMISION', '5305'],
  ['COBRO TRANSF', '5305']
];
const concepto = (descripcion) => String(descripcion || '').trim().toUpperCase();
function cuentaSugerida(descripcion) {
  const d = concepto(descripcion);
  return (CONCEPTOS_BANCARIOS.find(([patron]) => d.includes(patron)) || [])[1] || '';
}

const cargosPendientes = async (codigo) => {
  const cuenta = await cuentaDeBanco(codigo);
  const movimientos = await prisma.movimientoBanco.findMany({ where: { cuenta: cuenta.codigo, conciliacionId: null }, orderBy: [{ createdAt: 'asc' }, { orden: 'asc' }], select: { descripcion: true, valor: true, fecha: true } });
  const grupos = new Map();
  for (const m of movimientos) {
    const d = concepto(m.descripcion);
    const g = grupos.get(d) || { descripcion: d, movimientos: 0, total: 0, sugerida: cuentaSugerida(d), dias: [] };
    g.movimientos += 1; const f = m.fecha.toISOString().slice(0, 10); if (!g.dias.includes(f)) g.dias.push(f); g.total = redondear(g.total + m.valor);
    grupos.set(d, g);
  }
  const cuentas = await prisma.cuentaContable.findMany({ where: { activa: true, esPadre: false }, orderBy: { codigo: 'asc' }, select: { codigo: true, nombre: true } });
  return {
    conceptos: [...grupos.values()].sort((a, b) => b.movimientos - a.movimientos),
    cuentas: cuentas.filter((c) => !esCuentaCaja(c.codigo))
  };
};

// Aplica las reglas: un comprobante general por día con todos los cargos de ese día, que queda
// conciliado de una vez contra sus renglones del extracto.
const imputarCargos = async (codigo, reglas, userId) => {
  const { crearDocumento, anularDocumento } = require('./service');
  const cuenta = await cuentaDeBanco(codigo);
  const mapa = new Map((Array.isArray(reglas) ? reglas : []).filter((r) => r && r.cuenta).map((r) => [concepto(r.descripcion), String(r.cuenta)]));
  if (!mapa.size) throw new TesoreriaError('Elige la cuenta de al menos un concepto.');
  const validas = new Set((await prisma.cuentaContable.findMany({ where: { codigo: { in: [...mapa.values()] }, activa: true, esPadre: false }, select: { codigo: true } })).map((c) => c.codigo));
  if ([...mapa.values()].some((c) => !validas.has(c) || esCuentaCaja(c))) throw new TesoreriaError('Alguna de las cuentas elegidas no sirve para imputar.');
  const pendientes = (await prisma.movimientoBanco.findMany({ where: { cuenta: cuenta.codigo, conciliacionId: null }, orderBy: [{ fecha: 'asc' }, { orden: 'asc' }] })).filter((m) => mapa.has(concepto(m.descripcion)));
  const porDia = new Map();
  // Los cargos y los abonos de un día van en comprobantes distintos, para que cada uno tenga un neto que conciliar.
  for (const m of pendientes) { const llave = `${m.fecha.toISOString().slice(0, 10)}|${m.valor < 0 ? 'c' : 'a'}`; porDia.set(llave, [...(porDia.get(llave) || []), m]); }
  let comprobantes = 0;
  for (const [llave, movimientos] of porDia) {
    const dia = llave.slice(0, 10);
    const porCuenta = new Map();
    for (const m of movimientos) {
      const destino = mapa.get(concepto(m.descripcion));
      const c = porCuenta.get(destino) || { sale: 0, entra: 0 };
      if (m.valor < 0) c.sale = redondear(c.sale - m.valor); else c.entra = redondear(c.entra + m.valor);
      porCuenta.set(destino, c);
    }
    const lineas = [];
    for (const [destino, c] of porCuenta) {
      if (c.sale) lineas.push({ cuenta: destino, debito: c.sale, credito: 0, descripcion: 'Cargos bancarios' }, { cuenta: cuenta.codigo, debito: 0, credito: c.sale, descripcion: 'Cargos bancarios' });
      if (c.entra) lineas.push({ cuenta: cuenta.codigo, debito: c.entra, credito: 0, descripcion: 'Abonos del banco' }, { cuenta: destino, debito: 0, credito: c.entra, descripcion: 'Abonos del banco' });
    }
    const documento = await crearDocumento({ tipo: 'CG', fecha: dia, detalle: `${llave.endsWith('c') ? 'Cargos bancarios' : 'Abonos del banco'} del ${dia} (${movimientos.length} movimientos) · ${cuenta.nombre}`, lineas }, userId);
    try {
      await conciliar(cuenta.codigo, { movimientos: movimientos.map((m) => m.id), documentos: [documento.id] }, userId);
    } catch (error) {
      await anularDocumento(documento.id, 'No se pudo conciliar la imputación de cargos');
      throw error;
    }
    comprobantes += 1;
  }
  return { movimientos: pendientes.length, comprobantes };
};

// Todas las conciliaciones hechas a mano, de todas las cuentas, de la más reciente a la más vieja.
const hechasTodas = async () => {
  const lista = await prisma.conciliacion.findMany({ orderBy: [{ orden: 'asc' }, { createdAt: 'asc' }], select: { id: true, cuenta: true, createdAt: true, movimientos: { select: { valor: true } }, _count: { select: { documentos: true } } } });
  // Como en Qoda: por día, la más reciente arriba; dentro del día, en el orden en que se hicieron.
  // Las traídas de Qoda guardan solo el día (medianoche UTC); las hechas aquí, la hora real.
  const diaDe = (c) => (c.createdAt.getTime() % 86400000 === 0 ? c.createdAt : new Date(c.createdAt.getTime() - 5 * 3600000)).toISOString().slice(0, 10);
  lista.sort((a, b) => diaDe(b).localeCompare(diaDe(a)));
  return lista.map((c) => ({ id: c.id, cuenta: c.cuenta, fecha: diaDe(c), movimientos: c.movimientos.length, documentos: c._count.documentos, valor: redondear(c.movimientos.reduce((s, m) => s + m.valor, 0)) }));
};

// Qué hay cargado por cuenta y mes, con el archivo del que salió y si parece cargado más de una vez.
const controlCargue = async () => {
  const [movimientos, cuentas] = await Promise.all([
    prisma.movimientoBanco.findMany({ select: { cuenta: true, fecha: true, valor: true, descripcion: true, archivo: true, conciliacionId: true } }),
    prisma.cuentaContable.findMany({ select: { codigo: true, nombre: true } })
  ]);
  const nombre = new Map(cuentas.map((c) => [c.codigo, c.nombre]));
  const grupos = new Map();
  for (const m of movimientos) {
    const mes = m.fecha.toISOString().slice(0, 7);
    const k = `${m.cuenta}|${mes}`;
    const g = grupos.get(k) || { cuenta: m.cuenta, nombre: nombre.get(m.cuenta) || m.cuenta, mes, movimientos: 0, conciliados: 0, neto: 0, archivos: [], iguales: new Map() };
    g.movimientos += 1; g.neto += m.valor; if (m.conciliacionId) g.conciliados += 1;
    if (m.archivo && !g.archivos.includes(m.archivo)) g.archivos.push(m.archivo);
    const igual = `${m.fecha.toISOString().slice(0, 10)}|${m.valor.toFixed(2)}|${String(m.descripcion || '').trim().toUpperCase()}`;
    g.iguales.set(igual, (g.iguales.get(igual) || 0) + 1);
    grupos.set(k, g);
  }
  return [...grupos.values()].sort((a, b) => a.cuenta.localeCompare(b.cuenta) || a.mes.localeCompare(b.mes)).map(({ iguales, ...g }) => {
    // Si todos los renglones del mes aparecen el mismo número de veces (dos o más), el mes entró repetido.
    const veces = [...iguales.values()];
    const repetido = veces.length >= 2 && veces[0] >= 2 && veces.every((v) => v === veces[0]) ? veces[0] : 0;
    return { ...g, neto: redondear(g.neto), veces: repetido };
  });
};

module.exports = { hechasTodas, controlCargue, cargarExtracto, verificarExtracto, estado, conciliar, deshacer, eliminarMes, tablero, cuentaSugerida, cargosPendientes, imputarCargos };
