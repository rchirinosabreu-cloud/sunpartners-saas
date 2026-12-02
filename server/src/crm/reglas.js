// Reglas comerciales del CRM, sin base de datos: catálogos, semáforo, bandeja de seguimientos y números
// del tablero. El servicio y las pruebas leen de aquí para que cada cosa signifique lo mismo en todas partes.
// Los días se cuentan en hora de Bogotá (UTC-5).

const UMBRALES = Object.freeze({
  vencidoDias: 7,        // un seguimiento con más días de atraso pone la oportunidad en rojo
  quietaDias: 21,        // una oportunidad abierta sin gestión en este plazo se pone en rojo
  sinRespuesta: 3,       // gestiones seguidas nuestras sin respuesta del cliente
  respuestaReciente: 7   // una respuesta o reunión dentro de estos días la mantiene en verde
});

const ETAPAS = Object.freeze([
  { valor: 'POR_GESTIONAR', nombre: 'Por gestionar', grupo: 'ABIERTA' },
  { valor: 'CONTACTADO', nombre: 'Contactado', grupo: 'ABIERTA' },
  { valor: 'VISITA', nombre: 'Visita o reunión', grupo: 'ABIERTA' },
  { valor: 'COTIZACION_ENVIADA', nombre: 'Cotización enviada', grupo: 'ABIERTA' },
  { valor: 'NEGOCIACION', nombre: 'Negociación', grupo: 'ABIERTA' },
  { valor: 'SIN_RESPUESTA', nombre: 'Sin respuesta', grupo: 'ABIERTA' },
  { valor: 'APROBADA', nombre: 'Aprobada, por formalizar', grupo: 'APROBADA' },
  { valor: 'GANADO', nombre: 'Ganado', grupo: 'GANADA' },
  { valor: 'PERDIDO', nombre: 'Perdido', grupo: 'CERRADA' },
  { valor: 'DESCARTADO', nombre: 'Descartado', grupo: 'CERRADA' }
].map((etapa, orden) => Object.freeze({ ...etapa, orden })));

const ORIGENES = Object.freeze([
  { valor: 'INSTAGRAM', nombre: 'Instagram' },
  { valor: 'WHATSAPP', nombre: 'WhatsApp' },
  { valor: 'PAGINA_WEB', nombre: 'Página web' },
  { valor: 'PAUTA', nombre: 'Anuncio pagado' },
  { valor: 'REFERIDO', nombre: 'Referido' },
  { valor: 'CLIENTE_ANTERIOR', nombre: 'Cliente anterior' },
  { valor: 'ALIADO', nombre: 'Aliado o planeador' },
  { valor: 'LLAMADA', nombre: 'Llamada' },
  { valor: 'CORREO', nombre: 'Correo' },
  { valor: 'OTRO', nombre: 'Otro' }
]);

const PRIORIDADES = Object.freeze([
  { valor: 'ALTA', nombre: 'Alta' }, { valor: 'MEDIA', nombre: 'Media' }, { valor: 'BAJA', nombre: 'Baja' }
]);

const SEMAFOROS = Object.freeze([
  { valor: 'VERDE', nombre: 'Verde', descripcion: 'Avanza: hay respuesta o movimiento real.' },
  { valor: 'AMARILLO', nombre: 'Amarillo', descripcion: 'Viva, pero necesita seguimiento.' },
  { valor: 'ROJO', nombre: 'Rojo', descripcion: 'Quieta, sin respuesta o en riesgo.' }
]);

