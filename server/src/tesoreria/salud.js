// Salud contable: los catorce controles de Qoda sobre los asientos, con sus mismos textos.
const prisma = require('../db');
const { redondear } = require('./asientos');

const pesos = (valor) => {
  const n = redondear(Number(valor) || 0);
  const cifra = new Intl.NumberFormat('es-CO', Number.isInteger(n) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(n));
  return `${n < 0 ? '-' : ''}$ ${cifra}`;
};
const dia = (fecha) => (fecha ? fecha.toISOString().slice(0, 10) : '');
const fechaCorta = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

const LEXICO = { diferencia: ['diferencia', 'diferencias', 'f'], documento: ['documento', 'documentos', 'm'], movimiento: ['movimiento', 'movimientos', 'm'], cuenta: ['cuenta', 'cuentas', 'f'], evento: ['evento', 'eventos', 'm'] };
const ROLES = { coordinacion: 'Coordinación', auxiliar: 'Auxiliar de registro', eventos: 'Coordinador de eventos', plataforma: 'Administrador de plataforma' };
const VERBOS = { revisar: 'revisa', corregir: 'corrige', anular: 'anula' };
const contar = (sujeto, n) => { const [sg, pl, g] = LEXICO[sujeto]; return n === 1 ? `${g === 'f' ? 'una' : 'un'} ${sg}` : `${new Intl.NumberFormat('es-CO').format(n)} ${pl}`; };

