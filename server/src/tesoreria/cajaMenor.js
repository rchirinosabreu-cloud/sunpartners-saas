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
    select: { debito: true, credito: true, documento: { select: { id: true, tipo: true, numero: true, numeroExterno: true, fecha: true, detalle: true, total: true, tipoCajaMenor: true, tercero: { select: { id: true, razon_social: true } }, quotation: { select: { consecutivo: true, nombre_evento: true } } } } }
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
    .map((m) => ({ docId: m.documento.id, documento: m.documento.numeroExterno ? `${m.documento.tipo} ${m.documento.numeroExterno}` : etiqueta(m.documento), tipo: m.documento.tipo, fecha: iso(m.documento.fecha), detalle: m.documento.detalle, tercero: m.documento.tercero?.razon_social || null, terceroId: m.documento.tercero?.id || null, tipoCajaMenor: m.documento.tipoCajaMenor || null, evento: m.documento.quotation ? `${String(m.documento.quotation.consecutivo ?? '').padStart(6, '0')} · ${m.documento.quotation.nombre_evento || ''}` : '', neto: redondear(m.neto), legalizado: legalizados.has(m.documento.id) }));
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

// Como formatCurrency de Qoda: centavos solo cuando los hay.
const plata = (valor) => { const n = redondear(valor); return `${n < 0 ? '-' : ''}$ ${new Intl.NumberFormat('es-CO', Number.isInteger(n) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(n))}`; };
const numeroSolicitud = (n) => `CM-${String(n).padStart(3, '0')}`;
const sobreTope = (egresos, p) => {
  const t = egresos.filter((f) => -f.neto > p.topeGastoIndividual && f.tipoCajaMenor !== 'viatico' && f.tipoCajaMenor !== 'anticipo');
  return t.length ? ` Incluye ${t.map((f) => `el ${f.documento} por ${plata(-f.neto)}`).join(' y ')}, sobre el tope.` : '';
};
// Resumen de unos egresos: por tipo de la política y, los que no lo traen, por beneficiario.
const desglose = (egresos) => {
  const tipos = new Map(); const beneficiarios = new Map();
  for (const f of egresos) {
    const v = redondear(-f.neto);
    if (f.tipoCajaMenor) tipos.set(TIPOS_GASTO[f.tipoCajaMenor] || f.tipoCajaMenor, redondear((tipos.get(TIPOS_GASTO[f.tipoCajaMenor] || f.tipoCajaMenor) || 0) + v));
    else { const k = f.terceroId ? f.tercero || '—' : 'Sin beneficiario'; beneficiarios.set(k, redondear((beneficiarios.get(k) || 0) + v)); }
  }
  const lista = (m) => [...m].map(([nombre, valor]) => ({ nombre, valor })).sort((x, y) => y.valor - x.valor);
  return { porTipo: lista(tipos), porBeneficiario: lista(beneficiarios) };
};
const egreso = (f) => ({ docId: f.docId, terceroId: f.terceroId, fecha: f.fecha, tercero: f.terceroId ? f.tercero || '—' : '—', concepto: String(f.detalle || '').replace(/\s+/g, ' ').trim().slice(0, 90), evento: f.evento || '', tipoGasto: f.tipoCajaMenor ? TIPOS_GASTO[f.tipoCajaMenor] || f.tipoCajaMenor : '', documento: f.documento, valor: redondear(-f.neto) });
const conDesglose = (egresos) => ({ egresos: egresos.map(egreso), ...desglose(egresos) });

