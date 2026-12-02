// Tesorería: documentos con sus asientos, plan de cuentas con saldos y terceros con lo que deben y se les debe.
// Toda escritura pasa por aquí para que un documento y sus líneas se guarden o fallen juntos.
const prisma = require('../db');
const { generarAsientos, TIPOS_DOCUMENTO, IMPUTACIONES, esCuentaCaja, redondear } = require('./asientos');

const { TesoreriaError } = require('./errores');

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const aFecha = (texto) => new Date(`${texto}T00:00:00.000Z`);
const texto = (valor, max = 500) => (typeof valor === 'string' && valor.trim() ? valor.trim().slice(0, max) : null);
const numero = (valor, campo) => {
  const n = valor === undefined || valor === null || valor === '' ? 0 : Number(valor);
  if (!Number.isFinite(n) || n < 0) throw new TesoreriaError(`${campo} debe ser un número positivo.`);
  return redondear(n);
};

// Una cotización con IVA se cobra con factura (F); sin IVA, por remisión (R).
// Tesorería puede fijar el tipo de cobro y la fecha del evento; si no lo hace, valen los de la cotización.
const tipoCobroDe = (quotation) => quotation?.tesoreriaTipoCobro || (quotation && quotation.vlrTotal > quotation.vlrNeto + 0.5 ? 'F' : 'R');
const { fechaEventoDe, eventoEntre } = require('./eventoFecha');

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
    take: 12000,
    include: {
      tercero: { select: { id: true, razon_social: true } },
      quotation: { select: { id: true, nombre_evento: true, consecutivo: true } }
    }
  });
};

// Un documento con sus asientos, para verlo o editarlo.
const verDocumento = async (id) => {
  const documento = await prisma.documentoContable.findUnique({
    where: { id },
    include: {
      tercero: { select: { id: true, razon_social: true } },
      quotation: { select: { id: true, nombre_evento: true, consecutivo: true } },
      lineas: { select: { cuenta: true, debito: true, credito: true, descripcion: true } }
    }
  });
  if (!documento) throw new TesoreriaError('El documento no existe.', 404);
  return documento;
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

  if (tipo === 'RB') {
    const origen = texto(input.anticipoRef, 60);
    if (!quotation || !origen || origen === quotation.id) throw new TesoreriaError('Elige el evento que tiene el bono y el evento donde se aplica.');
    if (!(await prisma.quotation.findFirst({ where: { id: origen }, select: { id: true } }))) throw new TesoreriaError('El evento del bono no existe.');
  }
  const cuentaDestino = texto(input.cuentaDestino, 10);
  // Lo que sale de la caja menor pasa por su política antes de guardarse.
  const politica = await require('./cajaMenor').evaluar({ id: input.id, tipo, fecha: input.fecha, terceroId, cuentaCaja, tipoImputacion: imputacion, tipoCajaMenor: input.tipoCajaMenor, total: total || totalManual || redondear(subtotal + iva) });
  if (politica.bloqueos.length) throw new TesoreriaError(politica.bloqueos[0]);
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
    numeroExterno: texto(input.numeroExterno, 60) || null,
    tipoImputacion: imputacion,
    anticipoRef: texto(input.anticipoRef, 60),
    cuentaCaja,
    tipoCajaMenor: politica.aplica ? texto(input.tipoCajaMenor, 20) : null,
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

  // El egreso que nace de una factura ("Guardar y pagar" o la ventana de cuentas por pagar) queda ligado
  // a ella, solo si hay una única línea de cuentas por pagar al débito.
  const paga = tipo === 'CE' ? texto(input.pagaDocumentoId, 60) : '';
  const deCxP = lineas.filter((l) => l.cuenta === '2335' && l.debito > 0);
  if (paga && deCxP.length === 1 && (await prisma.documentoContable.findFirst({ where: { id: paga, tipo: 'FC' }, select: { id: true } }))) deCxP[0].pagaDocumentoId = paga;

  // El consecutivo se toma dentro de la transacción; si dos personas guardan a la vez, la segunda reintenta.
  for (let intento = 0; intento < 3; intento += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        const ultimo = await tx.documentoContable.aggregate({ where: { tipo }, _max: { numero: true } });
        // Cada factura de compra toma el siguiente consecutivo FC-00001, como en Qoda.
        const [fc] = tipo === 'FC' ? await tx.$queryRaw`SELECT COALESCE(MAX(SUBSTRING("consecutivoExterno" FROM 4)::int), 0) AS n FROM "DocumentoContable" WHERE "consecutivoExterno" ~ '^FC-[0-9]+$'` : [null];
        return tx.documentoContable.create({
          data: {
            ...documento,
            fecha: aFecha(documento.fecha),
            numero: (ultimo._max.numero || 0) + 1,
            consecutivoExterno: fc ? `FC-${String(Number(fc.n) + 1).padStart(5, '0')}` : null,
            quotationId: quotation?.id || null,
            ordenRef,
            createdById: userId || null,
            lineas: { create: lineas.map((l) => ({ ...l, quotationId: l.quotationId || quotation?.id || null, fecha: aFecha(documento.fecha) })) }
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
  const { documento, lineas, quotation, ordenRef } = await prepararDocumento({ ...input, tipo: actual.tipo, id });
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
        lineas: { create: lineas.map((l) => ({ ...l, quotationId: l.quotationId || quotation?.id || null, fecha })) }
      },
      include: { lineas: true }
    });
  });
};

