// Tesorería: documentos con sus asientos, plan de cuentas con saldos y terceros con lo que deben y se les debe.
// Toda escritura pasa por aquí para que un documento y sus líneas se guarden o fallen juntos.
const prisma = require('../db');
const { generarAsientos, TIPOS_DOCUMENTO, IMPUTACIONES, esCuentaCaja, redondear } = require('./asientos');

class TesoreriaError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const aFecha = (texto) => new Date(`${texto}T00:00:00.000Z`);
const texto = (valor, max = 500) => (typeof valor === 'string' && valor.trim() ? valor.trim().slice(0, max) : null);
const numero = (valor, campo) => {
  const n = valor === undefined || valor === null || valor === '' ? 0 : Number(valor);
  if (!Number.isFinite(n) || n < 0) throw new TesoreriaError(`${campo} debe ser un número positivo.`);
  return redondear(n);
};

// Una cotización con IVA se cobra con factura (F); sin IVA, por remisión (R).
const tipoCobroDe = (quotation) => (quotation && quotation.vlrTotal > quotation.vlrNeto + 0.5 ? 'F' : 'R');

// Saldo de una cuenta según su naturaleza: las de débito suben con débitos y las de crédito con créditos.
const saldoSegunNaturaleza = (naturaleza, debito, credito) => redondear(naturaleza === 'CREDITO' ? credito - debito : debito - credito);

const sumasPorCuenta = async (where = {}) => {
  const filas = await prisma.lineaAsiento.groupBy({
    by: ['cuenta'],
    where: { documento: { anulado: false }, ...where },
    _sum: { debito: true, credito: true }
  });
  return new Map(filas.map((f) => [f.cuenta, { debito: f._sum.debito || 0, credito: f._sum.credito || 0 }]));
};

const listarCuentas = async () => {
  const [cuentas, sumas] = await Promise.all([
    prisma.cuentaContable.findMany({ orderBy: { codigo: 'asc' } }),
    sumasPorCuenta()
  ]);
  return cuentas.map((c) => {
    const s = sumas.get(c.codigo) || { debito: 0, credito: 0 };
    return { ...c, debito: redondear(s.debito), credito: redondear(s.credito), saldo: saldoSegunNaturaleza(c.naturaleza, s.debito, s.credito) };
  });
};

const crearCuentaBanco = async (input) => {
  const nombre = texto(input.nombre, 120);
  if (!nombre) throw new TesoreriaError('La cuenta necesita un nombre.');
  const existentes = await prisma.cuentaContable.findMany({ where: { codigo: { startsWith: '1110' } }, select: { codigo: true } });
  const siguiente = existentes.map((c) => Number(c.codigo.slice(4)) || 0).reduce((max, n) => Math.max(max, n), 0) + 1;
  if (siguiente > 99) throw new TesoreriaError('No caben más cuentas de banco.');
  return prisma.cuentaContable.create({
    data: {
      codigo: `1110${String(siguiente).padStart(2, '0')}`,
      nombre,
      naturaleza: 'DEBITO',
      banco: texto(input.banco, 80),
      numero: texto(input.numero, 40),
      personal: input.personal === true
    }
  });
};

const listarDocumentos = async ({ tipo, desde, hasta, terceroId, anulados } = {}) => {
  const where = {};
  if (tipo && TIPOS_DOCUMENTO.includes(tipo)) where.tipo = tipo;
  if (terceroId) where.terceroId = terceroId;
  if (anulados !== 'si') where.anulado = false;
  if ((desde && FECHA.test(desde)) || (hasta && FECHA.test(hasta))) {
    where.fecha = {};
    if (desde && FECHA.test(desde)) where.fecha.gte = aFecha(desde);
    if (hasta && FECHA.test(hasta)) where.fecha.lte = aFecha(hasta);
  }
  return prisma.documentoContable.findMany({
    where,
    orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
    take: 500,
    include: {
      tercero: { select: { id: true, razon_social: true } },
      quotation: { select: { id: true, nombre_evento: true, consecutivo: true } },
      lineas: { select: { cuenta: true, debito: true, credito: true, descripcion: true } }
    }
  });
};