// sentido: SALE = escribimos o llamamos nosotros, ENTRA = respondió el cliente, INTERNA = registro propio.
const TIPOS_GESTION = Object.freeze([
  { valor: 'LLAMADA', nombre: 'Llamada', sentido: 'SALE', contacto: true },
  { valor: 'WHATSAPP', nombre: 'WhatsApp', sentido: 'SALE', contacto: true },
  { valor: 'CORREO', nombre: 'Correo', sentido: 'SALE', contacto: true },
  { valor: 'MENSAJE_REDES', nombre: 'Mensaje en redes', sentido: 'SALE', contacto: true },
  { valor: 'VISITA', nombre: 'Visita o reunión', sentido: 'ENTRA', contacto: true },
  { valor: 'COTIZACION_ENVIADA', nombre: 'Cotización enviada', sentido: 'SALE', contacto: true },
  { valor: 'RESPUESTA_CLIENTE', nombre: 'Respuesta del cliente', sentido: 'ENTRA', contacto: true },
  { valor: 'NOTA', nombre: 'Nota interna', sentido: 'INTERNA', contacto: false },
  { valor: 'CAMBIO_ETAPA', nombre: 'Cambio de etapa', sentido: 'INTERNA', contacto: false }
]);

const BANDEJAS = Object.freeze([
  { valor: 'VENCIDO', nombre: 'Vencidos' }, { valor: 'HOY', nombre: 'Hoy' },
  { valor: 'SEMANA', nombre: 'Esta semana' }, { valor: 'SIN_FECHA', nombre: 'Sin fecha' }
]);

const porEtapa = new Map(ETAPAS.map((etapa) => [etapa.valor, etapa]));
const porTipo = new Map(TIPOS_GESTION.map((tipo) => [tipo.valor, tipo]));
const esDe = (lista) => (valor) => lista.some((item) => item.valor === valor);

const esEtapa = (valor) => porEtapa.has(valor);
const esOrigen = esDe(ORIGENES);
const esPrioridad = esDe(PRIORIDADES);
const esSemaforo = esDe(SEMAFOROS);
const esTipoGestion = (valor) => porTipo.has(valor);
const grupoDe = (etapa) => porEtapa.get(etapa)?.grupo ?? null;
const nombreEtapa = (etapa) => porEtapa.get(etapa)?.nombre ?? etapa;
const ordenEtapa = (etapa) => porEtapa.get(etapa)?.orden ?? -1;
const esAbierta = (etapa) => grupoDe(etapa) === 'ABIERTA';
// Con trabajo pendiente: abiertas y aprobadas que falta formalizar.
const pideGestion = (etapa) => ['ABIERTA', 'APROBADA'].includes(grupoDe(etapa));
const codigo = (consecutivo) => `OP-${String(consecutivo ?? 0).padStart(4, '0')}`;

// ---- Calendario de Bogotá ----------------------------------------------------------------------

const CLAVE = /^(\d{4})-(\d{2})-(\d{2})/;
const formato = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' });

// 'AAAA-MM-DD' del día de Bogotá. Una clave de día ya escrita pasa tal cual.
const diaBogota = (valor) => {
  if (valor === null || valor === undefined || valor === '') return null;
  if (typeof valor === 'string' && valor.length === 10 && CLAVE.test(valor)) return valor;
  const fecha = valor instanceof Date ? valor : new Date(valor);
  return Number.isNaN(fecha.getTime()) ? null : formato.format(fecha);
};

// Una fecha sin hora (columna de solo fecha) viene como medianoche UTC: su día es el escrito, no el de Bogotá.
const diaDeFecha = (valor) => {
  if (valor instanceof Date && !Number.isNaN(valor.getTime())) return valor.toISOString().slice(0, 10);
  return diaBogota(valor);
};

const numeroDeDia = (clave) => {
  const [, anio, mes, dia] = CLAVE.exec(clave);
  return Math.round(Date.UTC(Number(anio), Number(mes) - 1, Number(dia)) / 86_400_000);
};

const diasEntreClaves = (desde, hasta) => (desde && hasta ? numeroDeDia(hasta) - numeroDeDia(desde) : null);
// Días de calendario de Bogotá entre dos momentos (positivo si `hasta` es posterior).
const diasEntre = (desde, hasta) => diasEntreClaves(diaBogota(desde), diaBogota(hasta));
const diaSemana = (clave) => ((numeroDeDia(clave) + 4) % 7 + 7) % 7; // 0 = domingo