const CONTROLES = [
  { id: 'cuadre', nombre: 'La partida doble cuadra', gravedad: 'alta', sujeto: 'diferencia', cond: 'entre débitos y créditos vigentes', motivo: 'Si débitos y créditos no son iguales, ningún saldo del sistema es confiable.', accion: ['revisar', 'los documentos descuadrados de esta lista'], responsable: 'plataforma' },
  { id: 'descuadrado', nombre: 'Documentos descuadrados', gravedad: 'alta', sujeto: 'documento', cond: 'descuadrados', motivo: 'Un documento descuadrado mueve un saldo sin contrapartida: la cifra que ves en pantalla está mal.', accion: ['corregir', 'cada documento reversando el neto y volviéndolo a registrar'], responsable: 'plataforma' },
  { id: 'huerfana', nombre: 'Líneas sin documento', gravedad: 'alta', sujeto: 'movimiento', cond: 'sin documento', motivo: 'Una línea sin documento pesa en los saldos y nadie la puede anular desde la plataforma.', accion: ['revisar', 'de dónde salió cada línea antes de borrarla'], responsable: 'plataforma' },
  { id: 'puc', nombre: 'Cuentas fuera del PUC', gravedad: 'alta', sujeto: 'movimiento', cond: 'en cuentas que no están en el catálogo', motivo: 'Una cuenta que no está en el catálogo no aparece en ningún informe: su saldo se pierde de vista.', accion: ['corregir', 'la cuenta de cada línea o agrega la cuenta al catálogo'], responsable: 'plataforma' },
  { id: 'idsDup', nombre: 'Identificadores de línea repetidos', gravedad: 'alta', sujeto: 'movimiento', cond: 'con el identificador repetido de otra línea', motivo: 'Con dos líneas de igual identificador, una edición o una anulación puede tocar la línea equivocada.', accion: ['corregir', 'cada identificador repetido asignándole uno nuevo, antes de editar esos documentos'], responsable: 'plataforma' },
  { id: 'dobleRev', nombre: 'Dobles reversiones', gravedad: 'media', sujeto: 'documento', cond: 'vigentes reversados dos veces', motivo: 'Reversar una reversa suele dejar un saldo que el documento ya no debería tener: hay que confirmar su neto.', accion: ['revisar', 'el neto de cada documento contra lo que debería registrar'], responsable: 'plataforma' },
  { id: 'negativo', nombre: 'Cuentas de tesorería en negativo', gravedad: 'alta', sujeto: 'cuenta', cond: 'de tesorería en negativo', motivo: 'Un banco no puede estar en negativo: falta registrar un ingreso o un egreso quedó en la cuenta equivocada.', accion: ['revisar', 'contra el extracto qué falta en cada cuenta'], responsable: 'coordinacion', ir: 'bancos' },
  { id: 'naturaleza', nombre: 'Saldos al revés de su naturaleza', gravedad: 'media', sujeto: 'cuenta', cond: 'de tercero con el saldo al revés de su naturaleza', motivo: 'Una cuenta por pagar en débito o un reembolsable en crédito suele ser un pago que se aplicó a la deuda equivocada.', accion: ['revisar', 'qué documento cancela a cuál en cada tercero'], responsable: 'coordinacion' },
  { id: 'fantasma', nombre: 'Documentos vigentes sin asientos', gravedad: 'media', sujeto: 'documento', cond: 'vigentes sin un solo asiento', motivo: 'Aparecen en las listas como si hubieran movido plata, y no movieron nada: suelen ser duplicados.', accion: ['anular', 'cada uno con una nota en el detalle, después de confirmar que es un duplicado'], responsable: 'auxiliar' },
  { id: 'ssDoble', nombre: 'SS con dos órdenes vivas', gravedad: 'media', sujeto: 'evento', cond: 'con dos órdenes vivas bajo el mismo número de SS', motivo: 'Dos órdenes con el mismo número reparten costos y pagos entre ellas y la SS no se lee completa.', accion: ['anular', 'la orden que sobra o cámbiale el número'], responsable: 'eventos' },
  { id: 'anulNoNeta', nombre: 'Anulados cuya reversa quedó incompleta', gravedad: 'media', sujeto: 'documento', cond: 'anulados cuya reversa quedó incompleta', motivo: 'No cambian ningún saldo vigente, pero ensucian la base y hay que repararlos antes de migrar.', accion: ['corregir', 'la reversa de cada documento para que su neto dé cero'], responsable: 'plataforma' },
  { id: 'debCred', nombre: 'Líneas con débito y crédito a la vez', gravedad: 'media', sujeto: 'movimiento', cond: 'con débito y crédito a la vez', motivo: 'Una línea debe ir a un solo lado: las dos cifras juntas suelen esconder un error de digitación.', accion: ['corregir', 'cada línea dejando sólo el lado que corresponde'], responsable: 'plataforma' },
  { id: 'fecha', nombre: 'Fechas fuera de rango', gravedad: 'media', sujeto: 'documento', cond: 'con fecha fuera de rango', motivo: 'Un año mal digitado mueve el saldo histórico de la cuenta sin que nada descuadre.', accion: ['corregir', 'la fecha con quien registró el documento'], responsable: 'auxiliar' },
  { id: 'tercero', nombre: 'Terceros inexistentes', gravedad: 'baja', sujeto: 'movimiento', cond: 'a nombre de un tercero que no existe', motivo: 'La línea apunta a un tercero que ya no está: su saldo no aparece en el estado de cuenta de nadie.', accion: ['corregir', 'el tercero de cada línea'], responsable: 'plataforma' }
];

// Un documento de una orden anulada en Qoda no pesa en los saldos, pero para estos controles no es un anulado.
const ORDEN_ANULADA = 'Orden anulada en Qoda';

