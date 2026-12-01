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
const cargarExtracto = async (codigo, renglones) => {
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
    return { cuenta: cuenta.codigo, fecha: new Date(`${fecha}T00:00:00Z`), descripcion, valor, huella: crypto.createHash('sha1').update(`${base}|${orden}`).digest('hex') };
  });
  const { count } = await prisma.movimientoBanco.createMany({ data: datos, skipDuplicates: true });
  return { nuevos: count, repetidos: datos.length - count };
};

// Efecto neto de cada documento vigente sobre la cuenta.
const documentosDeLaCuenta = async (codigo) => {
  const lineas = await prisma.lineaAsiento.findMany({
    where: { cuenta: codigo, documento: { anulado: false } },
    select: { debito: true, credito: true, documento: { select: { id: true, tipo: true, numero: true, fecha: true, detalle: true, tercero: { select: { razon_social: true } } } } }
  });
  const netos = new Map();
  for (const l of lineas) {
    const d = netos.get(l.documento.id) || { id: l.documento.id, documento: etiqueta(l.documento), fecha: l.documento.fecha, detalle: l.documento.detalle, tercero: l.documento.tercero?.razon_social || null, valor: 0 };
    d.valor = redondear(d.valor + l.debito - l.credito);
    netos.set(d.id, d);
  }
  return [...netos.values()].filter((d) => Math.abs(d.valor) > 0.005);
};

const estado = async (codigo) => {
  const cuenta = await cuentaDeBanco(codigo);
  const [movimientos, documentos, enlaces, hechas] = await Promise.all([
    prisma.movimientoBanco.findMany({ where: { cuenta: cuenta.codigo }, orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }] }),
    documentosDeLaCuenta(cuenta.codigo),
    prisma.conciliacionDocumento.findMany({ where: { cuenta: cuenta.codigo }, select: { documentoId: true, conciliacionId: true } }),
    prisma.conciliacion.findMany({ where: { cuenta: cuenta.codigo }, orderBy: { createdAt: 'desc' }, take: 200, include: { movimientos: { select: { id: true, fecha: true, descripcion: true, valor: true } }, documentos: { select: { documentoId: true } } } })
  ]);
  const conciliados = new Set(enlaces.map((e) => e.documentoId));
  const porId = new Map(documentos.map((d) => [d.id, d]));
  const sinConciliar = movimientos.filter((m) => !m.conciliacionId);
  const pendientes = documentos.filter((d) => !conciliados.has(d.id)).sort((a, b) => b.fecha - a.fecha);
  const meses = [...movimientos.reduce((mapa, m) => {
    const mes = m.fecha.toISOString().slice(0, 7);
    const actual = mapa.get(mes) || { mes, movimientos: 0, conciliados: 0 };
    actual.movimientos += 1; if (m.conciliacionId) actual.conciliados += 1;
    return mapa.set(mes, actual);
  }, new Map()).values()].sort((a, b) => (a.mes < b.mes ? 1 : -1));
  return {
    cuenta: { codigo: cuenta.codigo, nombre: cuenta.nombre },
    paso: movimientos.length === 0 ? 'cargar' : sinConciliar.length ? 'conciliar' : 'al-dia',
    saldoExtracto: redondear(movimientos.reduce((s, m) => s + m.valor, 0)),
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

module.exports = { cargarExtracto, estado, conciliar, deshacer, eliminarMes };
