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

// Valida lo que llega del formulario y arma el documento con sus líneas, sin guardar nada.
const prepararDocumento = async (input) => {
  const tipo = String(input.tipo || '');
  if (!TIPOS_DOCUMENTO.includes(tipo)) throw new TesoreriaError('Tipo de documento no válido.');
  if (!FECHA.test(String(input.fecha || ''))) throw new TesoreriaError('La fecha debe tener el formato AAAA-MM-DD.');
  const imputacion = texto(input.tipoImputacion, 40);
  if (imputacion && IMPUTACIONES[tipo] && !IMPUTACIONES[tipo].includes(imputacion)) throw new TesoreriaError('Imputación no válida para este tipo.');

  const subtotal = numero(input.subtotal, 'El subtotal');
  const iva = numero(input.iva, 'El IVA');
  const retencion = numero(input.retencion, 'La retención');
  const total = numero(input.total, 'El total');
  const manuales = tipo === 'CG' && Array.isArray(input.lineas)
    ? input.lineas.slice(0, 60).map((l) => ({
      cuenta: String(l.cuenta || ''),
      debito: numero(l.debito, 'El débito'),
      credito: numero(l.credito, 'El crédito'),
      descripcion: texto(l.descripcion, 200),
      terceroId: texto(l.terceroId, 60)
    })).filter((l) => l.debito > 0 || l.credito > 0)
    : [];
  const totalManual = redondear(manuales.reduce((s, l) => s + l.debito, 0));
  if (total <= 0 && subtotal <= 0 && totalManual <= 0) throw new TesoreriaError('El documento necesita un valor.');

  const terceroId = texto(input.terceroId, 60);
  if (terceroId && !(await prisma.client.findFirst({ where: { id: terceroId }, select: { id: true } }))) throw new TesoreriaError('El tercero no existe.');
  const quotationId = texto(input.quotationId, 60);
  const quotation = quotationId ? await prisma.quotation.findFirst({ where: { id: quotationId }, select: { id: true, vlrNeto: true, vlrTotal: true } }) : null;
  if (quotationId && !quotation) throw new TesoreriaError('La cotización no existe.');

  const cuentaCaja = texto(input.cuentaCaja, 10);
  if (cuentaCaja && !esCuentaCaja(cuentaCaja)) throw new TesoreriaError('La cuenta de caja o banco no es válida.');

  const cuentaDestino = texto(input.cuentaDestino, 10);
  const cuentas = await prisma.cuentaContable.findMany();
  const documento = {
    tipo,
    fecha: input.fecha,
    terceroId,
    subtotal,
    iva,
    retencion,
    total: total || totalManual || redondear(subtotal + iva),
    detalle: texto(input.detalle, 500),
    tipoImputacion: imputacion,
    anticipoRef: texto(input.anticipoRef, 60),
    cuentaCaja,
    cuentaDestino: tipo === 'TR' ? cuentaDestino : null
  };
  let lineas;
  try {
    lineas = generarAsientos({ ...documento, lineas: manuales }, { cuentas, cuentaCaja, tipoCobro: input.tipoCobro || tipoCobroDe(quotation) });
  } catch (error) {
    throw new TesoreriaError(error.message);
  }

  return { tipo, documento, lineas, quotation, ordenRef: texto(input.ordenRef, 40) };
};