const crearDocumento = async (input, userId) => {
  const tipo = String(input.tipo || '');
  if (!TIPOS_DOCUMENTO.includes(tipo)) throw new TesoreriaError('Tipo de documento no válido.');
  if (!FECHA.test(String(input.fecha || ''))) throw new TesoreriaError('La fecha debe tener el formato AAAA-MM-DD.');
  const imputacion = texto(input.tipoImputacion, 40);
  if (imputacion && IMPUTACIONES[tipo] && !IMPUTACIONES[tipo].includes(imputacion)) throw new TesoreriaError('Imputación no válida para este tipo.');

  const subtotal = numero(input.subtotal, 'El subtotal');
  const iva = numero(input.iva, 'El IVA');
  const retencion = numero(input.retencion, 'La retención');
  const total = numero(input.total, 'El total');
  if (total <= 0 && subtotal <= 0) throw new TesoreriaError('El documento necesita un valor.');

  const terceroId = texto(input.terceroId, 60);
  if (terceroId && !(await prisma.client.findFirst({ where: { id: terceroId }, select: { id: true } }))) throw new TesoreriaError('El tercero no existe.');
  const quotationId = texto(input.quotationId, 60);
  const quotation = quotationId ? await prisma.quotation.findFirst({ where: { id: quotationId }, select: { id: true, vlrNeto: true, vlrTotal: true } }) : null;
  if (quotationId && !quotation) throw new TesoreriaError('La cotización no existe.');

  const cuentaCaja = texto(input.cuentaCaja, 10);
  if (cuentaCaja && !esCuentaCaja(cuentaCaja)) throw new TesoreriaError('La cuenta de caja o banco no es válida.');

  const cuentas = await prisma.cuentaContable.findMany();
  const documento = {
    tipo,
    fecha: input.fecha,
    terceroId,
    subtotal,
    iva,
    retencion,
    total: total || redondear(subtotal + iva),
    detalle: texto(input.detalle, 500),
    tipoImputacion: imputacion,
    anticipoRef: texto(input.anticipoRef, 60),
    cuentaCaja
  };
  let lineas;
  try {
    lineas = generarAsientos(documento, { cuentas, cuentaCaja, tipoCobro: input.tipoCobro || tipoCobroDe(quotation) });
  } catch (error) {
    throw new TesoreriaError(error.message);
  }

  // El consecutivo se toma dentro de la transacción; si dos personas guardan a la vez, la segunda reintenta.
  for (let intento = 0; intento < 3; intento += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        const ultimo = await tx.documentoContable.aggregate({ where: { tipo }, _max: { numero: true } });
        return tx.documentoContable.create({
          data: {
            ...documento,
            fecha: aFecha(documento.fecha),
            numero: (ultimo._max.numero || 0) + 1,
            quotationId: quotation?.id || null,
            ordenRef: texto(input.ordenRef, 40),
            createdById: userId || null,
            lineas: { create: lineas.map((l) => ({ ...l, quotationId: quotation?.id || null, fecha: aFecha(documento.fecha) })) }
          },
          include: { lineas: true }
        });
      });
    } catch (error) {
      if (error.code !== 'P2002' || intento === 2) throw error;
    }
  }
  return null;
};

const anularDocumento = async (id, motivo) => {
  const razon = texto(motivo, 300);
  if (!razon) throw new TesoreriaError('Escribe el motivo de la anulación.');
  const documento = await prisma.documentoContable.findUnique({ where: { id } });
  if (!documento) throw new TesoreriaError('El documento no existe.', 404);
  if (documento.anulado) throw new TesoreriaError('El documento ya estaba anulado.');
  return prisma.documentoContable.update({ where: { id }, data: { anulado: true, motivoAnulacion: razon } });
};

