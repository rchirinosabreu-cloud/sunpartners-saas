// Caja menor. No es un tipo de documento: es una cuenta que hace de fondo (la que trae `cajaMenor`
// en el plan de cuentas). Todo se calcula de los movimientos de esa cuenta desde su constitución.
// Este módulo no escribe asientos ni corrige nada: aclarar un hallazgo deja constancia, no cambia el dato.
const { Prisma } = require('@prisma/client');
const prisma = require('../db');
const { redondear } = require('./asientos');
const { TesoreriaError } = require('./errores');

const DIA = 24 * 60 * 60 * 1000;
// El tipo de gasto lo decide quien responde por el fondo: no se puede deducir del documento.
const TIPOS_GASTO = Object.freeze({ viatico: 'Viático', anticipo: 'Anticipo', gasto_menor: 'Gasto menor', contingencia: 'Contingencia', otro: 'Otro' });
// Lo que la política prohíbe pagar o recibir por caja menor.
const IMPUTACION_PROHIBIDA = Object.freeze({ comision: 'comisiones', inversion: 'compra de activos', dividendo: 'préstamos o retiros personales', custodia: 'dinero de terceros ajeno a la operación' });
const DOCUMENTO_PROHIBIDO = Object.freeze({ DIV: 'es un retiro del dueño', CI: 'al fondo solo entra plata por el traslado de reposición', GAR: 'una garantía de cliente no es un gasto de caja menor' });
const iso = (fecha) => fecha.toISOString().slice(0, 10);
const hoyColombia = () => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
const diasEntre = (desde, hasta) => Math.round((new Date(`${hasta}T00:00:00Z`) - new Date(`${desde}T00:00:00Z`)) / DIA);
const etiqueta = (d) => `${d.tipo}-${String(d.numero).padStart(4, '0')}`;

const cuentaFondo = async () => {
  const cuenta = await prisma.cuentaContable.findFirst({ where: { activa: true, cajaMenor: { not: Prisma.DbNull } }, orderBy: { codigo: 'asc' } });
  return cuenta && cuenta.cajaMenor && typeof cuenta.cajaMenor === 'object' ? cuenta : null;
};

// Efecto neto de cada documento sobre el fondo, desde la constitución. Se netea por documento porque uno
// editado deja su asiento, la reversión y el nuevo: leídas sueltas, las líneas mostrarían giros que no existen.
const movimientosDelFondo = async (cuenta) => {
  const p = cuenta.cajaMenor;
  const lineas = await prisma.lineaAsiento.findMany({
    where: { cuenta: cuenta.codigo, documento: { anulado: false, fecha: { gte: new Date(`${p.fechaConstitucion}T00:00:00Z`) } } },
    orderBy: { orden: 'asc' },
    select: { debito: true, credito: true, documento: { select: { id: true, tipo: true, numero: true, numeroExterno: true, fecha: true, detalle: true, total: true, tipoCajaMenor: true, tercero: { select: { id: true, razon_social: true } } } } }
  });
  const porDocumento = new Map();
  for (const l of lineas) {
    const m = porDocumento.get(l.documento.id) || { documento: l.documento, neto: 0 };
    m.neto += l.debito - l.credito;
    porDocumento.set(l.documento.id, m);
  }
  const anticipos = [...porDocumento.values()].filter((m) => m.documento.tipo === 'ADV').map((m) => m.documento.id);
  const legalizados = new Set(anticipos.length ? (await prisma.documentoContable.findMany({ where: { tipo: 'FC', anulado: false, anticipoRef: { in: anticipos } }, select: { anticipoRef: true } })).map((d) => d.anticipoRef) : []);
  const todos = [...porDocumento.values()]
    .map((m) => ({ docId: m.documento.id, documento: m.documento.numeroExterno ? `${m.documento.tipo} ${m.documento.numeroExterno}` : etiqueta(m.documento), tipo: m.documento.tipo, fecha: iso(m.documento.fecha), detalle: m.documento.detalle, tercero: m.documento.tercero?.razon_social || null, terceroId: m.documento.tercero?.id || null, tipoCajaMenor: m.documento.tipoCajaMenor || null, neto: redondear(m.neto), legalizado: legalizados.has(m.documento.id) }));
  // El orden es el de Qoda: por fecha, y dentro del día como se escribieron.
  const porFecha = (x, y) => (x.fecha < y.fecha ? -1 : x.fecha > y.fecha ? 1 : 0);
  return { fondo: todos.filter((m) => Math.abs(m.neto) > 0.01).sort(porFecha), reimputados: todos.filter((m) => Math.abs(m.neto) <= 0.01).sort(porFecha) };
};

