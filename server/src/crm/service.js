// CRM: oportunidades comerciales, su bitácora y el paso a cliente y a cotización.
// Las reglas (semáforo, bandejas, números) están en ./reglas.js; aquí solo se lee y se escribe.
const prisma = require('../db');
const reglas = require('./reglas');

class CrmError extends Error {
  constructor(message, status = 400, extra = {}) { super(message); this.status = status; this.extra = extra; }
}

const texto = (valor, max = 300) => {
  if (valor === null || valor === undefined) return null;
  const limpio = String(valor).trim();
  return limpio ? limpio.slice(0, max) : null;
};
// Fecha sin hora ('AAAA-MM-DD'): se guarda como ese día, sin corrimiento por zona horaria.
const soloFecha = (valor, campo) => {
  if (valor === null || valor === undefined || valor === '') return null;
  const clave = String(valor).slice(0, 10);
  const fecha = new Date(`${clave}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clave) || Number.isNaN(fecha.getTime())) throw new CrmError(`La fecha de ${campo} no es válida.`);
  return fecha;
};
const numero = (valor, campo, { entero = false } = {}) => {
  if (valor === null || valor === undefined || valor === '') return null;
  const n = Number(valor);
  if (!Number.isFinite(n) || n < 0 || (entero && !Number.isInteger(n))) throw new CrmError(`El valor de ${campo} no es válido.`);
  return n;
};

const INCLUIR = {
  responsable: { select: { id: true, nombre: true } },
  client: { select: { id: true, razon_social: true, deletedAt: true } },
  quotation: { select: { id: true, consecutivo: true, nombre_evento: true, estado: true, vlrTotal: true } }
};
const GESTIONES = { orderBy: { ocurrioEn: 'desc' }, include: { autor: { select: { id: true, nombre: true } } } };
// Para el semáforo y el embudo basta lo mínimo de cada gestión.
const GESTIONES_MINIMAS = { select: { tipo: true, ocurrioEn: true, etapaNueva: true } };

const presentar = (oportunidad, ahora = new Date()) => {
  const { gestiones, ...resto } = oportunidad;
  return {
    ...resto,
    codigo: reglas.codigo(oportunidad.consecutivo),
    nombre: oportunidad.empresa || oportunidad.contacto || 'Sin nombre',
    fechaEvento: reglas.diaDeFecha(oportunidad.fechaEvento),
    proximoSeguimiento: reglas.diaDeFecha(oportunidad.proximoSeguimiento),
    grupo: reglas.grupoDe(oportunidad.etapa),
    etapaNombre: reglas.nombreEtapa(oportunidad.etapa),
    semaforo: reglas.semaforo(oportunidad, gestiones || [], ahora),
    bandeja: reglas.bandeja(oportunidad, ahora)
  };
};
const presentarFicha = (oportunidad) => ({
  ...presentar(oportunidad),
  gestiones: oportunidad.gestiones.map((gestion) => ({ ...gestion, proximoSeguimiento: reglas.diaDeFecha(gestion.proximoSeguimiento) }))
});

const buscarUna = async (id, tx = prisma) => {
  const oportunidad = await tx.crmOportunidad.findUnique({ where: { id }, include: { ...INCLUIR, gestiones: GESTIONES } });
  if (!oportunidad) throw new CrmError('La oportunidad no existe.', 404);
  return oportunidad;
};
const ficha = async (id) => presentarFicha(await buscarUna(id));

// Datos que la persona escribe en el formulario. `parcial` deja intacto lo que no llega.
const datosDeFormulario = async (cuerpo, { parcial = false } = {}) => {
  const datos = {};
  const poner = (campo, valor) => { if (!parcial || Object.hasOwn(cuerpo, campo)) datos[campo] = valor(); };
  for (const campo of ['contacto', 'empresa', 'telefono', 'email', 'ciudad', 'tipoEvento', 'lugar', 'origenDetalle', 'proximaAccion']) {
    poner(campo, () => texto(cuerpo[campo]));
  }
  poner('interes', () => texto(cuerpo.interes, 2000));
  poner('notas', () => texto(cuerpo.notas, 4000));
  poner('fechaEvento', () => soloFecha(cuerpo.fechaEvento, 'evento'));
  poner('proximoSeguimiento', () => soloFecha(cuerpo.proximoSeguimiento, 'seguimiento'));
  poner('invitados', () => numero(cuerpo.invitados, 'invitados', { entero: true }));
  poner('valorEstimado', () => numero(cuerpo.valorEstimado, 'valor estimado'));
  if (Object.hasOwn(cuerpo, 'origen') || !parcial) {
    const origen = cuerpo.origen || 'OTRO';
    if (!reglas.esOrigen(origen)) throw new CrmError('El origen no es válido.');
    datos.origen = origen;
  }
  if (Object.hasOwn(cuerpo, 'prioridad') || !parcial) {
    const prioridad = cuerpo.prioridad || 'MEDIA';
    if (!reglas.esPrioridad(prioridad)) throw new CrmError('La prioridad no es válida.');
    datos.prioridad = prioridad;
  }
  if (Object.hasOwn(cuerpo, 'responsableId')) {
    datos.responsableId = cuerpo.responsableId || null;
    if (datos.responsableId && !(await prisma.user.findFirst({ where: { id: datos.responsableId, isActive: true, deletedAt: null } }))) {
      throw new CrmError('La persona responsable no existe o está inactiva.');
    }
  }
  return datos;
};

const crear = async (cuerpo, userId) => {
  const datos = await datosDeFormulario(cuerpo);
  if (!datos.contacto && !datos.empresa) throw new CrmError('Escribe el nombre del contacto o de la empresa.');
  if (!Object.hasOwn(cuerpo, 'responsableId')) datos.responsableId = userId || null;
  const creada = await prisma.crmOportunidad.create({ data: { ...datos, createdById: userId || null } });
  return ficha(creada.id);
};

const editar = async (id, cuerpo) => {
  const actual = await buscarUna(id);
  const datos = await datosDeFormulario(cuerpo, { parcial: true });
  const contacto = Object.hasOwn(datos, 'contacto') ? datos.contacto : actual.contacto;
  const empresa = Object.hasOwn(datos, 'empresa') ? datos.empresa : actual.empresa;
  if (!contacto && !empresa) throw new CrmError('Escribe el nombre del contacto o de la empresa.');
  await prisma.crmOportunidad.update({ where: { id }, data: datos });
  return ficha(id);
};

const filtro = (consulta = {}) => {
  const where = { archivedAt: consulta.archivadas === '1' ? { not: null } : null };
  if (consulta.etapa) where.etapa = consulta.etapa;
  if (consulta.origen) where.origen = consulta.origen;
  if (consulta.prioridad) where.prioridad = consulta.prioridad;
  if (consulta.responsableId) where.responsableId = consulta.responsableId === 'NADIE' ? null : consulta.responsableId;
  const buscar = texto(consulta.buscar, 80);
  if (buscar) {
    where.OR = ['contacto', 'empresa', 'telefono', 'email', 'tipoEvento', 'lugar'].map((campo) => ({ [campo]: { contains: buscar, mode: 'insensitive' } }));
  }
  return where;
};

const leer = async (consulta) => {
  const ahora = new Date();
  const filas = await prisma.crmOportunidad.findMany({
    where: filtro(consulta), include: { ...INCLUIR, gestiones: GESTIONES_MINIMAS }, orderBy: [{ ingresoEn: 'desc' }, { consecutivo: 'desc' }]
  });
  return { filas, ahora };
};

const listar = async (consulta = {}) => {
  const { filas, ahora } = await leer(consulta);
  const lista = filas.map((fila) => presentar(fila, ahora));
  return consulta.semaforo ? lista.filter((fila) => fila.semaforo.valor === consulta.semaforo) : lista;
};

const tablero = async (consulta = {}) => {
  const { filas, ahora } = await leer({ ...consulta, archivadas: undefined });
  return { numeros: reglas.numeros(filas, ahora), oportunidades: filas.map((fila) => presentar(fila, ahora)) };
};

const seguimientos = async (consulta = {}) => {
  const lista = await listar({ ...consulta, archivadas: undefined });
  const porFecha = (a, b) => String(a.proximoSeguimiento || '').localeCompare(String(b.proximoSeguimiento || ''));
  return Object.fromEntries(reglas.BANDEJAS.map(({ valor }) => [valor, lista.filter((fila) => fila.bandeja === valor).sort(porFecha)]));
};

// Cambia la etapa y deja el cambio en la bitácora, en la misma transacción.
const moverEtapa = async (tx, oportunidad, etapa, { autorId = null, nota = null, motivoPerdida = null, ahora = new Date() } = {}) => {
  if (oportunidad.etapa === etapa) return false;
  const datos = { etapa, ultimaGestionEn: ahora };
  const grupo = reglas.grupoDe(etapa);
  datos.cerradaEn = ['GANADA', 'CERRADA'].includes(grupo) ? ahora : null;
  datos.motivoPerdida = grupo === 'CERRADA' ? motivoPerdida : null;
  if (etapa === 'COTIZACION_ENVIADA' && !oportunidad.cotizacionEnviadaEn) datos.cotizacionEnviadaEn = ahora;
  if (etapa !== 'POR_GESTIONAR' && !oportunidad.primerContactoEn && grupo !== 'CERRADA') datos.primerContactoEn = ahora;
  // Lo ganado o cerrado ya no tiene próxima acción pendiente.
  if (!reglas.pideGestion(etapa)) { datos.proximaAccion = null; datos.proximoSeguimiento = null; }
  await tx.crmOportunidad.update({ where: { id: oportunidad.id }, data: datos });
  await tx.crmGestion.create({
    data: { oportunidadId: oportunidad.id, tipo: 'CAMBIO_ETAPA', ocurrioEn: ahora, nota, etapaAnterior: oportunidad.etapa, etapaNueva: etapa, autorId }
  });
  return true;
};

const cambiarEtapa = async (id, cuerpo, userId) => {
  const etapa = cuerpo?.etapa;
  if (!reglas.esEtapa(etapa)) throw new CrmError('La etapa no es válida.');
  const motivoPerdida = texto(cuerpo.motivoPerdida, 500);
  if (etapa === 'PERDIDO' && !motivoPerdida) throw new CrmError('Escribe por qué se perdió la oportunidad.');
  await prisma.$transaction(async (tx) => {
    const oportunidad = await buscarUna(id, tx);
    await moverEtapa(tx, oportunidad, etapa, { autorId: userId, motivoPerdida, nota: motivoPerdida });
  });
  return ficha(id);
};

const registrarGestion = async (id, cuerpo, userId) => {
  const tipo = cuerpo?.tipo;
  if (!reglas.esTipoGestion(tipo) || tipo === 'CAMBIO_ETAPA') throw new CrmError('El tipo de gestión no es válido.');
  const nota = texto(cuerpo.nota, 4000);
  const resultado = texto(cuerpo.resultado, 1000);
  if (!nota && !resultado) throw new CrmError('Escribe qué se hizo o qué pasó.');
  const ocurrioEn = cuerpo.ocurrioEn ? new Date(cuerpo.ocurrioEn) : new Date();
  if (Number.isNaN(ocurrioEn.getTime()) || ocurrioEn > new Date(Date.now() + 60_000)) throw new CrmError('La fecha de la gestión no es válida.');
  const proximaAccion = texto(cuerpo.proximaAccion);
  const proximoSeguimiento = soloFecha(cuerpo.proximoSeguimiento, 'seguimiento');
  const requestId = texto(cuerpo.requestId, 80);

  if (requestId && userId && await prisma.crmGestion.findFirst({ where: { autorId: userId, requestId } })) return ficha(id);
  await prisma.$transaction(async (tx) => {
    const oportunidad = await buscarUna(id, tx);
    await tx.crmGestion.create({
      data: { oportunidadId: id, tipo, ocurrioEn, nota, resultado, proximaAccion, proximoSeguimiento, autorId: userId || null, requestId }
    });
    const datos = {};
    if (!oportunidad.ultimaGestionEn || ocurrioEn > oportunidad.ultimaGestionEn) datos.ultimaGestionEn = ocurrioEn;
    if (reglas.porTipo.get(tipo).contacto && (!oportunidad.primerContactoEn || ocurrioEn < oportunidad.primerContactoEn)) datos.primerContactoEn = ocurrioEn;
    // La próxima acción de la oportunidad es la de su gestión más reciente.
    if (reglas.pideGestion(oportunidad.etapa) && (proximaAccion || proximoSeguimiento || tipo !== 'NOTA')) {
      datos.proximaAccion = proximaAccion;
      datos.proximoSeguimiento = proximoSeguimiento;
    }
    if (Object.keys(datos).length) await tx.crmOportunidad.update({ where: { id }, data: datos });
    // Estas gestiones son, además, un avance de etapa.
    const actual = { ...oportunidad, ...datos };
    const avance = { COTIZACION_ENVIADA: 'COTIZACION_ENVIADA', VISITA: 'VISITA' }[tipo] || (oportunidad.etapa === 'POR_GESTIONAR' && reglas.porTipo.get(tipo).contacto ? 'CONTACTADO' : null);
    if (avance && reglas.esAbierta(oportunidad.etapa) && reglas.ordenEtapa(avance) > reglas.ordenEtapa(oportunidad.etapa)) {
      await moverEtapa(tx, actual, avance, { autorId: userId, ahora: ocurrioEn });
    }
  });
  return ficha(id);
};

const fijarSemaforo = async (id, cuerpo) => {
  await buscarUna(id);
  const valor = cuerpo?.valor || null;
  if (valor && !reglas.esSemaforo(valor)) throw new CrmError('El color no es válido.');
  const motivo = texto(cuerpo?.motivo, 300);
  if (valor && !motivo) throw new CrmError('Escribe por qué fijas el color a mano.');
  await prisma.crmOportunidad.update({ where: { id }, data: { semaforoManual: valor, semaforoMotivo: valor ? motivo : null } });
  return ficha(id);
};

const archivar = async (id, cuerpo) => {
  await buscarUna(id);
  await prisma.crmOportunidad.update({ where: { id }, data: { archivedAt: cuerpo?.archivar === false ? null : new Date() } });
  return ficha(id);
};

// Convierte la oportunidad en cliente sin volver a escribir sus datos, o la enlaza a un cliente que ya existe.
const pasarACliente = async (id, cuerpo, userId) => {
  const oportunidad = await buscarUna(id);
  if (oportunidad.clientId && !cuerpo?.clientId) throw new CrmError('La oportunidad ya tiene un cliente.', 409);
  let clientId = cuerpo?.clientId || null;
  if (clientId) {
    if (!(await prisma.client.findFirst({ where: { id: clientId, deletedAt: null } }))) throw new CrmError('El cliente no existe.', 404);
  } else {
    // El correo es único entre clientes, también los borrados: si ya está, se ofrece enlazar en vez de duplicar.
    const email = oportunidad.email ? oportunidad.email.toLowerCase() : null;
    const [repetido] = email
      ? await prisma.$queryRaw`SELECT id, razon_social, "deletedAt" FROM "Client" WHERE lower(email) = ${email} LIMIT 1`
      : [];
    if (repetido && !repetido.deletedAt) {
      throw new CrmError(`Ya existe el cliente «${repetido.razon_social}» con ese correo.`, 409, { clienteExistente: { id: repetido.id, razon_social: repetido.razon_social } });
    }
    const creado = await prisma.client.create({
      data: {
        razon_social: oportunidad.empresa || oportunidad.contacto,
        responsable: oportunidad.contacto,
        telefono: oportunidad.telefono,
        // Un correo que ocupa una ficha borrada queda solo en el contacto, para no chocar con la regla de único.
        email: repetido ? null : oportunidad.email,
        ciudad: oportunidad.ciudad,
        documentType: oportunidad.empresa ? 'NIT' : 'CC',
        observaciones: `Creado desde la oportunidad ${reglas.codigo(oportunidad.consecutivo)} del CRM.`,
        contacts: oportunidad.contacto
          ? { create: [{ name: oportunidad.contacto, email: oportunidad.email, phone: oportunidad.telefono, isPrimary: true }] }
          : undefined
      }
    });
    clientId = creado.id;
  }
  await prisma.$transaction([
    prisma.crmOportunidad.update({ where: { id }, data: { clientId } }),
    prisma.crmGestion.create({
      data: { oportunidadId: id, tipo: 'NOTA', nota: cuerpo?.clientId ? 'Oportunidad enlazada a un cliente existente.' : 'Oportunidad convertida en cliente.', autorId: userId || null }
    })
  ]);
  return ficha(id);
};

const enlazarCotizacion = async (id, cuerpo, userId) => {
  const oportunidad = await buscarUna(id);
  const quotationId = cuerpo?.quotationId || null;
  if (!quotationId) {
    await prisma.crmOportunidad.update({ where: { id }, data: { quotationId: null } });
    return ficha(id);
  }
  const cotizacion = await prisma.quotation.findFirst({ where: { id: quotationId, deletedAt: null } });
  if (!cotizacion) throw new CrmError('La cotización no existe.', 404);
  if (oportunidad.clientId && oportunidad.clientId !== cotizacion.clientId) throw new CrmError('La cotización es de otro cliente.');
  await prisma.$transaction(async (tx) => {
    await tx.crmOportunidad.update({ where: { id }, data: { quotationId, clientId: cotizacion.clientId, valorEstimado: cotizacion.vlrTotal || oportunidad.valorEstimado } });
    await tx.crmGestion.create({ data: { oportunidadId: id, tipo: 'NOTA', nota: `Cotización «${cotizacion.nombre_evento}» enlazada.`, autorId: userId || null } });
    const destino = reglas.etapaPorCotizacion(oportunidad.etapa, cotizacion.estado);
    if (destino) await moverEtapa(tx, oportunidad, destino, { autorId: userId, nota: 'Por el estado de la cotización.' });
  });
  return ficha(id);
};

// Lo llama la base cada vez que una cotización cambia de estado (server/src/db.js): las oportunidades
// enlazadas avanzan solas. Nunca devuelve una oportunidad ni reabre una cerrada.
const alCambiarCotizacion = async (cotizacion, cliente = prisma) => {
  if (!cotizacion?.id || !cotizacion.estado) return 0;
  const enlazadas = await cliente.crmOportunidad.findMany({ where: { quotationId: cotizacion.id, archivedAt: null } });
  let movidas = 0;
  for (const oportunidad of enlazadas) {
    const destino = reglas.etapaPorCotizacion(oportunidad.etapa, cotizacion.estado);
    if (!destino) continue;
    await cliente.$transaction(async (tx) => {
      if (Number.isFinite(cotizacion.vlrTotal) && cotizacion.vlrTotal > 0) await tx.crmOportunidad.update({ where: { id: oportunidad.id }, data: { valorEstimado: cotizacion.vlrTotal } });
      await moverEtapa(tx, oportunidad, destino, { nota: 'Por el estado de la cotización.' });
    });
    movidas += 1;
  }
  return movidas;
};

const catalogos = async () => ({
  ...reglas.catalogos(),
  responsables: await prisma.user.findMany({ where: { isActive: true, deletedAt: null }, select: { id: true, nombre: true }, orderBy: { nombre: 'asc' } })
});

module.exports = {
  CrmError, crear, editar, ficha, listar, tablero, seguimientos, cambiarEtapa, registrarGestion, fijarSemaforo,
  archivar, pasarACliente, enlazarCotizacion, alCambiarCotizacion, catalogos
};