const salud = async () => {
  const [todas, cuentas, documentos, terceros] = await Promise.all([
    prisma.lineaAsiento.findMany({
      orderBy: { orden: 'asc' },
      select: { cuenta: true, debito: true, credito: true, fecha: true, terceroId: true, descripcion: true, documentoId: true, quotation: { select: { consecutivo: true } } }
    }),
    prisma.cuentaContable.findMany({ select: { codigo: true, nombre: true, esPadre: true } }),
    prisma.documentoContable.findMany({ orderBy: { createdAt: 'asc' }, select: { id: true, tipo: true, numeroExterno: true, fecha: true, total: true, terceroId: true, anulado: true, motivoAnulacion: true, ordenRef: true, quotation: { select: { consecutivo: true } } } }),
    prisma.client.findMany({ select: { id: true, razon_social: true } })
  ]);
  const catalogo = new Map(cuentas.map((c) => [c.codigo, c]));
  const nombreTercero = new Map(terceros.map((t) => [t.id, t.razon_social]));
  const docPorId = new Map(documentos.map((d) => [d.id, d]));
  const tercero = (id) => nombreTercero.get(id) || 'Sin tercero';
  const anulado = (d) => d.anulado && d.motivoAnulacion !== ORDEN_ANULADA;
  const ssDeDoc = (d) => d?.quotation?.consecutivo || d?.ordenRef || '';
  const ssDeLinea = (l) => ssDeDoc(docPorId.get(l.documentoId)) || l.quotation?.consecutivo || '';
  const nombreDoc = (d) => `${d.tipo}${d.numeroExterno ? ` ${d.numeroExterno}` : ''} del ${fechaCorta(dia(d.fecha))} (${tercero(d.terceroId)})`;
  const vigentes = todas.filter((l) => !docPorId.get(l.documentoId)?.anulado);
  const porDoc = new Map();
  for (const l of todas) { if (!porDoc.has(l.documentoId)) porDoc.set(l.documentoId, []); porDoc.get(l.documentoId).push(l); }
  const suma = (lineas, campo) => lineas.reduce((t, l) => t + (l[campo] || 0), 0);
  const casos = Object.fromEntries(CONTROLES.map((c) => [c.id, []]));
  const caso = (id, c) => casos[id].push(c);

  const debitos = suma(vigentes, 'debito'); const creditos = suma(vigentes, 'credito');
  const diferencia = redondear(debitos - creditos);
  if (Math.abs(diferencia) >= 0.01) caso('cuadre', { det: `Diferencia global de ${pesos(diferencia)} entre débitos y créditos vigentes.` });

  for (const d of documentos) {
    const lineas = porDoc.get(d.id) || [];
    if (!anulado(d) && lineas.length) {
      const deb = suma(lineas, 'debito'); const cre = suma(lineas, 'credito');
      if (Math.abs(deb - cre) > 0.01) caso('descuadrado', { fecha: dia(d.fecha), ss: ssDeDoc(d), docId: d.id, det: `${nombreDoc(d)}: débitos ${pesos(deb)}, créditos ${pesos(cre)}.` });
    }
    if (!d.anulado && !lineas.length) caso('fantasma', { fecha: dia(d.fecha), ss: ssDeDoc(d), docId: d.id, det: `${nombreDoc(d)} por ${pesos(d.total)}, ${tercero(d.terceroId)}.` });
    // Aquí anular no escribe reversa: el control solo aplica a los anulados que traen una reversa de Qoda.
    if (anulado(d) && lineas.some((l) => String(l.descripcion || '').includes('[REVERSIÓN]'))) {
      const porCuenta = new Map();
      for (const l of lineas) porCuenta.set(l.cuenta, (porCuenta.get(l.cuenta) || 0) + l.debito - l.credito);
      // Qoda las lista en orden numérico de cuenta.
      const malas = [...porCuenta].filter(([, saldo]) => Math.abs(saldo) > 1).map(([cuenta]) => cuenta).sort((a, b) => Number(a) - Number(b));
      if (malas.length) caso('anulNoNeta', { fecha: dia(d.fecha), ss: ssDeDoc(d), docId: d.id, det: `${nombreDoc(d)}: queda saldo en ${malas.join(', ')}.` });
    }
  }

  const dobles = new Set(); const fueraDeFecha = new Set();
  for (const l of todas) {
    if ((String(l.descripcion || '').match(/\[REVERSIÓN\]/g) || []).length > 1 && !dobles.has(l.documentoId)) {
      const d = docPorId.get(l.documentoId);
      if (anulado(d)) continue;
      dobles.add(l.documentoId);
      caso('dobleRev', { fecha: dia(l.fecha), ss: ssDeDoc(d), docId: d.id, det: `${nombreDoc(d)}.` });
    }
  }
  const cajas = new Map(); const deTercero = new Map();
  for (const l of vigentes) {
    if (!catalogo.has(l.cuenta)) caso('puc', { fecha: dia(l.fecha), ss: ssDeLinea(l), docId: l.documentoId, det: `Cuenta ${l.cuenta}.` });
    if (l.debito > 0.01 && l.credito > 0.01) caso('debCred', { fecha: dia(l.fecha), ss: ssDeLinea(l), docId: l.documentoId, det: `Cuenta ${l.cuenta}.` });
    const f = dia(l.fecha);
    if ((f < '2025-01-01' || f > '2027-12-31') && !fueraDeFecha.has(l.documentoId)) {
      fueraDeFecha.add(l.documentoId);
      caso('fecha', { fecha: f, ss: ssDeLinea(l), docId: l.documentoId, det: `${nombreDoc(docPorId.get(l.documentoId))} con fecha ${f}.` });
    }
    if (l.cuenta === '1105' || l.cuenta.startsWith('1110')) cajas.set(l.cuenta, (cajas.get(l.cuenta) || 0) + l.debito - l.credito);
    if (l.cuenta === '2335' || l.cuenta === '1380') { const k = `${l.cuenta}|${l.terceroId || ''}`; deTercero.set(k, (deTercero.get(k) || 0) + l.debito - l.credito); }
  }
  for (const c of cuentas.filter((x) => !x.esPadre && cajas.has(x.codigo)).sort((a, b) => a.codigo.localeCompare(b.codigo))) {
    if (cajas.get(c.codigo) < -1) caso('negativo', { det: `${c.nombre}: ${pesos(cajas.get(c.codigo))}.` });
  }
  for (const [k, saldo] of deTercero) {
    const [cuenta, terceroId] = k.split('|');
    if (cuenta === '2335' ? saldo > 1000 : saldo < -1000) caso('naturaleza', { det: `${tercero(terceroId)}: ${cuenta === '2335' ? 'cuenta por pagar en débito por ' : 'reembolsable en crédito por '}${pesos(Math.abs(saldo))}.` });
  }

  const controles = CONTROLES.map((c) => {
    const n = casos[c.id].length;
    return {
      id: c.id, nombre: c.nombre, gravedad: c.gravedad, motivo: c.motivo, ir: c.ir || null, casos: n,
      color: !n ? 'verde' : c.gravedad === 'alta' ? 'rojo' : 'ambar',
      texto: n ? `Hay ${contar(c.sujeto, n)} ${c.cond}. ${c.motivo}` : '',
      instruccion: `${ROLES[c.responsable]}: ${VERBOS[c.accion[0]]} ${c.accion[1]}.`
    };
  });
  const peso = { rojo: 0, ambar: 1, verde: 2 };
  const hallazgos = controles.flatMap((c) => casos[c.id].map((x) => ({ control: c.id, nombre: c.nombre, gravedad: c.gravedad, color: c.color, ss: x.ss || null, fecha: x.fecha || null, detalle: x.det, documentoId: x.docId || null })))
    .map((h, i) => ({ h, i })).sort((a, b) => peso[a.h.color] - peso[b.h.color] || String(b.h.fecha || '').localeCompare(String(a.h.fecha || '')) || a.i - b.i).map((x) => x.h);
  return { cuadra: Math.abs(diferencia) < 0.01, debitos: redondear(debitos), creditos: redondear(creditos), documentos: documentos.filter((d) => !d.anulado).length, controles, hallazgos };
};

module.exports = { salud };