// "Editar fecha" de Qoda: cambia la fecha del documento y la de todos sus asientos, sin rehacer nada más.
const cambiarFechaDocumento = async (id, fecha) => {
  if (!FECHA.test(String(fecha || ''))) throw new TesoreriaError('La fecha debe tener el formato AAAA-MM-DD.');
  const documento = await prisma.documentoContable.findUnique({ where: { id } });
  if (!documento) throw new TesoreriaError('El documento no existe.', 404);
  if (documento.anulado) throw new TesoreriaError('No se puede editar un documento anulado.');
  const [actualizado] = await prisma.$transaction([
    prisma.documentoContable.update({ where: { id }, data: { fecha: aFecha(fecha) } }),
    prisma.lineaAsiento.updateMany({ where: { documentoId: id }, data: { fecha: aFecha(fecha) } })
  ]);
  return actualizado;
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
// Cartera por edades. Por cobrar suma clientes (1305) y gastos reembolsables (1380); `cobro` deja solo lo
// facturado (F) o lo remisionado (R) según el evento de cada línea.
const cartera = async (lado, hoyDado = null, hasta = null, cobro = '') => {
  // Las edades se cuentan en días de calendario de Colombia.
  const ahora = new Date(Date.now() - 5 * 3600000);
  const hoy = hoyDado || new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate()));
  const cuentas = lado === 'pagar' ? ['2335'] : ['1305', '1380'];
  const hastaFecha = hasta ? { fecha: { lte: hasta } } : {};
  const lineas = await prisma.lineaAsiento.findMany({
    where: { cuenta: { in: cuentas }, terceroId: { not: null }, documento: { anulado: false }, ...hastaFecha },
    select: { terceroId: true, documentoId: true, quotationId: true, debito: true, credito: true, fecha: true, quotation: { select: { vlrNeto: true, vlrTotal: true, tesoreriaTipoCobro: true } }, documento: { select: { ordenRef: true, iva: true } } },
    orderBy: { orden: 'asc' }
  });
  // Se netea por documento y evento antes de repartir por edades: un documento editado deja su asiento,
  // la reversión y el nuevo, y leído crudo pondría un cargo fantasma en un tramo que no es.
  const netos = new Map();
  for (const l of lineas) {
    // Un documento de una orden anulada no tiene evento: se lee su cobro del IVA que lleva.
    const suCobro = l.quotation ? tipoCobroDe(l.quotation) : l.documento.ordenRef ? (l.documento.iva > 0 ? 'F' : 'R') : '';
    if (cobro && suCobro !== cobro) continue;
    const clave = `${l.terceroId}|${l.documentoId}|${l.quotationId || ''}`;
    const n = netos.get(clave) || { terceroId: l.terceroId, fecha: l.fecha, neto: 0 };
    n.neto += lado === 'pagar' ? l.credito - l.debito : l.debito - l.credito;
    netos.set(clave, n);
  }
  const porTercero = new Map();
  for (const n of netos.values()) {
    const neto = redondear(n.neto);
    if (Math.abs(neto) <= 0.01) continue;
    const t = porTercero.get(n.terceroId) || { cargos: [], abonos: 0 };
    if (neto > 0) t.cargos.push({ fecha: n.fecha, valor: neto });
    else t.abonos += -neto;
    porTercero.set(n.terceroId, t);
  }
  if (lado !== 'pagar') {
    // Recaudos viejos que abonaron a clientes el neto y no el bruto: la retención cuenta como abono.
    const recaudos = await prisma.documentoContable.findMany({ where: { tipo: 'CI', anulado: false, retencion: { gt: 0 }, terceroId: { not: null }, ...hastaFecha }, select: { terceroId: true, total: true, retencion: true, lineas: { where: { cuenta: '1305' }, select: { credito: true } } } });
    for (const d of recaudos) {
      const t = porTercero.get(d.terceroId);
      if (t && Math.abs(d.lineas.reduce((s, l) => s + l.credito, 0) - d.total) < 1) t.abonos += d.retencion;
    }
  }
  for (const t of porTercero.values()) t.cargos.sort((x, y) => x.fecha - y.fecha);
  const terceros = await prisma.client.findMany({ where: { id: { in: [...porTercero.keys()] } }, select: { id: true, razon_social: true, nit_id: true, nitTesoreria: true } });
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
    const base = { terceroId, nombre: nombres.get(terceroId)?.razon_social || 'Tercero sin ficha', nit: nombres.get(terceroId)?.nit_id || nombres.get(terceroId)?.nitTesoreria || null };
    if (total > 0.005) filas.push({ ...base, d30: redondear(edades.d30), d60: redondear(edades.d60), mas: redondear(edades.mas), total });
    if (porAplicar > 0.005) favor.push({ ...base, saldo: redondear(porAplicar) });
  }
  filas.sort((a, b) => b.total - a.total);
  const suma = (campo) => redondear(filas.reduce((s, f) => s + f[campo], 0));
  if (lado !== 'pagar') {
    // Saldos a favor como en Qoda: el neto de clientes (1305) de cada tercero, cuando queda negativo.
    const netos = await prisma.lineaAsiento.groupBy({ by: ['terceroId'], where: { cuenta: '1305', terceroId: { not: null }, documento: { anulado: false }, ...hastaFecha }, _sum: { debito: true, credito: true } });
    const aFavor = netos.map((n) => ({ terceroId: n.terceroId, saldo: redondear((n._sum.credito || 0) - (n._sum.debito || 0)) })).filter((n) => n.saldo > 0.01);
    const fichas = await prisma.client.findMany({ where: { id: { in: aFavor.map((n) => n.terceroId) } }, select: { id: true, razon_social: true, nit_id: true, nitTesoreria: true } });
    const ficha = new Map(fichas.map((t) => [t.id, t]));
    favor.length = 0;
    favor.push(...aFavor.map((n) => ({ terceroId: n.terceroId, nombre: ficha.get(n.terceroId)?.razon_social || 'Tercero sin ficha', nit: ficha.get(n.terceroId)?.nit_id || ficha.get(n.terceroId)?.nitTesoreria || null, saldo: n.saldo })).sort((a, b) => b.saldo - a.saldo));
  }
  return { filas, favor, totales: { terceros: filas.length, d30: suma('d30'), d60: suma('d60'), mas: suma('mas'), total: suma('total') } };
};