// El fondo de punta a punta, con las mismas reglas y textos de Qoda (cajaMenorAnalisis).
const analisis = async (hoy = hoyColombia()) => {
  const cuenta = await cuentaFondo();
  if (!cuenta) return { configurada: false };
  const p = cuenta.cajaMenor;
  const [mov, guardadas, aclaraciones] = await Promise.all([
    movimientosDelFondo(cuenta),
    prisma.solicitudCajaMenor.findMany({ where: { cuenta: cuenta.codigo }, orderBy: { numero: 'asc' } }),
    prisma.aclaracionCajaMenor.findMany({ orderBy: [{ fecha: 'asc' }, { createdAt: 'asc' }] })
  ]);
  const aclarado = new Map();
  for (const a of aclaraciones) aclarado.set(a.clave, [...(aclarado.get(a.clave) || []), { fecha: a.fecha ? iso(a.fecha) : iso(new Date(a.createdAt.getTime() - 5 * 3600000)), nota: a.texto, responsable: a.responsable || '' }]);
  const hallazgos = [];
  const hall = (h) => { const lista = aclarado.get(h.clave) || []; hallazgos.push({ ...h, aclaraciones: lista, aclarado: lista.length > 0 }); };
  const filaPorId = new Map(mov.fondo.map((f) => [f.docId, f]));
  const solicitudes = guardadas.map((s) => ({
    id: s.id, numero: numeroSolicitud(s.numero), fecha: iso(s.fecha || new Date(s.createdAt.getTime() - 5 * 3600000)), desde: iso(s.desde), hasta: iso(s.hasta),
    egresos: (Array.isArray(s.gastos) ? s.gastos : []).map((g) => g.docId), valor: s.total, saldoLibros: s.saldoLibros, saldoDeclarado: s.saldoDeclarado,
    responsable: s.responsable || '', observacion: s.observacion || '', estado: s.estado || 'preparada', trasladoId: s.trasladoId || ''
  })).sort((x, y) => (x.fecha < y.fecha ? -1 : x.fecha > y.fecha ? 1 : x.numero.localeCompare(y.numero, 'es', { numeric: true })));
  const vivas = solicitudes.filter((x) => x.estado !== 'anulada');
  const solDeEgreso = new Map(); const solDeTR = new Map();
  for (const x of vivas) { for (const id of x.egresos) solDeEgreso.set(id, x); if (x.trasladoId) solDeTR.set(x.trasladoId, x); }
  const primeraSolicitud = vivas[0]?.fecha || null;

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
          if (Math.abs(dif) > 0.01) hall({ clave: `const-monto:${f.docId}`, tipo: 'Constitución', monto: dif, fecha: f.fecha, documento: f.documento, texto: `La constitución trasladó ${plata(f.neto)} y el fondo autorizado es ${plata(p.fondoAutorizado)}.`, pregunta: '¿El monto del traslado es el correcto?' });
        } else {
          hall({ clave: `const-extra:${f.docId}`, tipo: 'Constitución', monto: redondear(f.neto), fecha: f.fecha, documento: f.documento, texto: `El fondo recibió otro traslado de ${plata(f.neto)} con la fecha de la constitución (${fechaTexto(f.fecha)}). Un fondo se constituye una sola vez.`, pregunta: '¿La constitución se registró dos veces, o es un reembolso que quedó con la fecha de la apertura?' });
        }
        ultimoIngreso = f.fecha; desdeLegado = f.fecha;
        continue;
      }
      // Un traslado repone la solicitud a la que alguien lo enlazó; nada se empareja solo.
      const sol = solDeTR.get(f.docId);
      if (sol) {
        const egresos = sol.egresos.map((id) => filaPorId.get(id)).filter(Boolean);
        const cubierto = redondear(egresos.reduce((t, x) => t - x.neto, 0));
        const v = vencimiento(sol.desde || ultimoIngreso, egresos, p);
        reembolsos.push({ fila: f, fecha: f.fecha, monto: redondear(f.neto), origen: 'solicitud', solicitud: sol.numero, egresos, cubierto, diferencia: redondear(f.neto - cubierto), desde: sol.desde, venc: v, tramitado: sol.fecha, diasTarde: v ? diasEntre(v.vence, sol.fecha) : null });
      } else if (!primeraSolicitud || f.fecha < primeraSolicitud) {
        // Reembolso anterior a las solicitudes: no se sabe qué egresos cubrió, porque se registraron
        // después contra la lista en papel. Los del periodo quedan solo de referencia.
        const egresos = bolsa; bolsa = [];
        const desde = desdeLegado || ultimoIngreso;
        const vence = desde ? sumarDias(desde, p.reposicionDias) : null;
        reembolsos.push({ fila: f, fecha: f.fecha, monto: redondear(f.neto), origen: 'fecha', solicitud: null, egresos, referencia: redondear(egresos.reduce((t, x) => t - x.neto, 0)), cubierto: null, diferencia: null, desde, venc: vence ? { vence, motivo: `${p.reposicionDias} días` } : null, tramitado: f.fecha, diasTarde: vence ? diasEntre(vence, f.fecha) : null });
      } else {
        sinEnlazar.push(f);
        ultimoIngreso = f.fecha;
        continue;
      }
      ultimoIngreso = f.fecha; desdeLegado = f.fecha;
      continue;
    }
    if (f.neto > 0) {
      hall({ clave: `ingreso:${f.docId}`, tipo: 'Ingreso no autorizado', monto: redondear(f.neto), fecha: f.fecha, documento: f.documento, texto: `Entraron ${plata(f.neto)} al fondo con un ${f.documento}. Al fondo sólo entra plata por traslado de constitución o de reembolso.`, pregunta: '¿De dónde salió esa plata y por qué entró a la caja menor?' });
      continue;
    }
    // ── Salidas del fondo ──
    if (f.tipo === 'ADV' && !f.legalizado) { anticipos.push(f); continue; }
    if (f.tipo === 'TR') {
      hall({ clave: `salida:${f.docId}`, tipo: 'Salida sin soporte', monto: redondear(f.neto), fecha: f.fecha, documento: f.documento, texto: `Salieron ${plata(-f.neto)} del fondo con un ${f.documento} que no es un gasto soportado.`, pregunta: '¿A dónde fue esa plata?' });
      continue;
    }
    if (-f.neto > p.topeGastoIndividual + 0.01 && f.tipoCajaMenor !== 'viatico' && f.tipoCajaMenor !== 'anticipo') {
      hall({ clave: `tope:${f.docId}`, tipo: 'Gasto sobre el tope', monto: null, fecha: f.fecha, documento: f.documento, texto: `El ${f.documento} del ${fechaTexto(f.fecha)} por ${plata(-f.neto)} supera el tope de ${plata(p.topeGastoIndividual)} por gasto (numeral 6) y no es viático ni anticipo.`, pregunta: '¿Este pago salió de verdad de la caja menor? Si fue de otra cuenta, hay que corregir el documento.' });
    }
    if (solDeEgreso.has(f.docId)) continue;
    bolsa.push(f);
  }
  billetera = redondear(billetera);

  reembolsos.forEach((r, i) => {
    r.n = i + 1;
    if (r.origen === 'solicitud' && Math.abs(r.diferencia) > 0.01) {
      hall({ clave: `reemb-desc:${r.fila.docId}`, tipo: 'Reembolso descuadrado', monto: r.diferencia, fecha: r.fecha, documento: r.fila.documento, texto: `El reembolso ${r.n} (solicitud ${r.solicitud}) del ${fechaTexto(r.fecha)} trasladó ${plata(r.monto)} y los ${r.egresos.length} egresos que cubre suman ${plata(r.cubierto)}${r.diferencia > 0 ? `: entró ${plata(r.diferencia)} de más.` : `: faltaron ${plata(-r.diferencia)}.`}${sobreTope(r.egresos, p)}`, pregunta: r.diferencia > 0 ? '¿Qué cubrió el excedente?' : '¿Qué egresos de este periodo no salieron de verdad del fondo, o qué faltó reponer?' });
    }
    if (r.diasTarde !== null && r.diasTarde > 0) {
      hall({ clave: `tarde:${r.fila.docId}`, tipo: 'Reembolso tardío', monto: null, fecha: r.fecha, documento: r.fila.documento, texto: `El reembolso ${r.n} se tramitó el ${fechaTexto(r.tramitado)} y la política lo exigía el ${fechaTexto(r.venc.vence)} (por ${r.venc.motivo}): ${r.diasTarde} ${r.diasTarde === 1 ? 'día' : 'días'} tarde.`, pregunta: '¿Qué demoró la solicitud?' });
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
      hall({ clave: `legado:${legado[0].fila.docId}`, tipo: 'Reembolsos sin solicitud', monto: dif, fecha: ultimo.fecha, documento: ultimo.fila.documento, texto: `Del ${fechaTexto(constitucion ? constitucion.fecha : legado[0].desde)} al ${fechaTexto(ultimo.fecha)} hubo ${legado.length} reembolso(s) sin solicitud por ${plata(repuesto)}, y los ${egresos.length} egresos fechados en ese periodo suman ${plata(gastado)}${dif < 0 ? `: faltó reponer ${plata(-dif)}.` : `: se repuso ${plata(dif)} de más.`} No se sabe qué egresos cubrió cada traslado: se registraron después, contra la lista en papel.${sobreTope(egresos, p)}`, pregunta: '¿Cuál es el saldo que muestra Nequi hoy? Con él se sabe si la diferencia es plata que falta o egresos que no salieron del fondo.' });
    }
  }
  for (const f of mov.reimputados) {
    hall({ clave: `reimp:${f.docId}`, tipo: 'Gasto movido a otra cuenta', monto: null, fecha: f.fecha, documento: f.documento, texto: `El ${f.documento} del ${fechaTexto(f.fecha)} se registró contra la caja menor y después se editó a otra cuenta.`, pregunta: '¿Fue una corrección? Si salió de verdad del fondo, la billetera está sobrestimada.' });
  }

  const enSolicitud = vivas.filter((x) => !x.trasladoId);
  const enSolicitudValor = redondear(enSolicitud.reduce((t, x) => t + x.egresos.reduce((u, id) => u + (filaPorId.has(id) ? -filaPorId.get(id).neto : 0), 0), 0));
  const pendienteValor = redondear(bolsa.reduce((t, x) => t - x.neto, 0));
  const anticiposValor = redondear(anticipos.reduce((t, x) => t - x.neto, 0));
  const sinEnlazarValor = redondear(sinEnlazar.reduce((t, x) => t + x.neto, 0));
  const totalControlado = redondear(billetera + pendienteValor + enSolicitudValor + anticiposValor);
  const diferencia = redondear(totalControlado - p.fondoAutorizado);

  // Los que mueven plata primero, de mayor a menor; después el resto por fecha. De ahí sale su número.
  hallazgos.sort((x, y) => {
    const xm = x.monto !== null; const ym = y.monto !== null;
    if (xm !== ym) return xm ? -1 : 1;
    if (xm) return Math.abs(y.monto) - Math.abs(x.monto);
    return x.fecha < y.fecha ? -1 : x.fecha > y.fecha ? 1 : 0;
  });
  hallazgos.forEach((h, i) => { h.n = i + 1; });
  // La diferencia del fondo, explicada por los hallazgos que mueven plata.
  const componentes = hallazgos.filter((h) => h.monto !== null).map((h) => ({ nombre: h.tipo, monto: h.monto, clave: h.clave, n: h.n, aclarado: h.aclarado }));
  if (Math.abs(sinEnlazarValor) > 0.01) componentes.push({ nombre: 'Traslados sin enlazar a su solicitud', monto: sinEnlazarValor, clave: null });
  const explicado = redondear(componentes.reduce((t, c) => t + c.monto, 0));
  if (Math.abs(diferencia - explicado) > 0.01) componentes.push({ nombre: 'Diferencia sin explicar', monto: redondear(diferencia - explicado), clave: null });

  // Reloj del ciclo: corre desde el último ingreso al fondo o la última solicitud, lo más reciente.
  const inicioCiclo = [ultimoIngreso, vivas[vivas.length - 1]?.fecha || null].filter(Boolean).sort().pop() || null;
  const avisos = [];
  let reloj = null;
  if (bolsa.length && inicioCiclo) {
    const v = vencimiento(inicioCiclo, bolsa, p);
    const pct = p.fondoAutorizado ? (pendienteValor + anticiposValor) / p.fondoAutorizado : 0;
    reloj = { desde: inicioCiclo, vence: v.vence, motivo: v.motivo, pct, dias: diasEntre(v.vence, hoy), diasCorridos: diasEntre(inicioCiclo, hoy), margen: Math.ceil(p.reposicionDias * (1 - 0.8)) };
    if (pct >= p.reposicionPctEjecutado) avisos.push(`Ya se ejecutó el ${Math.round(pct * 100)} % del fondo: toca pedir el reembolso.`);
    if (reloj.dias > 0) avisos.push(`El plazo para pedir el reembolso venció el ${fechaTexto(v.vence)} (por ${v.motivo}): van ${reloj.dias} días.`);
  }
  const usados = new Set(vivas.filter((x) => x.trasladoId).map((x) => x.trasladoId));
  const traslados = mov.fondo.filter((f) => f.tipo === 'TR' && f.neto > 0 && f.fecha !== p.fechaConstitucion && !usados.has(f.docId));
  const maximo = guardadas.reduce((m, x) => Math.max(m, x.numero), 0);

  return {
    configurada: true, hoy,
    cuenta: { codigo: cuenta.codigo, nombre: cuenta.nombre },
    politica: p,
    fondoAutorizado: p.fondoAutorizado, billetera, pendienteReembolso: redondear(pendienteValor + enSolicitudValor), pendienteValor, gastadoCiclo: pendienteValor, enSolicitudValor, solicitado: enSolicitudValor,
    anticipos: conDesglose(anticipos).egresos, anticiposValor, totalControlado, diferencia, componentes,
    inicioCiclo, reloj, avisos,
    pendientes: conDesglose(bolsa), ciclo: bolsa.map((m) => ({ ...m, valor: -m.neto })),
    enSolicitud: enSolicitud.map((x) => ({ id: x.id, numero: x.numero, fecha: x.fecha, valor: x.valor })),
    siguienteNumero: numeroSolicitud(maximo + 1),
    reembolsos: reembolsos.map((r) => ({ n: r.n, documento: r.fila.documento, fecha: r.fecha, monto: r.monto, origen: r.origen, solicitud: r.solicitud, cubierto: r.cubierto, referencia: r.referencia ?? null, diferencia: r.diferencia, desde: r.desde || null, vence: r.venc?.vence || null, motivo: r.venc?.motivo || null, diasTarde: r.diasTarde, ...conDesglose(r.egresos) })).reverse(),
    sinEnlazar: sinEnlazar.map((f) => ({ docId: f.docId, fecha: f.fecha, valor: f.neto })),
    solicitudes: solicitudes.slice().reverse().map((x) => {
      const filas = x.egresos.map((id) => filaPorId.get(id)).filter(Boolean);
      const tr = x.trasladoId ? reembolsos.find((r) => r.fila.docId === x.trasladoId) : null;
      return { ...x, ...conDesglose(filas), nEgresos: x.egresos.length, faltantes: x.egresos.length - filas.length, traslado: tr ? { fecha: tr.fecha, monto: tr.monto } : null,
        candidatos: x.estado === 'preparada' ? traslados.filter((f) => f.fecha >= x.fecha).map((f) => ({ docId: f.docId, fecha: f.fecha, documento: f.documento, concepto: String(f.detalle || '').replace(/\s+/g, ' ').trim().slice(0, 50), monto: f.neto })) : [] };
    }),
    hallazgos,
    sinAclarar: hallazgos.filter((h) => !h.aclarado).length
  };
};