const sumarDias = (dia, n) => new Date(Date.parse(`${dia}T00:00:00Z`) + n * DIA).toISOString().slice(0, 10);
const dineroTexto = (valor) => `$ ${new Intl.NumberFormat('es-CO').format(Math.round(valor))}`;
const fechaTexto = (dia) => dia.split('-').reverse().join('/');

// Hasta cuándo había plazo para pedir el reembolso: a los días de la política, o antes si el gasto
// acumulado cruzó el porcentaje del fondo.
const vencimiento = (desde, egresos, p) => {
  if (!desde) return null;
  const limite = sumarDias(desde, p.reposicionDias);
  let acumulado = 0; let cruce = null;
  for (const f of egresos.slice().sort((x, y) => (x.fecha < y.fecha ? -1 : x.fecha > y.fecha ? 1 : 0))) {
    acumulado += -f.neto;
    if (!cruce && p.fondoAutorizado && acumulado >= p.reposicionPctEjecutado * p.fondoAutorizado) cruce = f.fecha < desde ? desde : f.fecha;
  }
  if (cruce && cruce < limite) return { vence: cruce, motivo: `${Math.round(p.reposicionPctEjecutado * 100)} % ejecutado` };
  return { vence: limite, motivo: `${p.reposicionDias} días` };
};