// Movimientos de una cuenta de caja o banco, del más reciente al más viejo, con el saldo que iba quedando.
const movimientosCuenta = async (codigo) => {
  const cuenta = await prisma.cuentaContable.findUnique({ where: { codigo: String(codigo) } });
  if (!cuenta || !esCuentaCaja(cuenta.codigo)) throw new TesoreriaError('La cuenta no existe.', 404);
  const lineas = await prisma.lineaAsiento.findMany({
    where: { cuenta: cuenta.codigo, documento: { anulado: false } },
    orderBy: [{ fecha: 'asc' }, { orden: 'asc' }],
    select: { id: true, fecha: true, debito: true, credito: true, descripcion: true, quotation: { select: { consecutivo: true } }, documento: { select: { id: true, tipo: true, numero: true, detalle: true, tercero: { select: { razon_social: true } } } } }
  });
  let saldo = 0;
  const movimientos = lineas.map((l) => {
    saldo = redondear(saldo + l.debito - l.credito);
    return { id: l.id, fecha: l.fecha, entra: l.debito, sale: l.credito, saldo, descripcion: l.descripcion, consecutivo: l.quotation?.consecutivo ?? null, documento: l.documento };
  }).reverse();
  return { cuenta, saldo, movimientos };
};

const CUENTAS_TERCERO = { 1305: 'Nos debe', 2335: 'Le debemos', 1330: 'Anticipos por legalizar', 1380: 'Reembolsables por cobrar', 2815: 'Depósitos en custodia', 2430: 'Garantías recibidas' };

const GRUPO_TERCERO = { 1305: 'CxC', 1380: 'Reembolsable', 1330: 'Anticipos', 2335: 'CxP', 2430: 'Garantías', 2815: 'Custodia' };

