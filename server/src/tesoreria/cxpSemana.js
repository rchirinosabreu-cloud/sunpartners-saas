// CxP logísticos de la semana, con las reglas de Qoda: van todos los costos con cargo a un evento de la
// semana, sin importar cuándo se registró la factura, más los gastos con fecha de la semana. Los valores se
// netean por documento (uno editado deja original, reversión y nuevo) y los pagos se atribuyen por tercero.
const { Prisma } = require('@prisma/client');
const prisma = require('../db');
const { fechaEventoDe } = require('./eventoFecha');

const DIA = 86400000;
const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;
const iso = (fecha) => fecha.toISOString().slice(0, 10);
const local = (fecha) => (fecha ? iso(new Date(fecha.getTime() - 5 * 3600000)) : '');
const diaMes = (f) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '—');
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const ESTADOS_VIVOS = ['APROBADA', 'EJECUCION', 'CONFIRMED', 'ACCEPTED_PENDING_OC'];
// Cuando el cargo no cuelga de un evento, la columna SS dice contra qué se causó.
const CLASES = {
  mantenimiento: ['GM', 'Gasto de mantenimiento'], estructura: ['GA', 'Gasto de administración'], comision: ['GC', 'Gasto de comisión'],
  inversion: ['INV', 'Inversión'], dividendo: ['RET', 'Retiro del dueño'], reembolsable: ['REE', 'Gasto reembolsable'],
  proyecto: ['CSE', 'Costo sin evento'], '': ['S/C', 'Gasto sin clasificar']
};