// En qué bandeja del trabajo diario cae la oportunidad. null si ya está ganada o cerrada.
const bandeja = (oportunidad, ahora = new Date()) => {
  if (!pideGestion(oportunidad?.etapa)) return null;
  const meta = diaDeFecha(oportunidad?.proximoSeguimiento);
  if (!meta) return 'SIN_FECHA';
  const hoy = diaBogota(ahora);
  const falta = diasEntreClaves(hoy, meta);
  if (falta < 0) return 'VENCIDO';
  if (falta === 0) return 'HOY';
  return falta <= (7 - diaSemana(hoy)) % 7 ? 'SEMANA' : 'FUTURO';
};

// ---- Semáforo ----------------------------------------------------------------------------------

// Devuelve { valor, modo, motivo }. La primera regla que aplique gana; `modo` es MANUAL si alguien lo fijó.
const semaforo = (oportunidad = {}, gestiones = [], ahora = new Date()) => {
  if (esSemaforo(oportunidad.semaforoManual)) {
    return { valor: oportunidad.semaforoManual, modo: 'MANUAL', motivo: oportunidad.semaforoMotivo || 'Fijado a mano.' };
  }
  const auto = (valor, motivo) => ({ valor, modo: 'AUTO', motivo });
  const grupo = grupoDe(oportunidad.etapa);
  if (grupo === 'CERRADA') return auto('ROJO', 'Oportunidad cerrada sin venta.');
  if (oportunidad.etapa === 'SIN_RESPUESTA') return auto('ROJO', 'El cliente no responde.');
  if (grupo === 'APROBADA') return auto('VERDE', 'Cotización aprobada; falta formalizar.');
  if (grupo === 'GANADA') return auto('VERDE', 'Oportunidad ganada.');

  const atraso = oportunidad.proximoSeguimiento ? diasEntreClaves(diaDeFecha(oportunidad.proximoSeguimiento), diaBogota(ahora)) : null;
  if (atraso !== null && atraso > UMBRALES.vencidoDias) return auto('ROJO', `Seguimiento vencido hace ${atraso} días.`);

  const referencia = oportunidad.ultimaGestionEn || oportunidad.ingresoEn || oportunidad.createdAt;
  const quieta = referencia ? diasEntre(referencia, ahora) : null;
  if (quieta !== null && quieta > UMBRALES.quietaDias) return auto('ROJO', `Sin gestión hace ${quieta} días.`);

  const contactos = [...gestiones]
    .sort((a, b) => new Date(b.ocurrioEn) - new Date(a.ocurrioEn))
    .filter((gestion) => porTipo.get(gestion.tipo)?.contacto);
  const ultimos = contactos.slice(0, UMBRALES.sinRespuesta);
  if (ultimos.length === UMBRALES.sinRespuesta && ultimos.every((gestion) => porTipo.get(gestion.tipo).sentido === 'SALE')) {
    return auto('ROJO', `${UMBRALES.sinRespuesta} gestiones seguidas sin respuesta del cliente.`);
  }
  const respuesta = contactos.find((gestion) => porTipo.get(gestion.tipo).sentido === 'ENTRA');
  if (respuesta && diasEntre(respuesta.ocurrioEn, ahora) <= UMBRALES.respuestaReciente) return auto('VERDE', 'Hubo respuesta o reunión reciente.');
  return auto('AMARILLO', 'Viva; requiere seguimiento.');
};

// ---- Números del tablero -----------------------------------------------------------------------

const contar = (lista, clave) => lista.reduce((suma, item) => {
  const valor = clave(item);
  if (valor !== null && valor !== undefined) suma[valor] = (suma[valor] || 0) + 1;
  return suma;
}, {});
const promedio = (valores) => (valores.length ? Math.round((valores.reduce((a, b) => a + b, 0) / valores.length) * 100) / 100 : null);
// Una etapa cuenta como alcanzada solo con evidencia: está ahí ahora o un cambio de etapa lo registró.
const llegoA = (oportunidad, etapa) => oportunidad.etapa === etapa
  || (oportunidad.gestiones || []).some((gestion) => gestion.tipo === 'CAMBIO_ETAPA' && gestion.etapaNueva === etapa);