// Todo lo que ha pasado con un tercero: sus saldos por concepto y los documentos que los explican.
const extractoTercero = async (id) => {
  const tercero = await prisma.client.findFirst({ where: { id }, select: { id: true, razon_social: true, nit_id: true, nitTesoreria: true, esCliente: true, esProveedor: true } });
  if (!tercero) throw new TesoreriaError('El tercero no existe.', 404);
  const lineas = await prisma.lineaAsiento.findMany({
    where: { terceroId: id, cuenta: { in: Object.keys(CUENTAS_TERCERO) }, documento: { anulado: false } },
    orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
    select: { id: true, cuenta: true, fecha: true, debito: true, credito: true, descripcion: true, quotationId: true, documento: { select: { id: true, tipo: true, numero: true, numeroExterno: true, detalle: true, fecha: true, quotation: { select: { consecutivo: true, nombre_evento: true } } } } }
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
  // Saldo por evento de lo que debe (1305) y de lo que se le debe (2335): base del bono y del pago en lote.
  const eventosIds = [...new Set(lineas.map((l) => l.quotationId).filter(Boolean))];
  const cotizaciones = await prisma.quotation.findMany({ where: { id: { in: eventosIds } }, select: { id: true, consecutivo: true, nombre_evento: true } });
  const deEvento = new Map(cotizaciones.map((q) => [q.id, q]));
  const porEvento = (cuenta, pasivo) => {
    const saldos = new Map();
    for (const l of lineas.filter((x) => x.cuenta === cuenta)) {
      const llave = l.quotationId || '';
      saldos.set(llave, (saldos.get(llave) || 0) + (pasivo ? l.credito - l.debito : l.debito - l.credito));
    }
    return [...saldos].map(([id, saldo]) => ({ quotationId: id || null, consecutivo: deEvento.get(id)?.consecutivo || null, evento: deEvento.get(id)?.nombre_evento || 'Sin evento', saldo: redondear(saldo) })).filter((e) => Math.abs(e.saldo) > 0.005);
  };
  // El extracto como lo muestra Qoda: un renglón por documento, con el neto de sus cuentas de tercero.
  const porDoc = new Map();
  for (const l of lineas) {
    const d = porDoc.get(l.documento.id) || { documento: l.documento, deb: 0, cred: 0, fecha: null, grupos: [] };
    d.deb += l.debito || 0;
    d.cred += l.credito || 0;
    if (!d.grupos.includes(GRUPO_TERCERO[l.cuenta])) d.grupos.push(GRUPO_TERCERO[l.cuenta]);
    const dia = (l.fecha || l.documento.fecha).toISOString().slice(0, 10);
    if (!d.fecha || dia < d.fecha) d.fecha = dia;
    porDoc.set(l.documento.id, d);
  }
  const movimientos = [...porDoc.values()].map((d, orden) => ({
    id: d.documento.id, orden, fecha: d.fecha, tipo: d.documento.tipo,
    ref: d.documento.numeroExterno ? `N° ${d.documento.numeroExterno}` : (d.documento.quotation?.consecutivo ? `SS ${String(d.documento.quotation.consecutivo).padStart(6, '0')}` : ''),
    detalle: d.documento.detalle || '', grupo: d.grupos.join(' · '), debito: redondear(d.deb), credito: redondear(d.cred)
  })).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.orden - b.orden));
  const saldoDe = (cuenta) => redondear(lineas.filter((l) => l.cuenta === cuenta).reduce((t, l) => t + (cuenta.startsWith('2') ? l.credito - l.debito : l.debito - l.credito), 0));
  const saldos = { cxc: saldoDe('1305'), reembolsable: saldoDe('1380'), anticipos: saldoDe('1330'), cxp: saldoDe('2335'), garantias: saldoDe('2430'), custodia: saldoDe('2815') };
  const neto = redondear(saldos.cxc + saldos.reembolsable + saldos.anticipos - saldos.cxp - saldos.garantias - saldos.custodia);
  return { tercero, conceptos, movimientos, saldos, neto, cobrarPorEvento: porEvento('1305', false), pagarPorEvento: porEvento('2335', true) };
};