// Semana de operación (lunes a domingo) de una fecha o de un código ISO. Sin dato, la semana completa anterior a hoy.
const semanaDe = (x, hoy) => {
  let d;
  if (x && /^\d{4}-W\d{2}$/.test(x)) {
    d = new Date(Date.UTC(Number(x.slice(0, 4)), 0, 4));
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + (Number(x.slice(6)) - 1) * 7);
  } else {
    d = new Date(`${x || hoy}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    if (!x) d.setUTCDate(d.getUTCDate() - 7);
  }
  // El jueves de la semana dice a qué año pertenece.
  const jueves = new Date(d.getTime() + 3 * DIA);
  const enero4 = new Date(Date.UTC(jueves.getUTCFullYear(), 0, 4));
  const primera = new Date(enero4.getTime() - ((enero4.getUTCDay() + 6) % 7) * DIA);
  const numero = Math.round((jueves - primera) / (7 * DIA)) + 1;
  return { desde: iso(d), hasta: iso(new Date(d.getTime() + 6 * DIA)), iso: `${jueves.getUTCFullYear()}-W${String(numero).padStart(2, '0')}` };
};

const semanaEnPalabras = (sem) => {
  const [a, b] = [sem.desde, sem.hasta];
  const [dA, dB] = [Number(a.slice(8, 10)), Number(b.slice(8, 10))];
  const [mA, mB] = [MESES[Number(a.slice(5, 7)) - 1], MESES[Number(b.slice(5, 7)) - 1]];
  const [yA, yB] = [a.slice(0, 4), b.slice(0, 4)];
  const tramo = yA !== yB ? `${dA} de ${mA} de ${yA} al ${dB} de ${mB} de ${yB}` : mA !== mB ? `${dA} de ${mA} al ${dB} de ${mB} de ${yB}` : `${dA} al ${dB} de ${mB} de ${yB}`;
  return `Semana ${Number(sem.iso.slice(6))} del ${tramo}`;
};

// Cargos y pagos sobre 2335, neteados por (tercero, documento, SS de la línea).
const netear = (lineas, documentos, esCajaMenor) => {
  const neto = new Map(); const vinculos = new Map();
  for (const l of lineas) {
    const ss = l.atribucionFactura ? `FC-${l.atribucionFactura}` : l.quotationId || '';
    const k = `${l.terceroId}|${l.documentoId}|${ss}`;
    const g = neto.get(k) || { tid: String(l.terceroId), did: l.documentoId, ss, v: 0 };
    g.v += l.credito - l.debito; neto.set(k, g);
    // El vínculo pago→factura se recoge aparte del neteo: la reversa de un documento editado no lo conserva.
    if (l.pagaDocumentoId && l.debito > 0) vinculos.set(k, [...(vinculos.get(k) || []), { paga: l.pagaDocumentoId, monto: l.debito }]);
  }
  const cargos = []; const pagos = [];
  for (const [k, g] of neto) {
    const v = redondear(g.v);
    if (Math.abs(v) <= 0.01) continue;
    const doc = documentos.get(g.did);
    if (!doc) continue;
    const fecha = iso(doc.fecha);
    if (v > 0) cargos.push({ tid: g.tid, did: g.did, monto: v, fecha, doc, oid: doc.quotationId || '' });
    else pagos.push({ tid: g.tid, did: g.did, monto: -v, fecha, ss: g.ss, vinc: vinculos.get(k) || null, cm: esCajaMenor(doc) });
  }
  cargos.sort((a, b) => a.fecha.localeCompare(b.fecha));
  pagos.sort((a, b) => a.fecha.localeCompare(b.fecha));
  return { cargos, pagos };
};

// Reparte los pagos sobre los cargos, por tercero: vínculo explícito, monto exacto en la misma SS,
// la factura o la SS que el pago nombra y, lo que sobre, por antigüedad sin alcanzar cargos posteriores al pago.
const aplicar = (cargos, pagos, vivas) => {
  const pagado = new Map(); const pagadoCM = new Map(); const porTercero = new Map();
  const grupo = (tid) => { if (!porTercero.has(tid)) porTercero.set(tid, { c: [], p: [] }); return porTercero.get(tid); };
  cargos.forEach((c) => grupo(c.tid).c.push(c));
  pagos.forEach((p) => grupo(p.tid).p.push(p));
  const sumar = (mapa, k, v) => mapa.set(k, (mapa.get(k) || 0) + v);
  for (const { c: cs, p: ps } of porTercero.values()) {
    const resto = new Map(cs.map((c) => [c.did, c.monto]));
    const porDoc = new Map(cs.map((c) => [c.did, c]));
    const porOid = new Map();
    cs.forEach((c) => porOid.set(c.oid, [...(porOid.get(c.oid) || []), c]));
    const consumir = (lista, monto, cm) => {
      let m = monto;
      for (let i = 0; i < lista.length && m > 0.01; i += 1) {
        const libre = resto.get(lista[i].did) || 0;
        if (libre <= 0.01) continue;
        const usa = Math.min(libre, m);
        resto.set(lista[i].did, libre - usa); sumar(pagado, lista[i].did, usa);
        if (cm) sumar(pagadoCM, lista[i].did, usa);
        m -= usa;
      }
      return m;
    };
    const usado = new Set();
    ps.forEach((p, idx) => {
      if (!p.vinc?.length) return;
      let aplicado = 0;
      for (const v of p.vinc) {
        const libre = resto.get(v.paga);
        if (libre === undefined || libre <= 0.01) continue;
        const usa = Math.min(libre, v.monto, p.monto - aplicado);
        if (usa <= 0.01) continue;
        resto.set(v.paga, libre - usa); sumar(pagado, v.paga, usa);
        if (p.cm) sumar(pagadoCM, v.paga, usa);
        aplicado += usa;
      }
      aplicado = redondear(aplicado);
      if (aplicado <= 0.01) return;
      if (aplicado >= p.monto - 0.01) usado.add(idx); else p.monto = redondear(p.monto - aplicado);
    });
    ps.forEach((p, idx) => {
      if (usado.has(idx) || p.ss.startsWith('FC-')) return;
      const candidatos = cs.filter((c) => (resto.get(c.did) || 0) > 0.01 && Math.abs(resto.get(c.did) - p.monto) <= 0.01 && c.fecha <= p.fecha && (vivas.has(c.oid) ? c.oid : '') === p.ss)
        .sort((a, b) => a.fecha.localeCompare(b.fecha));
      if (!candidatos.length) return;
      consumir([candidatos[0]], p.monto, p.cm); usado.add(idx);
    });
    const sobrantes = [];
    ps.forEach((p, idx) => {
      if (usado.has(idx)) return;
      let queda = p.monto;
      if (p.ss.startsWith('FC-')) { const c = porDoc.get(p.ss.slice(3)); if (c) queda = consumir([c], p.monto, p.cm); }
      else if (p.ss && vivas.has(p.ss) && porOid.has(p.ss)) queda = consumir(porOid.get(p.ss), p.monto, p.cm);
      if (queda > 0.01) sobrantes.push({ fecha: p.fecha, monto: queda, cm: p.cm });
    });
    sobrantes.sort((a, b) => a.fecha.localeCompare(b.fecha));
    for (const s of sobrantes) consumir(cs.filter((c) => c.fecha <= s.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha)), s.monto, s.cm);
  }
  return { pagado, pagadoCM };
};

const cxpSemana = async ({ semana, desde: desdePedido } = {}) => {
  const ahora = new Date(Date.now() - 5 * 3600000);
  const sem = semanaDe(semana, iso(ahora));
  let desde = desdePedido && /^\d{4}-\d{2}-\d{2}$/.test(desdePedido) && desdePedido < sem.desde ? desdePedido : null;
  if (!desde) { const d = new Date(`${sem.desde.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); desde = iso(d); }

  const [lineas, fondo] = await Promise.all([
    prisma.lineaAsiento.findMany({ where: { cuenta: '2335', documento: { anulado: false } }, select: { documentoId: true, terceroId: true, quotationId: true, atribucionFactura: true, pagaDocumentoId: true, debito: true, credito: true } }),
    prisma.cuentaContable.findFirst({ where: { activa: true, cajaMenor: { not: Prisma.DbNull } }, orderBy: { codigo: 'asc' } })
  ]);
  const idsDoc = [...new Set(lineas.map((l) => l.documentoId))];
  const [docs, conLineas, lineasFondo] = await Promise.all([
    prisma.documentoContable.findMany({ where: { id: { in: idsDoc } }, select: { id: true, fecha: true, detalle: true, tipoImputacion: true, quotationId: true } }),
    prisma.lineaAsiento.findMany({ where: { quotationId: { not: null } }, distinct: ['quotationId'], select: { quotationId: true } }),
    fondo ? prisma.lineaAsiento.groupBy({ by: ['documentoId'], where: { cuenta: fondo.codigo, documento: { anulado: false } }, _sum: { debito: true, credito: true } }) : []
  ]);
  const ordenes = await prisma.quotation.findMany({
    where: { tesoreriaAnulada: false, OR: [{ id: { in: conLineas.map((l) => l.quotationId) } }, { estado: { in: ESTADOS_VIVOS } }] },
    select: { id: true, consecutivo: true, tesoreriaFecha: true, evento_inicio: true, tesoreriaSolicitud: true, tesoreriaCerrada: true, client: { select: { razon_social: true } } }
  });
  const vivas = new Map(ordenes.map((o) => [o.id, { ...o, fe: local(fechaEventoDe(o)), fs: local(o.tesoreriaSolicitud) }]));
  const documentos = new Map(docs.map((d) => [d.id, d]));
  // Documentos que movieron plata del fondo de caja menor desde su constitución: sus pagos van en ese informe.
  const netoFondo = new Map(lineasFondo.map((f) => [f.documentoId, (f._sum.debito || 0) - (f._sum.credito || 0)]));
  const constitucion = fondo?.cajaMenor?.fechaConstitucion || null;
  const esCajaMenor = (doc) => Math.abs(netoFondo.get(doc.id) || 0) > 0.01 && Boolean(constitucion) && iso(doc.fecha) >= constitucion;

  const { cargos, pagos } = netear(lineas, documentos, esCajaMenor);
  const pagosCM = pagos.filter((p) => p.cm).map((p) => ({ tid: p.tid, monto: p.monto, fecha: p.fecha, ss: p.ss }));
  const { pagado, pagadoCM } = aplicar(cargos, pagos, vivas);
  const pg = (c) => redondear(pagado.get(c.did) || 0);
  const sd = (c) => redondear(c.monto - pg(c));

  const fechaImposible = new Map();
  const ancla = (c) => {
    const o = vivas.get(c.oid);
    if (!o) return c.fecha;
    // Un evento fechado antes de su propia solicitud tiene la fecha mal: el costo se ubica por la de la factura.
    if (o.fe && o.fs && o.fe < o.fs && c.fecha && new Date(c.fecha) - new Date(o.fe) > 21 * DIA) { fechaImposible.set(o.id, o); return c.fecha; }
    return o.fe;
  };
  const esPagoCM = (c) => {
    if ((pagadoCM.get(c.did) || 0) > 0.01) return true;
    if (sd(c) > 0.01) return false;
    const tope = iso(new Date(new Date(`${c.fecha}T00:00:00Z`).getTime() + 15 * DIA));
    const suSS = vivas.has(c.oid) ? c.oid : '';
    return pagosCM.some((p) => p.tid === c.tid && Math.abs(p.monto - c.monto) <= 0.01 && p.fecha >= c.fecha && p.fecha <= tope && (p.ss === suSS || p.ss === `FC-${c.did}`));
  };
  const vivo = cargos.filter((c) => !esPagoCM(c));
  const enSemana = vivo.filter((c) => { const a = ancla(c); return a >= sem.desde && a <= sem.hasta; });
  const previos = vivo.filter((c) => { const a = ancla(c); return a >= desde && a < sem.desde && sd(c) > 0.01; });
  const fueraPorCajaMenor = cargos.filter((c) => { const a = ancla(c); return esPagoCM(c) && a >= desde && a <= sem.hasta; }).length;
  const suma = (lista, fn) => redondear(lista.reduce((s, c) => s + fn(c), 0));

  const idsTercero = [...new Set([...enSemana, ...previos].map((c) => c.tid))];
  const terceros = await prisma.client.findMany({ where: { id: { in: idsTercero } }, select: { id: true, razon_social: true } });
  const nombre = new Map(terceros.map((t) => [t.id, t.razon_social]));
  const formatoSS = (n) => String(n).padStart(6, '0');
  const tablas = (lista) => {
    const porTercero = new Map();
    lista.forEach((c) => porTercero.set(c.tid, [...(porTercero.get(c.tid) || []), c]));
    return [...porTercero.entries()].sort((a, b) => suma(b[1], (c) => c.monto) - suma(a[1], (c) => c.monto)).map(([tid, cs]) => {
      const filas = cs.slice().sort((a, b) => a.fecha.localeCompare(b.fecha)).map((c) => {
        const o = vivas.get(c.oid); const imp = c.doc.tipoImputacion || '';
        const a = ancla(c);
        return {
          documentoId: c.did, fecha: diaMes(c.fecha), concepto: String(c.doc.detalle || '').replace(/\s+/g, ' ').trim(),
          quotationId: o ? o.id : null, ss: o ? `SS ${formatoSS(o.consecutivo)}` : (CLASES[imp] || ['S/C'])[0], clase: o ? null : (CLASES[imp] || ['S/C', `Gasto ${imp || 'sin clasificar'}`])[1],
          marca: o && imp && imp !== 'proyecto' ? imp : null, tarde: Boolean(o && a >= sem.desde && a <= sem.hasta && c.fecha > sem.hasta),
          valor: c.monto, pagado: pg(c), saldo: sd(c)
        };
      });
      const valor = suma(cs, (c) => c.monto); const pago = suma(cs, pg);
      return { terceroId: tid, nombre: nombre.get(tid) || '(sin tercero)', cargos: filas, valor, pagado: pago, saldo: redondear(valor - pago) };
    });
  };

  const deLaSemana = [...vivas.values()].filter((o) => o.fe >= sem.desde && o.fe <= sem.hasta);
  const conCosto = new Set(cargos.map((c) => c.oid));
  const enlace = (o) => ({ quotationId: o.id, ss: formatoSS(o.consecutivo) });
  const semanas = new Map();
  for (const o of vivas.values()) { if (o.fe) { const s = semanaDe(o.fe); semanas.set(s.iso, s); } }
  const conFC = new Set((await prisma.documentoContable.findMany({ where: { tipo: 'FC', anulado: false, quotationId: { in: deLaSemana.map((o) => o.id) } }, select: { quotationId: true } })).map((d) => d.quotationId));
  const saldoSemana = suma(enSemana, sd); const pendienteAnterior = suma(previos, sd);
  const p2 = (n) => String(n).padStart(2, '0');
  return {
    semana: { ...sem, enPalabras: semanaEnPalabras(sem) }, desde,
    semanas: [...semanas.keys()].sort().reverse().map((k) => ({ value: k, label: `${k}  ·  ${diaMes(semanas.get(k).desde)} al ${diaMes(semanas.get(k).hasta)}` })),
    corte: `${p2(ahora.getUTCDate())}/${p2(ahora.getUTCMonth() + 1)}/${ahora.getUTCFullYear()}, ${p2(ahora.getUTCHours())}:${p2(ahora.getUTCMinutes())}`,
    eventosSemana: deLaSemana.length, beneficiarios: idsTercero.length, cargos: enSemana.length,
    causado: suma(enSemana, (c) => c.monto), pagado: suma(enSemana, pg), saldoSemana, pendienteAnterior, saldoPorPagar: redondear(saldoSemana + pendienteAnterior),
    abiertas: deLaSemana.filter((o) => !o.tesoreriaCerrada).map((o) => ({ ...enlace(o), estado: conFC.has(o.id) ? 'En producción' : 'Contratado' })),
    fechaMal: [...fechaImposible.values()].filter((o) => [...enSemana, ...previos].some((c) => c.oid === o.id)).map((o) => ({ ...enlace(o), fecha: o.fe })),
    sinCosto: deLaSemana.filter((o) => !conCosto.has(o.id)).map(enlace),
    seccion1: tablas(enSemana), seccion2: tablas(previos), fueraPorCajaMenor
  };
};

module.exports = { cxpSemana, semanaDe, semanaEnPalabras };