const analisis = async (hoy = hoyColombia()) => {
  const cuenta = await cuentaFondo();
  if (!cuenta) return { configurada: false };
  const p = cuenta.cajaMenor;
  const [mov, solicitudes, aclaraciones] = await Promise.all([
    movimientosDelFondo(cuenta),
    prisma.solicitudCajaMenor.findMany({ where: { cuenta: cuenta.codigo }, orderBy: { numero: 'asc' } }),
    prisma.aclaracionCajaMenor.findMany()
  ]);
  const aclarado = new Map(aclaraciones.map((a) => [a.clave, a.texto]));
  const hallazgos = [];
  const hall = (h) => hallazgos.push({ ...h, aclaracion: aclarado.get(h.clave) || null });
  const filaPorId = new Map(mov.fondo.map((f) => [f.docId, f]));
  const estadoSolicitudes = solicitudes.map((s) => ({ id: s.id, numero: s.numero, desde: iso(s.desde), hasta: iso(s.hasta), total: s.total, gastos: s.gastos, creada: iso(s.createdAt), estado: 'PENDIENTE', reposicion: null }));
  const enSolicitud = new Set(estadoSolicitudes.flatMap((s) => (Array.isArray(s.gastos) ? s.gastos.map((g) => g.docId) : [])));
  const primeraSolicitud = estadoSolicitudes[0]?.creada || null;

  let billetera = 0; let constitucion = null; let bolsa = []; let desdeLegado = null; let ultimoIngreso = null;
  const reembolsos = []; const anticipos = []; const sinEnlazar = [];
  for (const f of mov.fondo) {
    billetera += f.neto;
    // ── Entradas al fondo ──
    if (f.tipo === 'TR' && f.neto > 0) {
      if (f.fecha === p.fechaConstitucion) {
        if (!constitucion) {
          constitucion = f;
          const dif = redondear(f.neto - p.fondoAutorizado);
          if (Math.abs(dif) > 0.01) hall({ clave: `const-monto:${f.docId}`, tipo: 'Constitución', monto: dif, fecha: f.fecha, documento: f.documento, detalle: `La constitución trasladó ${dineroTexto(f.neto)} y el fondo autorizado es ${dineroTexto(p.fondoAutorizado)}. ¿El monto del traslado es el correcto?` });
        } else {
          hall({ clave: `const-extra:${f.docId}`, tipo: 'Constitución', monto: f.neto, fecha: f.fecha, documento: f.documento, detalle: `El fondo recibió otro traslado de ${dineroTexto(f.neto)} con la fecha de la constitución (${fechaTexto(f.fecha)}). Un fondo se constituye una sola vez. ¿Se registró dos veces, o es un reembolso que quedó con la fecha de la apertura?` });
        }
        ultimoIngreso = f.fecha; desdeLegado = f.fecha;
        continue;
      }
      // Cada reposición paga la solicitud pendiente más antigua.
      const sol = estadoSolicitudes.find((x) => x.estado === 'PENDIENTE' && x.creada <= f.fecha);
      if (sol) {
        sol.estado = 'REEMBOLSADA';
        sol.reposicion = { documento: f.documento, fecha: f.fecha, valor: f.neto };
        const egresos = (Array.isArray(sol.gastos) ? sol.gastos : []).map((g) => filaPorId.get(g.docId)).filter(Boolean);
        const cubierto = redondear(egresos.reduce((t, x) => t - x.neto, 0));
        const v = vencimiento(sol.desde || ultimoIngreso, egresos, p);
        reembolsos.push({ fila: f, fecha: f.fecha, monto: f.neto, origen: 'solicitud', solicitud: sol.numero, egresos, cubierto, diferencia: redondear(f.neto - cubierto), venc: v, tramitado: sol.creada, diasTarde: v ? diasEntre(v.vence, sol.creada) : null });
      } else if (!primeraSolicitud || f.fecha < primeraSolicitud) {
        // Reembolso anterior a las solicitudes: no se sabe qué egresos cubrió, porque se registraron
        // después contra la lista en papel. Los del periodo quedan solo de referencia.
        const egresos = bolsa; bolsa = [];
        const desde = desdeLegado || ultimoIngreso;
        const vence = desde ? sumarDias(desde, p.reposicionDias) : null;
        reembolsos.push({ fila: f, fecha: f.fecha, monto: f.neto, origen: 'fecha', solicitud: null, egresos, cubierto: null, diferencia: null, desde, venc: vence ? { vence, motivo: `${p.reposicionDias} días` } : null, tramitado: f.fecha, diasTarde: vence ? diasEntre(vence, f.fecha) : null });
      } else {
        sinEnlazar.push(f);
        ultimoIngreso = f.fecha;
        continue;
      }
      ultimoIngreso = f.fecha; desdeLegado = f.fecha;
      continue;
    }
    if (f.neto > 0) {
      hall({ clave: `ingreso:${f.docId}`, tipo: 'Ingreso no autorizado', monto: f.neto, fecha: f.fecha, documento: f.documento, detalle: `Entraron ${dineroTexto(f.neto)} al fondo con un ${f.documento}. Al fondo solo entra plata por traslado de constitución o de reembolso. ¿De dónde salió esa plata?` });
      continue;
    }
    // ── Salidas del fondo ──
    if (f.tipo === 'ADV' && !f.legalizado) { anticipos.push(f); continue; }
    if (f.tipo === 'TR') {
      hall({ clave: `salida:${f.docId}`, tipo: 'Salida sin soporte', monto: f.neto, fecha: f.fecha, documento: f.documento, detalle: `Salieron ${dineroTexto(-f.neto)} del fondo con un ${f.documento} que no es un gasto soportado. ¿A dónde fue esa plata?` });
      continue;
    }
    if (-f.neto > p.topeGastoIndividual + 0.01 && f.tipoCajaMenor !== 'viatico' && f.tipoCajaMenor !== 'anticipo') {
      hall({ clave: `tope:${f.docId}`, tipo: 'Gasto sobre el tope', monto: null, fecha: f.fecha, documento: f.documento, detalle: `El ${f.documento} del ${fechaTexto(f.fecha)} por ${dineroTexto(-f.neto)} supera el tope de ${dineroTexto(p.topeGastoIndividual)} por gasto. ¿Este pago salió de verdad de la caja menor? Si fue de otra cuenta, hay que corregir el documento.` });
    }
    if (enSolicitud.has(f.docId)) continue;
    bolsa.push(f);
  }
  billetera = redondear(billetera);

  reembolsos.forEach((r, i) => {
    const n = i + 1;
    if (r.origen === 'solicitud' && Math.abs(r.diferencia) > 0.01) {
      hall({ clave: `reemb-desc:${r.fila.docId}`, tipo: 'Reembolso descuadrado', monto: r.diferencia, fecha: r.fecha, documento: r.fila.documento, detalle: `El reembolso ${n} (solicitud ${r.solicitud}) del ${fechaTexto(r.fecha)} trasladó ${dineroTexto(r.monto)} y los ${r.egresos.length} egresos que cubre suman ${dineroTexto(r.cubierto)}${r.diferencia > 0 ? `: entró ${dineroTexto(r.diferencia)} de más.` : `: faltaron ${dineroTexto(-r.diferencia)}.`}` });
    }
    if (r.diasTarde !== null && r.diasTarde > 0) {
      hall({ clave: `tarde:${r.fila.docId}`, tipo: 'Reembolso tardío', monto: null, fecha: r.fecha, documento: r.fila.documento, detalle: `El reembolso ${n} se tramitó el ${fechaTexto(r.tramitado)} y la política lo exigía el ${fechaTexto(r.venc.vence)} (por ${r.venc.motivo}): ${r.diasTarde} ${r.diasTarde === 1 ? 'día' : 'días'} tarde. ¿Qué demoró la solicitud?` });
    }
  });
  // Lo anterior a las solicitudes va en un solo hallazgo: lo repuesto contra lo gastado en todo el periodo.
  const legado = reembolsos.filter((r) => r.origen === 'fecha');
  if (legado.length) {
    const repuesto = redondear(legado.reduce((t, r) => t + r.monto, 0));
    const egresos = legado.flatMap((r) => r.egresos);
    const gastado = redondear(egresos.reduce((t, x) => t - x.neto, 0));
    const dif = redondear(repuesto - gastado);
    const ultimo = legado[legado.length - 1];
    if (Math.abs(dif) > 0.01) {
      hall({ clave: `legado:${legado[0].fila.docId}`, tipo: 'Reembolsos sin solicitud', monto: dif, fecha: ultimo.fecha, documento: ultimo.fila.documento, detalle: `Del ${fechaTexto(constitucion ? constitucion.fecha : legado[0].desde)} al ${fechaTexto(ultimo.fecha)} hubo ${legado.length} reembolso(s) sin solicitud por ${dineroTexto(repuesto)}, y los ${egresos.length} egresos fechados en ese periodo suman ${dineroTexto(gastado)}${dif < 0 ? `: faltó reponer ${dineroTexto(-dif)}.` : `: se repuso ${dineroTexto(dif)} de más.`} No se sabe qué egresos cubrió cada traslado.` });
    }
  }
  for (const f of mov.reimputados) {
    hall({ clave: `reimp:${f.docId}`, tipo: 'Gasto movido a otra cuenta', monto: null, fecha: f.fecha, documento: f.documento, detalle: `El ${f.documento} del ${fechaTexto(f.fecha)} se registró contra la caja menor y después se editó a otra cuenta. Si salió de verdad del fondo, la billetera está sobrestimada.` });
  }

  const ciclo = bolsa.map((m) => ({ ...m, valor: -m.neto }));
  const gastadoCiclo = redondear(ciclo.reduce((t, m) => t + m.valor, 0));
  const pendientes = estadoSolicitudes.filter((x) => x.estado === 'PENDIENTE');
  const solicitado = redondear(pendientes.reduce((t, x) => t + (Array.isArray(x.gastos) ? x.gastos : []).reduce((u, g) => u + (filaPorId.has(g.docId) ? -filaPorId.get(g.docId).neto : 0), 0), 0));
  const anticiposValor = redondear(anticipos.reduce((t, x) => t - x.neto, 0));
  const sinEnlazarValor = redondear(sinEnlazar.reduce((t, x) => t + x.neto, 0));
  const totalControlado = redondear(billetera + gastadoCiclo + solicitado + anticiposValor);
  const diferencia = redondear(totalControlado - p.fondoAutorizado);

  // Los que mueven plata primero, de mayor a menor; después el resto por fecha.
  hallazgos.sort((x, y) => {
    const xm = x.monto !== null; const ym = y.monto !== null;
    if (xm !== ym) return xm ? -1 : 1;
    if (xm) return Math.abs(y.monto) - Math.abs(x.monto);
    return x.fecha < y.fecha ? -1 : x.fecha > y.fecha ? 1 : 0;
  });
  // La diferencia del fondo, explicada por los hallazgos que mueven plata.
  const componentes = hallazgos.filter((h) => h.monto !== null).map((h) => ({ nombre: h.tipo, monto: h.monto, clave: h.clave }));
  if (Math.abs(sinEnlazarValor) > 0.01) componentes.push({ nombre: 'Traslados sin enlazar a su solicitud', monto: sinEnlazarValor, clave: null });
  const explicado = redondear(componentes.reduce((t, c) => t + c.monto, 0));
  if (Math.abs(diferencia - explicado) > 0.01) componentes.push({ nombre: 'Diferencia sin explicar', monto: redondear(diferencia - explicado), clave: null });

  // Reloj del ciclo: corre desde el último ingreso al fondo o la última solicitud, lo más reciente.
  const ultimaSolicitud = estadoSolicitudes[estadoSolicitudes.length - 1]?.creada || null;
  const inicioCiclo = [ultimoIngreso, ultimaSolicitud].filter(Boolean).sort().pop() || p.fechaConstitucion;
  const avisos = [];
  let reloj = null;
  if (bolsa.length) {
    const v = vencimiento(inicioCiclo, bolsa, p);
    const pct = p.fondoAutorizado ? (gastadoCiclo + anticiposValor) / p.fondoAutorizado : 0;
    reloj = { desde: inicioCiclo, vence: v.vence, motivo: v.motivo, pct, dias: diasEntre(v.vence, hoy), diasCorridos: diasEntre(inicioCiclo, hoy) };
    if (pct >= p.reposicionPctEjecutado) avisos.push(`Ya se ejecutó el ${Math.round(pct * 100)} % del fondo: toca pedir el reembolso.`);
    if (reloj.dias > 0) avisos.push(`El plazo para pedir el reembolso venció el ${fechaTexto(v.vence)} (por ${v.motivo}): van ${reloj.dias} días.`);
  }
  const vencidas = pendientes.filter((x) => diasEntre(x.creada, hoy) > p.reposicionDias);
  if (vencidas.length) avisos.push(`${vencidas.length} solicitud de reembolso lleva más de ${p.reposicionDias} días sin reponerse.`);
  const porBeneficiario = [...ciclo.reduce((mapa, m) => mapa.set(m.tercero || 'Sin tercero', redondear((mapa.get(m.tercero || 'Sin tercero') || 0) + m.valor)), new Map())]
    .map(([nombre, valor]) => ({ nombre, valor })).sort((x, y) => y.valor - x.valor);

  // Qué se reembolsa: por el tipo de gasto cuando el documento lo trae.
  const porTipo = [...ciclo.reduce((mapa, m) => mapa.set(m.tipoCajaMenor || '', redondear((mapa.get(m.tipoCajaMenor || '') || 0) + m.valor)), new Map())]
    .map(([tipo, valor]) => ({ tipo, nombre: TIPOS_GASTO[tipo] || 'Sin tipo', valor })).sort((x, y) => y.valor - x.valor);

  return {
    configurada: true,
    cuenta: { codigo: cuenta.codigo, nombre: cuenta.nombre },
    politica: p,
    fondoAutorizado: p.fondoAutorizado, billetera, pendienteReembolso: redondear(gastadoCiclo + solicitado), gastadoCiclo, solicitado,
    anticipos: anticipos.map((m) => ({ ...m, valor: -m.neto })), anticiposValor, totalControlado, diferencia, componentes,
    inicioCiclo, reloj, avisos, ciclo, porBeneficiario, porTipo,
    reembolsos: reembolsos.map((r, i) => ({ numero: i + 1, documento: r.fila.documento, fecha: r.fecha, monto: r.monto, origen: r.origen, solicitud: r.solicitud, egresos: r.egresos.length, cubierto: r.cubierto ?? redondear(r.egresos.reduce((t, x) => t - x.neto, 0)), diferencia: r.diferencia, vence: r.venc?.vence || null, diasTarde: r.diasTarde })).reverse(),
    sinEnlazar,
    solicitudes: estadoSolicitudes.reverse(),
    hallazgos,
    sinAclarar: hallazgos.filter((h) => !h.aclaracion).length,
    movimientos: mov.fondo.slice().reverse()
  };
};