// Resultado de cada evento: lo que se vendió, lo que costó y lo que falta por cobrar y por pagar.
// Una cotización aprobada con su número ya es una orden contratada en Tesorería, aunque no tenga documentos.
// (Decisión del dueño, 2026-12-02: por eso la lista tiene más órdenes que la tesorería anterior.)
const APROBADAS = ['APROBADA', 'EJECUCION', 'CONFIRMED', 'ACCEPTED_PENDING_OC'];
const eventos = async () => {
  const [sumas, primerCosto, primeraVenta] = await Promise.all([
    prisma.lineaAsiento.groupBy({ by: ['quotationId', 'cuenta'], where: { quotationId: { not: null }, documento: { anulado: false } }, _sum: { debito: true, credito: true } }),
    prisma.documentoContable.groupBy({ by: ['quotationId'], where: { quotationId: { not: null }, anulado: false, tipo: 'FC' }, _count: true }),
    prisma.documentoContable.groupBy({ by: ['quotationId'], where: { quotationId: { not: null }, anulado: false, tipo: 'FV' }, _min: { fecha: true } })
  ]);
  const conCosto = new Set(primerCosto.map((f) => f.quotationId));
  const fechaVenta = new Map(primeraVenta.map((f) => [f.quotationId, f._min.fecha]));
  const porEvento = new Map();
  for (const f of sumas) {
    const e = porEvento.get(f.quotationId) || {};
    e[f.cuenta] = { debito: f._sum.debito || 0, credito: f._sum.credito || 0 };
    porEvento.set(f.quotationId, e);
  }
  const cotizaciones = await prisma.quotation.findMany({
    where: { OR: [{ id: { in: [...porEvento.keys()] } }, { tesoreriaAnulada: true }, { estado: { in: APROBADAS } }] },
    orderBy: { consecutivo: 'desc' },
    take: 800,
    select: { id: true, consecutivo: true, nombre_evento: true, estado: true, vlrNeto: true, vlrTotal: true, evento_inicio: true, tesoreriaFecha: true, tesoreriaTipoCobro: true, tesoreriaSolicitud: true, createdAt: true, tesoreriaAnulada: true, tesoreriaSS: true, tesoreriaCerrada: true, numeroFactura: true, client: { select: { id: true, razon_social: true } }, tesoreriaVendedor: { select: { razon_social: true } } }
  });
  // Lo que suman los documentos propios de cada orden: con un filtro, las tarjetas de la lista salen de aquí.
  const propias = await prisma.$queryRaw`SELECT d."quotationId" AS id, l."cuenta", SUM(l."debito")::float AS debito, SUM(l."credito")::float AS credito FROM "LineaAsiento" l JOIN "DocumentoContable" d ON d."id" = l."documentoId" WHERE d."quotationId" IS NOT NULL AND d."anulado" = false AND l."cuenta" IN ('4135', '6135', '5105', '5145', '5205', '2430') GROUP BY 1, 2`;
  const propio = new Map();
  for (const f of propias) {
    const p = propio.get(f.id) || { ingreso: 0, costo: 0, gastos: 0, garantias: 0 };
    const campo = f.cuenta === '4135' ? 'ingreso' : f.cuenta === '6135' ? 'costo' : f.cuenta === '2430' ? 'garantias' : 'gastos';
    p[campo] = redondear(p[campo] + (['ingreso', 'garantias'].includes(campo) ? f.credito - f.debito : f.debito - f.credito));
    propio.set(f.id, p);
  }
  const filas = cotizaciones.map((q) => {
    const e = porEvento.get(q.id) || {};
    const deudor = (c) => redondear((e[c]?.debito || 0) - (e[c]?.credito || 0));
    const acreedor = (c) => redondear((e[c]?.credito || 0) - (e[c]?.debito || 0));
    const ingreso = acreedor('4135');
    const costo = deudor('6135');
    return {
      id: q.id, anulada: q.tesoreriaAnulada, consecutivo: q.consecutivo ?? q.tesoreriaSS, evento: q.nombre_evento, cliente: q.client?.razon_social || '', clienteId: q.client?.id || null,
      estadoCotizacion: q.estado, fechaEvento: fechaEventoDe(q), fechaSolicitud: q.tesoreriaSolicitud || q.createdAt, vendedor: q.tesoreriaVendedor?.razon_social || '', enTesoreria: !q.tesoreriaAnulada && (q.tesoreriaCerrada || porEvento.has(q.id) || (APROBADAS.includes(q.estado) && q.consecutivo != null)), sinDocumentos: !porEvento.has(q.id), tipoCobro: tipoCobroDe(q), cotizado: q.vlrNeto,
      estado: q.tesoreriaCerrada ? 'CERRADO' : conCosto.has(q.id) ? 'EN PRODUCCIÓN' : 'CONTRATADO',
      numeroFactura: q.numeroFactura, primeraFactura: fechaVenta.get(q.id) || null,
      facturado: Boolean(e['4135']), ingreso, costo, resultado: redondear(ingreso - costo),
      cartera: deudor('1305'), porPagar: acreedor('2335'), garantias: acreedor('2430'), propio: propio.get(q.id) || null
    };
  });
  const suma = (campo) => redondear(filas.reduce((s, f) => s + f[campo], 0));
  // Eventos de meses ya vencidos que siguen abiertos: el cierre de mes exige revisarlos.
  const hoy = new Date(Date.now() - 5 * 3600000);
  const inicioMes = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), 1));
  const pendientes = filas.filter((f) => !f.anulada && f.estado !== 'CERRADO' && (f.ingreso || f.costo) && f.fechaEvento && f.fechaEvento < inicioMes);
  for (const f of pendientes) f.sinCerrar = true;
  const sinCerrar = pendientes.length;
  const sinCerrarMeses = new Set(pendientes.map((f) => new Date(f.fechaEvento.getTime() - 5 * 3600000).toISOString().slice(0, 7))).size;
  // Las tarjetas miran el negocio entero: el costo incluye lo que no se cargó a ningún evento, el resultado
  // operativo descuenta administración, mantenimiento y comisiones, y las garantías son todas las vigentes.
  const globales = await sumasPorCuenta({ cuenta: { in: ['6135', '5105', '5145', '5205', '2430'] }, NOT: { documento: { ordenRef: { not: null }, quotationId: null } } });
  const deudorGlobal = (c) => redondear((globales.get(c)?.debito || 0) - (globales.get(c)?.credito || 0));
  const ingreso = suma('ingreso'); const costo = deudorGlobal('6135');
  return { filas, sinCerrar, sinCerrarMeses, totales: { eventos: filas.filter((f) => f.enTesoreria).length, porAbrir: filas.filter((f) => !f.enTesoreria && !f.anulada).length, anuladas: filas.filter((f) => f.anulada).length, ingreso, costo, resultado: redondear(ingreso - costo - deudorGlobal('5105') - deudorGlobal('5145') - deudorGlobal('5205')), garantias: redondear(-deudorGlobal('2430')) } };
};