// Amarra los egresos pendientes a una solicitud numerada, con el arqueo de quien responde por el fondo.
const crearSolicitud = async (input = {}, userId) => {
  const a = await analisis();
  if (!a.configurada) throw new TesoreriaError('No hay una cuenta configurada como caja menor.');
  const declarado = input.saldoDeclarado === '' || input.saldoDeclarado === null || input.saldoDeclarado === undefined || !Number.isFinite(Number(input.saldoDeclarado)) ? null : redondear(Number(input.saldoDeclarado));
  const responsable = String(input.responsable || '').trim().slice(0, 120);
  const observacion = String(input.observacion || '').trim().slice(0, 1000);
  if (declarado === null) throw new TesoreriaError('Digita el saldo que muestra Nequi hoy');
  if (!responsable) throw new TesoreriaError('Indica quién responde por el fondo');
  const dif = redondear(declarado - a.billetera);
  if (dif !== 0 && !observacion) throw new TesoreriaError(`Hay una diferencia de ${plata(dif)} entre Nequi y libros. El numeral 9 exige explicarla en Observaciones.`);
  if (!a.ciclo.length) throw new TesoreriaError('No hay egresos pendientes para solicitar');
  const maximo = (await prisma.solicitudCajaMenor.aggregate({ _max: { numero: true } }))._max.numero || 0;
  const creada = await prisma.solicitudCajaMenor.create({
    data: {
      numero: maximo + 1, cuenta: a.cuenta.codigo, fecha: new Date(`${a.hoy}T00:00:00Z`),
      desde: new Date(`${a.reloj ? a.reloj.desde : a.ciclo.map((m) => m.fecha).sort()[0]}T00:00:00Z`),
      hasta: new Date(`${a.hoy}T00:00:00Z`),
      total: a.pendienteValor,
      gastos: a.ciclo.map((m) => ({ docId: m.docId, documento: m.documento, fecha: m.fecha, tercero: m.tercero, detalle: m.detalle, valor: m.valor })),
      saldoLibros: a.billetera, saldoDeclarado: declarado, responsable, observacion, estado: 'preparada',
      createdById: userId || null
    }
  });
  return { ...creada, numeroTexto: numeroSolicitud(creada.numero) };
};