// Congela los gastos del ciclo en una solicitud numerada. La reposición se registra después como traslado (TR).
const crearSolicitud = async (userId) => {
  const a = await analisis();
  if (!a.configurada) throw new TesoreriaError('No hay una cuenta configurada como caja menor.');
  if (!a.ciclo.length) throw new TesoreriaError('No hay gastos nuevos por reembolsar.');
  return prisma.solicitudCajaMenor.create({
    data: {
      cuenta: a.cuenta.codigo,
      desde: new Date(`${a.ciclo[0].fecha}T00:00:00Z`),
      hasta: new Date(`${a.ciclo[a.ciclo.length - 1].fecha}T00:00:00Z`),
      total: a.gastadoCiclo,
      gastos: a.ciclo.map((m) => ({ docId: m.docId, documento: m.documento, fecha: m.fecha, tercero: m.tercero, detalle: m.detalle, valor: m.valor })),
      createdById: userId || null
    }
  });
};

const aclarar = async (clave, texto, userId) => {
  const nota = typeof texto === 'string' ? texto.trim().slice(0, 600) : '';
  if (!nota) throw new TesoreriaError('Escribe la aclaración.');
  const a = await analisis();
  if (!a.configurada || !a.hallazgos.some((h) => h.clave === clave)) throw new TesoreriaError('Ese hallazgo ya no existe.', 404);
  return prisma.aclaracionCajaMenor.upsert({ where: { clave }, create: { clave, texto: nota, createdById: userId || null }, update: { texto: nota, createdById: userId || null } });
};