// Varios pagos a un mismo proveedor de una sola vez: un comprobante de egreso por cada evento.
const pagoEnLote = async (input, userId, recaudo = false) => {
  const pagos = Array.isArray(input.pagos) ? input.pagos.slice(0, 40) : [];
  if (!pagos.length) throw new TesoreriaError(recaudo ? 'Marca al menos una orden para recaudar.' : 'Marca al menos una deuda para pagar.');
  const cuerpos = pagos.map((p) => ({ tipo: recaudo ? 'CI' : 'CE', tipoImputacion: recaudo ? 'recaudo' : 'proveedor', fecha: input.fecha, terceroId: input.terceroId, cuentaCaja: input.cuentaCaja, quotationId: p.quotationId || null, total: p.total, detalle: texto(input.detalle, 300) || (recaudo ? 'Recaudo de facturas' : 'Pago en lote') }));
  if (!input.cuentaCaja) throw new TesoreriaError(recaudo ? 'Elige la cuenta donde entra la plata.' : 'Elige la cuenta de pago.');
  // Primero se valida todo; solo si ninguno falla se guardan.
  for (const cuerpo of cuerpos) await prepararDocumento(cuerpo);
  const creados = [];
  for (const cuerpo of cuerpos) creados.push(await crearDocumento(cuerpo, userId));
  return { documentos: creados.map((d) => ({ id: d.id, tipo: d.tipo, numero: d.numero, total: d.total })), total: redondear(creados.reduce((s, d) => s + d.total, 0)) };
};

// Los cinco puntos que se revisan antes de cerrar un evento. Dos bloquean; tres se declaran.
// Los cinco puntos que Qoda revisa antes de cerrar una orden: dos bloquean y tres se declaran.
const chequeoCierre = async (id) => {
  const q = await prisma.quotation.findFirst({ where: { id }, select: { id: true, consecutivo: true, nombre_evento: true, vlrNeto: true, vlrTotal: true, tesoreriaTipoCobro: true, tesoreriaCerrada: true, numeroFactura: true } });
  if (!q) throw new TesoreriaError('El evento no existe.', 404);
  const [documentos, sumas] = await Promise.all([
    prisma.documentoContable.findMany({ where: { quotationId: id, anulado: false, tipo: { in: ['FV', 'FC', 'CI', 'CE'] } }, orderBy: [{ fecha: 'asc' }, { numero: 'asc' }], select: { tipo: true, total: true, numeroExterno: true } }),
    prisma.lineaAsiento.groupBy({ by: ['cuenta'], where: { quotationId: id, documento: { anulado: false }, cuenta: { in: ['1305', '2335'] } }, _sum: { debito: true, credito: true } })
  ]);
  const de = (tipo) => documentos.filter((d) => d.tipo === tipo);
  const total = (lista) => redondear(lista.reduce((s, d) => s + (d.total || 0), 0));
  const saldo = (cuenta) => sumas.find((f) => f.cuenta === cuenta)?._sum || { debito: 0, credito: 0 };
  const cartera = redondear((saldo('1305').debito || 0) - (saldo('1305').credito || 0));
  const deuda = redondear((saldo('2335').credito || 0) - (saldo('2335').debito || 0));
  const tipoCobro = tipoCobroDe(q);
  const fvs = de('FV'); const fcs = de('FC'); const sinNumero = fvs.filter((d) => !String(d.numeroExterno || '').trim());
  const puntos = [{ clave: 'fv', nombre: 'Factura de venta', clase: 'bloqueante', ok: fvs.length > 0, cantidad: fvs.length, total: total(fvs) }];
  if (tipoCobro === 'F') puntos.push({ clave: 'numfv', nombre: 'Número de factura (cobro F)', clase: 'bloqueante', ok: fvs.length > 0 && sinNumero.length === 0, cantidad: fvs.length, sinNumero: sinNumero.length, numeros: fvs.map((d) => d.numeroExterno).filter(Boolean) });
  puntos.push(
    { clave: 'costos', nombre: 'Costos del evento', clase: 'declarable', ok: fcs.length > 0, cantidad: fcs.length, total: total(fcs), declaracion: 'Confirmo que este evento no generó costos' },
    { clave: 'cxc', nombre: 'Cartera del cliente', clase: 'declarable', ok: Math.abs(cartera) < 0.01, saldo: cartera, movimientos: de('CI').length, declaracion: 'Confirmo que queda cartera pendiente de cobro' },
    { clave: 'cxp', nombre: 'Deuda con proveedores', clase: 'declarable', ok: Math.abs(deuda) < 0.01, saldo: deuda, movimientos: de('CE').length, declaracion: 'Confirmo que queda deuda pendiente de pago' }
  );
  return { evento: { id: q.id, consecutivo: q.consecutivo, nombre: q.nombre_evento, tipoCobro, cerrado: q.tesoreriaCerrada, numeroFactura: q.numeroFactura }, puntos };
};