const anularSolicitud = async (id) => {
  const s = await prisma.solicitudCajaMenor.findUnique({ where: { id: String(id) } });
  if (!s) throw new TesoreriaError('Esa solicitud no existe.', 404);
  if (s.estado !== 'preparada') throw new TesoreriaError('Solo se anula una solicitud preparada, sin traslado enlazado.');
  return prisma.solicitudCajaMenor.update({ where: { id: s.id }, data: { estado: 'anulada' } });
};

// Enlaza el traslado que repuso la solicitud. Si el monto no coincide se guarda igual y queda como hallazgo.
const enlazarTraslado = async (id, trasladoId) => {
  const a = await analisis();
  const s = a.configurada ? a.solicitudes.find((x) => x.id === String(id)) : null;
  if (!s) throw new TesoreriaError('Esa solicitud no existe.', 404);
  if (!s.candidatos.some((c) => c.docId === String(trasladoId))) throw new TesoreriaError('Ese traslado no sirve para esta solicitud: debe ser un traslado al fondo, posterior a ella y sin enlazar.');
  return prisma.solicitudCajaMenor.update({ where: { id: s.id }, data: { trasladoId: String(trasladoId), estado: 'trasladada' } });
};

const aclarar = async (clave, input = {}, userId) => {
  const nota = typeof input.nota === 'string' ? input.nota.trim().slice(0, 2000) : '';
  const responsable = typeof input.responsable === 'string' ? input.responsable.trim().slice(0, 120) : '';
  if (!nota) throw new TesoreriaError('Falta escribir la aclaración.');
  if (!responsable) throw new TesoreriaError('Falta indicar quién aclara.');
  const a = await analisis();
  if (!a.configurada || !a.hallazgos.some((h) => h.clave === clave)) throw new TesoreriaError('Ese hallazgo ya no existe.', 404);
  return prisma.aclaracionCajaMenor.create({ data: { clave, texto: nota, responsable, fecha: new Date(`${a.hoy}T00:00:00Z`), createdById: userId || null } });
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

module.exports = { analisis, crearSolicitud, anularSolicitud, enlazarTraslado, aclarar, evaluar, TIPOS_GASTO };