const crearDocumento = async (input, userId) => {
  const { tipo, documento, lineas, quotation, ordenRef } = await prepararDocumento(input);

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
            ordenRef,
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

// Editar cambia los datos y vuelve a generar la contabilidad desde cero, en una sola operación.
const editarDocumento = async (id, input) => {
  const actual = await prisma.documentoContable.findUnique({ where: { id } });
  if (!actual) throw new TesoreriaError('El documento no existe.', 404);
  if (actual.anulado) throw new TesoreriaError('Un documento anulado no se edita; primero hay que reactivarlo.');
  const { documento, lineas, quotation, ordenRef } = await prepararDocumento({ ...input, tipo: actual.tipo });
  const fecha = aFecha(documento.fecha);
  return prisma.$transaction(async (tx) => {
    await tx.lineaAsiento.deleteMany({ where: { documentoId: id } });
    return tx.documentoContable.update({
      where: { id },
      data: {
        ...documento,
        fecha,
        quotationId: quotation?.id || null,
        ordenRef: ordenRef || actual.ordenRef,
        lineas: { create: lineas.map((l) => ({ ...l, quotationId: quotation?.id || null, fecha })) }
      },
      include: { lineas: true }
    });
  });
};

const anularDocumento = async (id, motivo) => {
  const razon = texto(motivo, 300);
  if (!razon) throw new TesoreriaError('Escribe el motivo de la anulación.');
  const documento = await prisma.documentoContable.findUnique({ where: { id } });
  if (!documento) throw new TesoreriaError('El documento no existe.', 404);
  if (documento.anulado) throw new TesoreriaError('El documento ya estaba anulado.');
  return prisma.documentoContable.update({ where: { id }, data: { anulado: true, motivoAnulacion: razon } });
};

const reactivarDocumento = async (id) => {
  const documento = await prisma.documentoContable.findUnique({ where: { id } });
  if (!documento) throw new TesoreriaError('El documento no existe.', 404);
  if (!documento.anulado) throw new TesoreriaError('El documento no está anulado.');
  return prisma.documentoContable.update({ where: { id }, data: { anulado: false, motivoAnulacion: null } });
};

const DIA = 24 * 60 * 60 * 1000;

// Cartera por edades. 'cobrar' mira clientes (1305) y 'pagar' proveedores (2335).
// Los abonos se aplican a los cargos más viejos primero; lo que sobra queda como saldo a favor.
const cartera = async (lado, hoy = new Date()) => {
  const cuenta = lado === 'pagar' ? '2335' : '1305';
  const lineas = await prisma.lineaAsiento.findMany({
    where: { cuenta, terceroId: { not: null }, documento: { anulado: false } },
    select: { terceroId: true, debito: true, credito: true, fecha: true },
    orderBy: { fecha: 'asc' }
  });
  const porTercero = new Map();
  for (const l of lineas) {
    const cargo = lado === 'pagar' ? l.credito : l.debito;
    const abono = lado === 'pagar' ? l.debito : l.credito;
    const t = porTercero.get(l.terceroId) || { cargos: [], abonos: 0 };
    if (cargo > 0) t.cargos.push({ fecha: l.fecha, valor: cargo });
    t.abonos += abono;
    porTercero.set(l.terceroId, t);
  }
  const terceros = await prisma.client.findMany({ where: { id: { in: [...porTercero.keys()] } }, select: { id: true, razon_social: true, nit_id: true } });
  const nombres = new Map(terceros.map((t) => [t.id, t]));
  const filas = [];
  const favor = [];
  for (const [terceroId, t] of porTercero) {
    let porAplicar = t.abonos;
    const edades = { d30: 0, d60: 0, mas: 0 };
    for (const cargo of t.cargos) {
      const aplicado = Math.min(porAplicar, cargo.valor);
      porAplicar -= aplicado;
      const pendiente = cargo.valor - aplicado;
      if (pendiente <= 0.005) continue;
      const dias = Math.floor((hoy - cargo.fecha) / DIA);
      edades[dias <= 30 ? 'd30' : dias <= 60 ? 'd60' : 'mas'] += pendiente;
    }
    const total = redondear(edades.d30 + edades.d60 + edades.mas);
    const base = { terceroId, nombre: nombres.get(terceroId)?.razon_social || 'Tercero sin ficha', nit: nombres.get(terceroId)?.nit_id || null };
    if (total > 0.005) filas.push({ ...base, d30: redondear(edades.d30), d60: redondear(edades.d60), mas: redondear(edades.mas), total });
    if (porAplicar > 0.005) favor.push({ ...base, saldo: redondear(porAplicar) });
  }
  filas.sort((a, b) => b.total - a.total);
  const suma = (campo) => redondear(filas.reduce((s, f) => s + f[campo], 0));
  return { filas, favor, totales: { terceros: filas.length, d30: suma('d30'), d60: suma('d60'), mas: suma('mas'), total: suma('total') } };
};

// Movimientos de una cuenta de caja o banco, del más reciente al más viejo, con el saldo que iba quedando.
const movimientosCuenta = async (codigo) => {
  const cuenta = await prisma.cuentaContable.findUnique({ where: { codigo: String(codigo) } });
  if (!cuenta || !esCuentaCaja(cuenta.codigo)) throw new TesoreriaError('La cuenta no existe.', 404);
  const lineas = await prisma.lineaAsiento.findMany({
    where: { cuenta: cuenta.codigo, documento: { anulado: false } },
    orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
    select: { id: true, fecha: true, debito: true, credito: true, descripcion: true, documento: { select: { id: true, tipo: true, numero: true, detalle: true, tercero: { select: { razon_social: true } } } } }
  });
  let saldo = 0;
  const movimientos = lineas.map((l) => {
    saldo = redondear(saldo + l.debito - l.credito);
    return { id: l.id, fecha: l.fecha, entra: l.debito, sale: l.credito, saldo, descripcion: l.descripcion, documento: l.documento };
  }).reverse();
  return { cuenta, saldo, movimientos };
};

const CUENTAS_TERCERO = { 1305: 'Nos debe', 2335: 'Le debemos', 1330: 'Anticipos por legalizar', 1380: 'Reembolsables por cobrar', 2815: 'Depósitos en custodia', 2430: 'Garantías recibidas' };

// Todo lo que ha pasado con un tercero: sus saldos por concepto y los documentos que los explican.
const extractoTercero = async (id) => {
  const tercero = await prisma.client.findFirst({ where: { id }, select: { id: true, razon_social: true, nit_id: true, esCliente: true, esProveedor: true } });
  if (!tercero) throw new TesoreriaError('El tercero no existe.', 404);
  const lineas = await prisma.lineaAsiento.findMany({
    where: { terceroId: id, cuenta: { in: Object.keys(CUENTAS_TERCERO) }, documento: { anulado: false } },
    orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
    select: { id: true, cuenta: true, fecha: true, debito: true, credito: true, descripcion: true, documento: { select: { id: true, tipo: true, numero: true, detalle: true, quotation: { select: { consecutivo: true, nombre_evento: true } } } } }
  });
  const conceptos = Object.entries(CUENTAS_TERCERO).map(([cuenta, nombre]) => {
    const pasivo = cuenta.startsWith('2');
    let saldo = 0;
    const movimientos = lineas.filter((l) => l.cuenta === cuenta).map((l) => {
      const sube = pasivo ? l.credito : l.debito;
      const baja = pasivo ? l.debito : l.credito;
      saldo = redondear(saldo + sube - baja);
      return { id: l.id, fecha: l.fecha, sube, baja, saldo, descripcion: l.descripcion, documento: l.documento };
    });
    return { cuenta, nombre, saldo, movimientos };
  }).filter((c) => c.movimientos.length > 0);
  return { tercero, conceptos };
};

// Resultado de cada evento: lo que se vendió, lo que costó y lo que falta por cobrar y por pagar.
const eventos = async () => {
  const [sumas, primerCosto] = await Promise.all([
    prisma.lineaAsiento.groupBy({ by: ['quotationId', 'cuenta'], where: { quotationId: { not: null }, documento: { anulado: false } }, _sum: { debito: true, credito: true } }),
    prisma.documentoContable.groupBy({ by: ['quotationId'], where: { quotationId: { not: null }, anulado: false, tipo: 'FC' }, _count: true })
  ]);
  const conCosto = new Set(primerCosto.map((f) => f.quotationId));
  const porEvento = new Map();
  for (const f of sumas) {
    const e = porEvento.get(f.quotationId) || {};
    e[f.cuenta] = { debito: f._sum.debito || 0, credito: f._sum.credito || 0 };
    porEvento.set(f.quotationId, e);
  }
  const cotizaciones = await prisma.quotation.findMany({
    where: { OR: [{ id: { in: [...porEvento.keys()] } }, { estado: { in: ['APROBADA', 'EJECUCION', 'CONFIRMED', 'ACCEPTED_PENDING_OC'] } }] },
    orderBy: { consecutivo: 'desc' },
    take: 800,
    select: { id: true, consecutivo: true, nombre_evento: true, estado: true, vlrNeto: true, vlrTotal: true, evento_inicio: true, client: { select: { id: true, razon_social: true } } }
  });
  const filas = cotizaciones.map((q) => {
    const e = porEvento.get(q.id) || {};
    const deudor = (c) => redondear((e[c]?.debito || 0) - (e[c]?.credito || 0));
    const acreedor = (c) => redondear((e[c]?.credito || 0) - (e[c]?.debito || 0));
    const ingreso = acreedor('4135');
    const costo = deudor('6135');
    return {
      id: q.id, consecutivo: q.consecutivo, evento: q.nombre_evento, cliente: q.client?.razon_social || '', clienteId: q.client?.id || null,
      estadoCotizacion: q.estado, fechaEvento: q.evento_inicio, tipoCobro: tipoCobroDe(q), cotizado: q.vlrNeto,
      estado: conCosto.has(q.id) ? 'EN PRODUCCIÓN' : 'CONTRATADO',
      facturado: Boolean(e['4135']), ingreso, costo, resultado: redondear(ingreso - costo),
      cartera: deudor('1305'), porPagar: acreedor('2335'), garantias: acreedor('2430')
    };
  });
  const suma = (campo) => redondear(filas.reduce((s, f) => s + f[campo], 0));
  return { filas, totales: { eventos: filas.length, ingreso: suma('ingreso'), costo: suma('costo'), resultado: suma('resultado'), garantias: suma('garantias') } };
};

// Cotizaciones a las que se puede ligar un documento (la orden de servicio de la tesorería anterior).
const listarOrdenes = async () => {
  const filas = await prisma.quotation.findMany({
    where: { consecutivo: { not: null } },
    orderBy: { consecutivo: 'desc' },
    take: 800,
    select: { id: true, consecutivo: true, nombre_evento: true, estado: true, vlrNeto: true, vlrTotal: true, clientId: true, client: { select: { razon_social: true } } }
  });
  return filas.map((q) => ({ id: q.id, consecutivo: q.consecutivo, evento: q.nombre_evento, estado: q.estado, clienteId: q.clientId, cliente: q.client?.razon_social || '', tipoCobro: tipoCobroDe(q), subtotal: q.vlrNeto, total: q.vlrTotal }));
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
    custodia: saldo('2815'),
    garantias: saldo('2430'),
    reembolsables: saldo('1380'),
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
  reactivarDocumento,
  editarDocumento,
  extractoTercero,
  eventos,
  cartera,
  movimientosCuenta,
  listarOrdenes,
  listarTerceros,
  actualizarPapeles,
  resumen,
  tipoCobroDe
};