// "Ver listado" de Qoda: las órdenes de meses vencidos que siguen abiertas y qué le falta a cada una.
const ordenesSinCerrar = async () => {
  const { filas } = await eventos();
  const pendientes = filas.filter((f) => f.sinCerrar).sort((x, y) => new Date(x.fechaEvento) - new Date(y.fechaEvento) || x.consecutivo - y.consecutivo);
  const salida = [];
  for (const f of pendientes) {
    const { puntos } = await chequeoCierre(f.id);
    const faltan = puntos.filter((p) => !p.ok && p.aplica !== false);
    salida.push({ id: f.id, consecutivo: f.consecutivo, evento: f.evento, cliente: f.cliente, fechaEvento: f.fechaEvento, falta: faltan.map((p) => p.nombre), bloqueado: faltan.some((p) => p.clase === 'bloqueante') });
  }
  return salida;
};

const cerrarOrden = async (id, input = {}) => {
  const { evento, puntos } = await chequeoCierre(id);
  if (evento.cerrado) throw new TesoreriaError('El evento ya estaba cerrado.');
  if (puntos.some((p) => p.clase === 'bloqueante' && !p.ok)) throw new TesoreriaError('No se puede cerrar: falta registrar lo marcado en rojo.');
  const confirmadas = input.confirmaciones || {};
  const pendiente = puntos.find((p) => p.clase === 'declarable' && !p.ok && confirmadas[p.clave] !== true);
  if (pendiente) throw new TesoreriaError(`Falta confirmar: ${pendiente.nombre.toLowerCase()}.`);
  // El número de factura del evento queda con los de sus facturas de venta, como lo muestra la lista.
  const numeros = puntos.find((p) => p.clave === 'numfv')?.numeros || [];
  await prisma.quotation.update({ where: { id }, data: { tesoreriaCerrada: true, tesoreriaCerradaAt: new Date(), ...(numeros.length ? { numeroFactura: numeros.join(', ').slice(0, 120) } : {}) } });
  return { cerrado: true };
};

const reabrirOrden = async (id) => {
  const { count } = await prisma.quotation.updateMany({ where: { id, tesoreriaCerrada: true }, data: { tesoreriaCerrada: false, tesoreriaCerradaAt: null } });
  if (!count) throw new TesoreriaError('El evento no está cerrado.');
  return { cerrado: false };
};

// Plata de terceros que está en las cuentas: depósitos en custodia y garantías por devolver.
const depositos = async () => {
  const filas = await prisma.lineaAsiento.groupBy({ by: ['terceroId', 'cuenta'], where: { cuenta: { in: ['2815', '2430'] }, terceroId: { not: null }, documento: { anulado: false } }, _sum: { debito: true, credito: true } });
  const terceros = await prisma.client.findMany({ where: { id: { in: filas.map((f) => f.terceroId).filter(Boolean) } }, select: { id: true, razon_social: true } });
  const nombre = new Map(terceros.map((t) => [t.id, t.razon_social]));
  const porTercero = new Map();
  for (const f of filas) {
    const t = porTercero.get(f.terceroId) || { terceroId: f.terceroId, nombre: nombre.get(f.terceroId) || 'Sin tercero', custodia: 0, garantias: 0 };
    t[f.cuenta === '2815' ? 'custodia' : 'garantias'] = redondear((f._sum.credito || 0) - (f._sum.debito || 0));
    porTercero.set(f.terceroId, t);
  }
  return [...porTercero.values()].map((t) => ({ ...t, total: redondear(t.custodia + t.garantias) })).filter((t) => Math.abs(t.total) > 0.005).sort((a, b) => b.total - a.total);
};