// Terceros con su saldo por cobrar (1305) y por pagar (2335).
const listarTerceros = async () => {
  const [clientes, filas] = await Promise.all([
    prisma.client.findMany({
      orderBy: { razon_social: 'asc' },
      select: { id: true, razon_social: true, nit_id: true, email: true, telefono: true, esCliente: true, esProveedor: true, esVendedor: true, esComunidad: true, comisionPct: true }
    }),
    prisma.lineaAsiento.groupBy({
      by: ['terceroId', 'cuenta'],
      where: { documento: { anulado: false }, cuenta: { in: ['1305', '2335'] }, terceroId: { not: null } },
      _sum: { debito: true, credito: true }
    })
  ]);
  const saldos = new Map();
  for (const f of filas) {
    const actual = saldos.get(f.terceroId) || { porCobrar: 0, porPagar: 0 };
    if (f.cuenta === '1305') actual.porCobrar = redondear((f._sum.debito || 0) - (f._sum.credito || 0));
    else actual.porPagar = redondear((f._sum.credito || 0) - (f._sum.debito || 0));
    saldos.set(f.terceroId, actual);
  }
  return clientes.map((c) => ({ ...c, ...(saldos.get(c.id) || { porCobrar: 0, porPagar: 0 }) }));
};

const actualizarPapeles = async (id, input) => {
  const data = {};
  for (const campo of ['esCliente', 'esProveedor', 'esVendedor', 'esComunidad']) {
    if (typeof input[campo] === 'boolean') data[campo] = input[campo];
  }
  if (input.comisionPct !== undefined) data.comisionPct = input.comisionPct === null || input.comisionPct === '' ? null : numero(input.comisionPct, 'La comisión');
  const existe = await prisma.client.findFirst({ where: { id }, select: { id: true } });
  if (!existe) throw new TesoreriaError('El tercero no existe.', 404);
  return prisma.client.update({ where: { id }, data });
};

// Lo que se ve al entrar: dónde está la plata, lo que deben y lo que se debe, y el resultado del mes.
const resumen = async (mes) => {
  const ahora = new Date();
  const [anio, numeroMes] = /^\d{4}-\d{2}$/.test(mes || '') ? mes.split('-').map(Number) : [ahora.getUTCFullYear(), ahora.getUTCMonth() + 1];
  const inicio = new Date(Date.UTC(anio, numeroMes - 1, 1));
  const fin = new Date(Date.UTC(anio, numeroMes, 0));
  const [cuentas, delMes] = await Promise.all([
    listarCuentas(),
    sumasPorCuenta({ fecha: { gte: inicio, lte: fin } })
  ]);
  const saldo = (codigo) => cuentas.find((c) => c.codigo === codigo)?.saldo || 0;
  const movimiento = (prefijo, naturaleza) => redondear([...delMes.entries()]
    .filter(([codigo]) => codigo.startsWith(prefijo))
    .reduce((s, [, v]) => s + saldoSegunNaturaleza(naturaleza, v.debito, v.credito), 0));
  const ingresos = movimiento('4', 'CREDITO');
  const gastos = redondear(movimiento('5', 'DEBITO') + movimiento('6', 'DEBITO'));
  return {
    mes: `${anio}-${String(numeroMes).padStart(2, '0')}`,
    cajas: cuentas.filter((c) => esCuentaCaja(c.codigo) && !c.esPadre && c.activa).map((c) => ({ codigo: c.codigo, nombre: c.nombre, personal: c.personal, saldo: c.saldo })),
    porCobrar: saldo('1305'),
    porPagar: saldo('2335'),
    anticipos: saldo('1330'),
    ivaPorPagar: redondear(saldo('2408') - saldo('2410')),
    ingresosMes: ingresos,
    gastosMes: gastos,
    resultadoMes: redondear(ingresos - gastos)
  };
};

module.exports = {
  TesoreriaError,
  listarCuentas,
  crearCuentaBanco,
  listarDocumentos,
  crearDocumento,
  anularDocumento,
  listarTerceros,
  actualizarPapeles,
  resumen,
  tipoCobroDe
};