// Revisa un documento contra la política antes de guardarlo. Solo opina cuando la plata sale de la caja menor.
// Los bloqueos impiden guardar; los avisos solo se muestran.
const evaluar = async (datos = {}, hoy = hoyColombia()) => {
  const res = { aplica: false, bloqueos: [], avisos: [], tipos: Object.entries(TIPOS_GASTO).map(([valor, nombre]) => ({ valor, nombre })) };
  const cuenta = await cuentaFondo();
  if (!cuenta || String(datos.cuentaCaja || '') !== cuenta.codigo) return res;
  const p = cuenta.cajaMenor;
  res.aplica = true;
  const total = Math.abs(Number(datos.total) || 0);
  const tipo = String(datos.tipo || '');
  const imputacion = String(datos.tipoImputacion || '');
  const gasto = String(datos.tipoCajaMenor || '');
  const fecha = String(datos.fecha || '').slice(0, 10);
  const enFondo = fecha >= p.fechaConstitucion;
  res.pideTipo = enFondo && tipo !== 'TR';

  if (gasto && !TIPOS_GASTO[gasto]) res.bloqueos.push('El tipo de gasto de caja menor no es válido.');
  if (IMPUTACION_PROHIBIDA[imputacion]) res.bloqueos.push(`La política de caja menor prohíbe usarla para ${IMPUTACION_PROHIBIDA[imputacion]}. Registra este documento contra otra cuenta.`);
  if (DOCUMENTO_PROHIBIDO[tipo]) res.bloqueos.push(`Este documento no puede ir contra la caja menor: ${DOCUMENTO_PROHIBIDO[tipo]}.`);
  const exento = gasto === 'viatico' || gasto === 'anticipo' || tipo === 'ADV';
  if (p.topeGastoIndividual && total > p.topeGastoIndividual && !exento) {
    res.bloqueos.push(`El tope por gasto de caja menor es ${dineroTexto(p.topeGastoIndividual)} y este es de ${dineroTexto(total)}. Solo los viáticos y los anticipos pueden superarlo: si lo es, márcalo en el tipo de gasto; si no, págalo por otra cuenta. Partir el gasto para saltarse el tope también está prohibido.`);
  }
  if (res.pideTipo && !gasto) res.bloqueos.push('Falta el tipo de gasto de caja menor: viático, anticipo, gasto menor, contingencia u otro.');

  if (fecha && !enFondo) res.avisos.push(`Esta fecha (${fechaTexto(fecha)}) es anterior a la constitución del fondo (${fechaTexto(p.fechaConstitucion)}), así que el movimiento no entra al fondo. Si el gasto es de ahora, corrige la fecha.`);
  const terceroId = datos.terceroId ? String(datos.terceroId) : null;
  if (terceroId) {
    const deuda = await prisma.lineaAsiento.aggregate({ where: { cuenta: '2335', terceroId, documento: { anulado: false } }, _sum: { debito: true, credito: true } });
    if ((deuda._sum.credito || 0) - (deuda._sum.debito || 0) > 0.01) res.avisos.push('A este tercero se le deben cuentas por pagar: puede ser un pago que la política manda al ciclo normal de proveedores y no a la caja menor. Si es una compra menor del momento, sigue.');
  }
  const a = await analisis(hoy);
  if (tipo === 'ADV' && terceroId) {
    const pendientes = a.anticipos.filter((x) => x.terceroId === terceroId && x.docId !== datos.id);
    if (pendientes.length) res.avisos.push(`Este tercero tiene ${pendientes.length} anticipo(s) sin legalizar por ${dineroTexto(pendientes.reduce((t, x) => t + x.valor, 0))}. La política pide no entregar uno nuevo sin autorización expresa de la gerencia.`);
  }
  if (tipo === 'CG') res.avisos.push('Un comprobante general contra el fondo no queda clasificado como movimiento de caja menor. Revisa que sea lo que quieres.');
  if (tipo === 'NC') res.avisos.push('Una devolución a un cliente no es un uso autorizado de la caja menor.');
  if (a.reloj && a.reloj.dias >= 0) res.avisos.push(`El reembolso del fondo venció el ${fechaTexto(a.reloj.vence)} (por ${a.reloj.motivo}): toca preparar la solicitud de reembolso.`);
  return res;
};

module.exports = { analisis, crearSolicitud, aclarar, evaluar, TIPOS_GASTO };