// Cotizaciones a las que se puede ligar un documento (la orden de servicio de la tesorería anterior).
const listarOrdenes = async () => {
  const filas = await prisma.quotation.findMany({
    where: { consecutivo: { not: null } },
    orderBy: { consecutivo: 'desc' },
    take: 800,
    select: { id: true, consecutivo: true, nombre_evento: true, estado: true, vlrNeto: true, vlrTotal: true, tesoreriaTipoCobro: true, clientId: true, client: { select: { razon_social: true } } }
  });
  return filas.map((q) => ({ id: q.id, consecutivo: q.consecutivo, evento: q.nombre_evento, estado: q.estado, clienteId: q.clientId, cliente: q.client?.razon_social || '', tipoCobro: tipoCobroDe(q), subtotal: q.vlrNeto, total: q.vlrTotal }));
};

// Terceros con su saldo por cobrar (1305) y por pagar (2335).
const listarTerceros = async () => {
  const [clientes, filas] = await Promise.all([
    prisma.client.findMany({
      orderBy: { razon_social: 'asc' },
      select: { id: true, razon_social: true, nit_id: true, nitTesoreria: true, email: true, telefono: true, esCliente: true, esProveedor: true, esVendedor: true, esComunidad: true, comisionPct: true, activoTesoreria: true }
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

// Datos del tercero que maneja tesorería. El NIT y el correo son únicos: se avisa en vez de fallar.
const datosTercero = async (input, id = null) => {
  const data = {};
  for (const campo of ['esCliente', 'esProveedor', 'esVendedor', 'esComunidad']) {
    if (typeof input[campo] === 'boolean') data[campo] = input[campo];
  }
  if (typeof input.activo === 'boolean') data.activoTesoreria = input.activo;
  if (input.comisionPct !== undefined) {
    data.comisionPct = input.comisionPct === null || input.comisionPct === '' ? null : numero(input.comisionPct, 'La comisión');
    if (data.comisionPct !== null && (data.comisionPct < 0 || data.comisionPct > 100)) throw new TesoreriaError('La comisión va de 0 a 100.');
  }
  if (input.razon_social !== undefined) {
    data.razon_social = String(input.razon_social || '').trim().slice(0, 200);
    if (!data.razon_social) throw new TesoreriaError('La razón social es obligatoria.');
  }
  if (input.telefono !== undefined) data.telefono = String(input.telefono || '').trim().slice(0, 40) || null;
  for (const [campo, columna, nombre] of [['nit_id', 'nit_id', 'NIT o cédula'], ['email', 'email', 'correo']]) {
    if (input[campo] === undefined) continue;
    const valor = String(input[campo] || '').trim().slice(0, 120) || null;
    if (campo === 'email' && valor && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(valor)) throw new TesoreriaError('El correo no es válido.');
    if (valor) {
      // Las fichas borradas también ocupan el valor, y las consultas normales no las muestran.
      const duenas = await prisma.$queryRawUnsafe(`SELECT id, razon_social, "deletedAt" FROM "Client" WHERE "${columna}" = $1`, valor);
      const otra = duenas.find((d) => d.id !== id);
      if (otra) throw new TesoreriaError(`Ese ${nombre} ya lo tiene ${otra.deletedAt ? 'una ficha borrada' : otra.razon_social}.`);
    }
    data[campo] = valor;
  }
  return data;
};

const actualizarPapeles = async (id, input) => {
  const existe = await prisma.client.findFirst({ where: { id }, select: { id: true } });
  if (!existe) throw new TesoreriaError('El tercero no existe.', 404);
  // Como en Qoda, la ficha se corrige completa desde tesorería.
  const { esCliente, esProveedor, esVendedor, esComunidad, comisionPct, activo, razon_social, nit_id, telefono, email } = input;
  return prisma.client.update({ where: { id }, data: await datosTercero({ esCliente, esProveedor, esVendedor, esComunidad, comisionPct, activo, razon_social, nit_id, telefono, email }, id) });
};

const crearTercero = async (input) => {
  const data = await datosTercero({ esCliente: false, ...input });
  if (!data.razon_social) throw new TesoreriaError('La razón social es obligatoria.');
  if (!data.esCliente && !data.esProveedor && !data.esVendedor && !data.esComunidad) throw new TesoreriaError('Marca al menos un papel: cliente, proveedor, vendedor o comunidad.');
  return prisma.client.create({ data: { documentType: 'NIT', ...data } });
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
  verDocumento,
  crearDocumento,
  anularDocumento,
  cambiarFechaDocumento,
  reactivarDocumento,
  editarDocumento,
  extractoTercero,
  pagoEnLote,
  chequeoCierre,
  ordenesSinCerrar,
  cerrarOrden,
  reabrirOrden,
  depositos,
  eventos,
  cartera,
  movimientosCuenta,
  listarOrdenes,
  listarTerceros,
  actualizarPapeles,
  crearTercero,
  resumen,
  tipoCobroDe,
  fechaEventoDe,
  eventoEntre
};