// Todo lo que muestra el tablero. Cada oportunidad debe traer sus gestiones (tipo, ocurrioEn, etapaNueva).
const numeros = (oportunidades = [], ahora = new Date()) => {
  const porSemaforo = { VERDE: 0, AMARILLO: 0, ROJO: 0 };
  const seguimientos = { VENCIDO: 0, HOY: 0, SEMANA: 0, SIN_FECHA: 0 };
  let valorAbierto = 0; let valorGanado = 0;
  for (const oportunidad of oportunidades) {
    porSemaforo[semaforo(oportunidad, oportunidad.gestiones || [], ahora).valor] += 1;
    const donde = bandeja(oportunidad, ahora);
    if (donde in seguimientos) seguimientos[donde] += 1;
    const valor = Number(oportunidad.valorEstimado);
    if (Number.isFinite(valor)) {
      if (pideGestion(oportunidad.etapa)) valorAbierto += valor;
      if (oportunidad.etapa === 'GANADO') valorGanado += valor;
    }
  }
  const grupos = contar(oportunidades, (oportunidad) => grupoDe(oportunidad.etapa));
  const contactadas = oportunidades.filter((o) => o.primerContactoEn).length;
  const cotizadas = oportunidades.filter((o) => o.cotizacionEnviadaEn || llegoA(o, 'COTIZACION_ENVIADA')).length;
  const ganadas = grupos.GANADA || 0;
  const tasa = (parte) => (oportunidades.length ? Math.round((parte / oportunidades.length) * 100) / 100 : null);
  return {
    total: oportunidades.length,
    abiertas: grupos.ABIERTA || 0,
    aprobadas: grupos.APROBADA || 0,
    ganadas,
    cerradas: grupos.CERRADA || 0,
    porSemaforo,
    porEtapa: contar(oportunidades, (o) => o.etapa),
    porOrigen: contar(oportunidades, (o) => o.origen),
    seguimientos,
    embudo: {
      cantidades: { ingresadas: oportunidades.length, contactadas, cotizadas, ganadas },
      tasas: { contactadas: tasa(contactadas), cotizadas: tasa(cotizadas), ganadas: tasa(ganadas) }
    },
    valorAbierto,
    valorGanado,
    diasHastaPrimerContacto: promedio(oportunidades.filter((o) => o.ingresoEn && o.primerContactoEn).map((o) => diasEntre(o.ingresoEn, o.primerContactoEn)))
  };
};

// Etapa a la que lleva el estado de la cotización enlazada. null = la cotización no mueve la oportunidad.
const ETAPA_POR_COTIZACION = Object.freeze({
  ENVIADA: 'COTIZACION_ENVIADA', APROBADA: 'APROBADA', ACCEPTED_PENDING_OC: 'APROBADA', CONFIRMED: 'GANADO', EJECUCION: 'GANADO'
});
// La cotización solo empuja hacia adelante una oportunidad viva: no reabre lo cerrado ni la devuelve.
const etapaPorCotizacion = (etapaActual, estadoCotizacion) => {
  const destino = ETAPA_POR_COTIZACION[estadoCotizacion];
  if (!destino || !pideGestion(etapaActual)) return null;
  return ordenEtapa(destino) > ordenEtapa(etapaActual) ? destino : null;
};

const catalogos = () => ({ etapas: ETAPAS, origenes: ORIGENES, prioridades: PRIORIDADES, semaforos: SEMAFOROS, tiposGestion: TIPOS_GESTION, bandejas: BANDEJAS, umbrales: UMBRALES });

module.exports = {
  UMBRALES, ETAPAS, ORIGENES, PRIORIDADES, SEMAFOROS, TIPOS_GESTION, BANDEJAS,
  esEtapa, esOrigen, esPrioridad, esSemaforo, esTipoGestion, grupoDe, nombreEtapa, ordenEtapa, esAbierta, pideGestion,
  codigo, diaBogota, diaDeFecha, diasEntre, bandeja, semaforo, numeros, etapaPorCotizacion, catalogos, porTipo
};
