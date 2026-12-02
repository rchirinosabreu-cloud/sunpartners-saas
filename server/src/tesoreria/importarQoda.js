// Trae a EventSuite todo lo registrado en la tesorería anterior (Qoda): terceros, órdenes, documentos con
// sus asientos tal como estaban, extractos y conciliaciones. Los asientos se copian, no se recalculan,
// para que cada saldo dé exactamente lo mismo que allá. La carga se puede repetir: reemplaza la anterior.
const crypto = require('crypto');
const prisma = require('../db');
const { redondear, esCuentaCaja, TIPOS_DOCUMENTO } = require('./asientos');
const { TesoreriaError } = require('./errores');

const ORIGEN = 'qoda';
const texto = (v, max = 500) => { const t = v === null || v === undefined ? '' : String(v).trim(); return t ? t.slice(0, max) : null; };
const numero = (v) => redondear(Number(v) || 0);
// Las fechas vienen como medianoche de Colombia (05:00 UTC): se devuelven al día que la persona escribió.
const diaDe = (v) => {
  const f = new Date(v);
  if (Number.isNaN(f.getTime())) return null;
  return new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate() - (f.getUTCHours() < 5 ? 1 : 0)));
};
const soloDigitos = (v) => String(v || '').replace(/\D/g, '');
const normal = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const porLotes = async (lista, tamano, fn) => { for (let i = 0; i < lista.length; i += tamano) await fn(lista.slice(i, i + tamano)); };

const importarQoda = async (entrada, userId) => {
  const d = entrada?.data || entrada;
  if (!d || !Array.isArray(d.documentos) || !Array.isArray(d.lineasAsiento) || !Array.isArray(d.terceros)) throw new TesoreriaError('El archivo no es la descarga de datos de Qoda.');
  if (!d.documentos.length) throw new TesoreriaError('El archivo no trae documentos.');
  const propios = await prisma.documentoContable.count({ where: { OR: [{ origen: null }, { origen: { not: ORIGEN } }] } });
  if (propios) throw new TesoreriaError(`Ya hay ${propios} documento(s) registrados directamente en EventSuite. La carga reemplaza toda la tesorería, así que no se hace para no perderlos.`);

  const avisos = [];
  const deOrdenAnulada = new Set();
  const resumen = await prisma.$transaction(async (tx) => {
    // ── Limpia la carga anterior ──
    await tx.conciliacion.deleteMany({});
    // Las aclaraciones de documentos traídos se rehacen con la carga.
    await tx.$executeRaw`DELETE FROM "AclaracionCajaMenor" a WHERE EXISTS (SELECT 1 FROM "DocumentoContable" d WHERE d.origen = ${ORIGEN} AND a.clave LIKE '%:' || d.id)`;
    await tx.movimientoBanco.deleteMany({});
    await tx.conciliacionDocumento.deleteMany({});
    await tx.documentoContable.deleteMany({ where: { origen: ORIGEN } });

    // ── Plan de cuentas: solo se agregan las que falten ──
    const existentes = new Set((await tx.cuentaContable.findMany({ select: { codigo: true } })).map((c) => c.codigo));
    const cuentasNuevas = (d.cuentasPuc || []).filter((c) => !existentes.has(String(c.Codigo))).map((c) => ({ codigo: String(c.Codigo), nombre: texto(c.Nombre, 120) || String(c.Codigo), naturaleza: String(c.Naturaleza).toLowerCase() === 'credito' ? 'CREDITO' : 'DEBITO', activa: c.Activa !== false, esPadre: (d.cuentasPuc || []).some((h) => String(h.PadreID) === String(c.Codigo)) }));
    if (cuentasNuevas.length) await tx.cuentaContable.createMany({ data: cuentasNuevas });
    const cuentas = new Map((await tx.cuentaContable.findMany()).map((c) => [c.codigo, c]));

    // ── Terceros: se reconocen por NIT o cédula y, si no tienen, por el nombre ──
    const clientes = await tx.client.findMany({ select: { id: true, qodaId: true, nitTesoreria: true, nit_id: true, email: true, razon_social: true, activoTesoreria: true, esCliente: true, esProveedor: true, esVendedor: true, esComunidad: true, deletedAt: true } });
    const porNit = new Map(); const porNombre = new Map();
    for (const c of clientes) { if (soloDigitos(c.nit_id).length >= 5) porNit.set(soloDigitos(c.nit_id), c); if (!porNombre.has(normal(c.razon_social))) porNombre.set(normal(c.razon_social), c); }
    const tercero = new Map();
    // Cada tercero de Qoda es una ficha propia. Una ficha que ya existía se une al primer tercero de Qoda
    // que coincida por NIT o por nombre; los demás que repitan nombre o NIT quedan en ficha aparte.
    const porQoda = new Map(clientes.filter((c) => c.qodaId).map((c) => [c.qodaId, c]));
    const libre = (c) => (c && !c.qodaId ? c : null);
    // El NIT es único en la base y también lo ocupan las fichas borradas, que las consultas normales no muestran.
    const todosLosNits = await tx.$queryRaw`SELECT nit_id, "deletedAt" FROM "Client" WHERE nit_id IS NOT NULL`;
    const nitsVivos = new Set(); const nitsBorrados = new Map();
    for (const f of todosLosNits) {
      if (f.deletedAt) nitsBorrados.set(soloDigitos(f.nit_id), [...(nitsBorrados.get(soloDigitos(f.nit_id)) || []), f.nit_id]);
      else { nitsVivos.add(f.nit_id); nitsVivos.add(soloDigitos(f.nit_id)); }
    }
    // Qoda manda: si el NIT lo retiene una ficha borrada, se le quita a esa y pasa al tercero.
    const correosUsados = new Set((await tx.$queryRaw`SELECT lower(email) AS email FROM "Client" WHERE email IS NOT NULL`).map((f) => f.email));
    const tomarCorreo = (t) => {
      const correo = texto(t.Correo, 120)?.toLowerCase();
      if (!correo || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo) || correosUsados.has(correo)) return null;
      correosUsados.add(correo);
      return correo;
    };
    const tomarNit = async (t, nombre) => {
      const nit = soloDigitos(t.NitCC); const escrito = texto(t.NitCC, 40);
      if (nit.length < 5 || nitsVivos.has(nit) || nitsVivos.has(escrito)) return null;
      for (const retenido of new Set([...(nitsBorrados.get(nit) || []), escrito])) {
        const liberadas = await tx.$executeRaw`UPDATE "Client" SET nit_id = NULL WHERE "deletedAt" IS NOT NULL AND nit_id = ${retenido}`;
        if (liberadas) avisos.push(`El NIT ${retenido} lo tenía una ficha borrada: se le quitó y quedó en ${nombre}.`);
      }
      nitsBorrados.delete(nit); nitsVivos.add(nit); nitsVivos.add(escrito);
      return escrito;
    };
    let tercerosNuevos = 0;
    for (const t of d.terceros) {
      const nit = soloDigitos(t.NitCC);
      const nombre = texto(t.RazonSocial, 200) || `Tercero ${t.ID}`;
      const papeles = { activoTesoreria: t.Activo !== false, esCliente: t.EsCliente === true, esProveedor: t.EsProveedor === true, esVendedor: t.EsVendedor === true, esComunidad: t.EsComunidad === true };
      let ficha = porQoda.get(String(t.ID)) || libre(nit.length >= 5 && porNit.get(nit)) || libre(porNombre.get(normal(nombre)));
      if (ficha) {
        // Los papeles de tesorería son los que dice Qoda, también en una ficha que ya existía.
        const suma = { ...papeles };
        // Si la ficha no tiene NIT y Qoda sí, se le pone el de Qoda.
        if (!ficha.email) { const correo = tomarCorreo(t); if (correo) suma.email = correo; }
        if (!ficha.nit_id) { const suyo = await tomarNit(t, nombre); if (suyo) { suma.nit_id = suyo; porNit.set(nit, ficha); } }
        suma.qodaId = String(t.ID);
        if (!ficha.nit_id && !suma.nit_id && nit.length >= 5) suma.nitTesoreria = texto(t.NitCC, 40);
        if (Object.keys(suma).some((k) => suma[k] !== ficha[k])) { await tx.client.update({ where: { id: ficha.id }, data: suma }); Object.assign(ficha, suma); }
      } else {
        const nitLibre = await tomarNit(t, nombre);
        ficha = await tx.client.create({ data: { razon_social: nombre, qodaId: String(t.ID), nit_id: nitLibre, nitTesoreria: !nitLibre && nit.length >= 5 ? texto(t.NitCC, 40) : null, email: tomarCorreo(t), documentType: 'NIT', telefono: texto(t.Telefono, 40), ...papeles, comisionPct: Number(t.ComisionPct) > 0 ? Number(t.ComisionPct) : null, observaciones: 'Traído de la tesorería anterior (Qoda).' }, select: { id: true, nit_id: true, email: true, razon_social: true, activoTesoreria: true, esCliente: true, esProveedor: true, esVendedor: true, esComunidad: true } });
        tercerosNuevos += 1;
        if (nitLibre) porNit.set(nit, ficha);
        if (!porNombre.has(normal(nombre))) porNombre.set(normal(nombre), ficha);
      }
      ficha.qodaId = String(t.ID);
      porQoda.set(String(t.ID), ficha);
      tercero.set(String(t.ID), ficha.id);
    }

    // ── Órdenes de servicio: son las cotizaciones de EventSuite, por su consecutivo ──
    const ordenes = d.ordenesServicio || [];
    const vivas = ordenes.filter((o) => !o.Anulado);
    const yaEstan = await tx.quotation.findMany({ where: { consecutivo: { not: null } }, select: { id: true, consecutivo: true, vlrNeto: true, vlrTotal: true, evento_inicio: true, tipo_evento: true } });
    const cotizaciones = new Map(yaEstan.map((q) => [q.consecutivo, q.id]));
    const datosCotizacion = new Map(yaEstan.map((q) => [q.consecutivo, q]));
    const otroMes = []; const otroCobro = [];
    // Una cotización aprobada sin número que es del mismo cliente y del mismo día que una orden de Qoda es esa orden.
    // Las copias anuladas de una carga anterior se rehacen en esta.
    await tx.quotation.deleteMany({ where: { tipo_evento: 'Histórico de tesorería', tesoreriaAnulada: true, consecutivo: null, tesoreriaSS: { not: null } } });
    const sinNumero = await tx.quotation.findMany({ where: { consecutivo: null, estado: { in: ['APROBADA', 'EJECUCION', 'CONFIRMED', 'ACCEPTED_PENDING_OC'] } }, select: { id: true, clientId: true, nombre_evento: true, vlrNeto: true, vlrTotal: true, evento_inicio: true, tipo_evento: true } });
    for (const o of vivas) {
      const ss = Number(o.SS); const dia = diaDe(o.FechaEvento); const clienteId = tercero.get(String(o.ClienteID));
      const actual = datosCotizacion.get(ss);
      if (!dia || !clienteId || !Number.isInteger(ss) || (actual && actual.tipo_evento !== 'Histórico de tesorería')) continue;
      const candidatas = sinNumero.filter((q) => !q.usada && q.clientId === clienteId && Math.abs(q.evento_inicio.getTime() - 5 * 3600000 - dia.getTime()) <= 36 * 3600000);
      if (candidatas.length !== 1) continue;
      if (actual) await tx.quotation.delete({ where: { id: actual.id } });
      const q = candidatas[0]; q.usada = true;
      await tx.quotation.update({ where: { id: q.id }, data: { consecutivo: ss } });
      cotizaciones.set(ss, q.id); datosCotizacion.set(ss, { ...q, consecutivo: ss });
      avisos.push(`La orden ${ss} de Qoda quedó unida a la cotización "${q.nombre_evento}", que no tenía número.`);
    }
    const facturado = new Map();
    for (const doc of d.documentos) {
      if (doc.Tipo !== 'FV' || doc.Estado === 'anulado' || doc.OrdenServicioID === '') continue;
      const f = facturado.get(String(doc.OrdenServicioID)) || { neto: 0, total: 0, numeros: [] };
      f.neto += numero(doc.Subtotal); f.total += numero(doc.Total); if (texto(doc.Numero)) f.numeros.push(String(doc.Numero));
      facturado.set(String(doc.OrdenServicioID), f);
    }
    const cotizacionDeSS = new Map(); const cotizacionDeOrden = new Map();
    let historicas = 0; let enlazadas = 0;
    for (const o of vivas) {
      const ss = Number(o.SS);
      const f = facturado.get(String(o.ID));
      const solicitud = diaDe(o.FechaSolicitud);
      const cierre = { tesoreriaSolicitud: solicitud ? new Date(solicitud.getTime() + 5 * 3600000) : null, tesoreriaVendedorId: tercero.get(String(o.VendedorID)) || null, tesoreriaCerrada: o.Estado === 'Cerrado', tesoreriaCerradaAt: o.Estado === 'Cerrado' ? new Date() : null, numeroFactura: f?.numeros.length ? f.numeros.join(', ').slice(0, 120) : null };
      let id = cotizaciones.get(ss);
      if (id) {
        const q = datosCotizacion.get(ss);
        const enQoda = diaDe(o.FechaEvento);
        // Qoda manda en el mes del evento y en si se cobra con factura o remisión.
        // Un evento histórico es de Qoda entero: su cliente y su nombre son los de Qoda en cada carga.
        const suCliente = tercero.get(String(o.ClienteID));
        const segunQoda = q.tipo_evento === 'Histórico de tesorería' ? { tesoreriaAnulada: false, ...(suCliente ? { clientId: suCliente } : {}), ...(texto(o.Evento, 200) ? { nombre_evento: texto(o.Evento, 200) } : {}) } : { tesoreriaFecha: enQoda ? new Date(enQoda.getTime() + 5 * 3600000) : null, tesoreriaTipoCobro: ['F', 'R'].includes(o.TipoCobro) ? o.TipoCobro : null };
        await tx.quotation.update({ where: { id }, data: { ...cierre, ...segunQoda } }); enlazadas += 1;
        if (q.tipo_evento !== 'Histórico de tesorería') {
          const enSuite = new Date(q.evento_inicio.getTime() - 5 * 3600000);
          if (enQoda && (enQoda.getUTCFullYear() !== enSuite.getUTCFullYear() || enQoda.getUTCMonth() !== enSuite.getUTCMonth())) otroMes.push(ss);
          if ((q.vlrTotal > q.vlrNeto + 0.5 ? 'F' : 'R') !== o.TipoCobro) otroCobro.push(ss);
        }
      } else {
        const clienteId = tercero.get(String(o.ClienteID));
        if (!clienteId || !Number.isInteger(ss) || ss <= 0) { avisos.push(`La orden ${o.SS} no tiene cliente o número válido y quedó sin evento.`); continue; }
        const fecha = diaDe(o.FechaEvento) || diaDe(o.FechaSolicitud) || new Date();
        const inicio = new Date(fecha.getTime() + 5 * 3600000);
        const neto = redondear(f?.neto || 0);
        // Una orden de factura (F) lleva IVA aunque todavía no se haya facturado.
        const total = f ? redondear(f.total) : 0;
        const creada = await tx.quotation.create({ data: { nombre_evento: texto(o.Evento, 200) || `Orden ${o.SS}`, tipo_evento: 'Histórico de tesorería', montaje_inicio: inicio, montaje_fin: inicio, evento_inicio: inicio, evento_fin: inicio, desmontaje_inicio: inicio, desmontaje_fin: inicio, ubicacion: 'Sin registrar', estado: 'APROBADA', vlrNeto: neto, vlrTotal: o.TipoCobro === 'F' && total <= neto ? redondear(neto * 1.19) : total, clientId: clienteId, consecutivo: ss, archivedAt: new Date(), bitacora: 'Evento anterior a EventSuite, traído de la tesorería anterior (Qoda).', ...cierre }, select: { id: true } });
        id = creada.id; historicas += 1;
      }
      cotizacionDeSS.set(String(ss), id); cotizacionDeOrden.set(String(o.ID), id);
    }
    // Las órdenes anuladas de Qoda llegan anuladas, para verlas con "Ver anulados". Sus documentos siguen fuera de todo saldo.
    // La copia anulada de una orden viva comparte su número: queda sin consecutivo y con su número aparte.
    const ocupados = new Set(vivas.map((o) => Number(o.SS))); let anuladas = 0;
    for (const o of ordenes.filter((x) => x.Anulado)) {
      const ss = Number(o.SS); const clienteId = tercero.get(String(o.ClienteID)); const actual = datosCotizacion.get(ss);
      if (!clienteId || !Number.isInteger(ss) || ss <= 0) continue;
      const copia = ocupados.has(ss) || Boolean(actual && actual.tipo_evento !== 'Histórico de tesorería');
      ocupados.add(ss);
      const fecha = diaDe(o.FechaEvento) || diaDe(o.FechaSolicitud) || new Date(); const inicio = new Date(fecha.getTime() + 5 * 3600000); const solicitud = diaDe(o.FechaSolicitud);
      const datos = { nombre_evento: texto(o.Evento, 200) || `Orden ${o.SS}`, clientId: clienteId, tesoreriaAnulada: true, tesoreriaTipoCobro: ['F', 'R'].includes(o.TipoCobro) ? o.TipoCobro : null, tesoreriaSolicitud: solicitud ? new Date(solicitud.getTime() + 5 * 3600000) : null, tesoreriaVendedorId: tercero.get(String(o.VendedorID)) || null, tesoreriaCerrada: o.Estado === 'Cerrado', tesoreriaCerradaAt: o.Estado === 'Cerrado' ? new Date() : null };
      if (actual && !copia) await tx.quotation.update({ where: { id: actual.id }, data: { ...datos, evento_inicio: inicio } });
      else await tx.quotation.create({ data: { ...datos, tipo_evento: 'Histórico de tesorería', montaje_inicio: inicio, montaje_fin: inicio, evento_inicio: inicio, evento_fin: inicio, desmontaje_inicio: inicio, desmontaje_fin: inicio, ubicacion: 'Sin registrar', estado: 'APROBADA', vlrNeto: 0, vlrTotal: 0, consecutivo: copia ? null : ss, tesoreriaSS: copia ? ss : null, archivedAt: new Date(), bitacora: 'Orden anulada, traída de la tesorería anterior (Qoda).' } });
      anuladas += 1;
    }
    if (otroMes.length) avisos.push(`${otroMes.length} evento(s) tienen en EventSuite otro mes: en tesorería cuentan en el mes de Qoda (${otroMes.slice(0, 40).join(', ')}).`);
    if (otroCobro.length) avisos.push(`${otroCobro.length} evento(s) tienen en su cotización otro tipo de cobro: en tesorería queda el de Qoda (${otroCobro.slice(0, 40).join(', ')}).`);
    // En Qoda un documento de una orden anulada no cuenta en ningún saldo (_docsAnuladosSet), aunque
    // siga marcado como vigente. Aquí queda anulado, sin evento y con el número de la orden como referencia.
    const ssDeOrden = new Map(ordenes.map((o) => [String(o.ID), String(Number(o.SS))]));
    const cotizacionDe = (ordenId) => (ordenId === '' || ordenId === null || ordenId === undefined ? null : cotizacionDeOrden.get(String(ordenId)) || null);

    // ── Documentos y asientos ──
    const lineasDe = new Map();
    const posicion = new Map(d.lineasAsiento.map((l, i) => [l, i]));
    for (const l of d.lineasAsiento) { const k = String(l.DocumentoID); if (!lineasDe.has(k)) lineasDe.set(k, []); lineasDe.get(k).push(l); }
    const ordenados = d.documentos.filter((doc) => TIPOS_DOCUMENTO.includes(doc.Tipo) && diaDe(doc.Fecha)).sort((a, b) => new Date(a.Fecha) - new Date(b.Fecha));
    if (ordenados.length !== d.documentos.length) avisos.push(`${d.documentos.length - ordenados.length} documento(s) con tipo o fecha no reconocidos quedaron fuera.`);
    const consecutivo = {};
    const idNuevo = new Map(ordenados.map((doc) => [String(doc.ID), crypto.randomUUID()]));
    const documentos = []; const lineas = [];
    // Qoda liga un pago a su factura de dos maneras que no pesan igual en sus saldos: el campo
    // PagaDocumentoID (vínculo) y la marca "FC-<id>" en la SS (atribución a una factura sin orden).
    const facturaPagada = (l) => idNuevo.get(String(l.PagaDocumentoID || '')) || null;
    const facturaAtribuida = (l) => (String(l.SS || '').startsWith('FC-') ? idNuevo.get(String(l.SS).slice(3)) || null : null);
    for (const doc of ordenados) {
      const id = idNuevo.get(String(doc.ID));
      const propias = lineasDe.get(String(doc.ID)) || [];
      // La cuenta de caja se lee de los asientos: en un traslado, la que entrega y la que recibe.
      const deCaja = propias.filter((l) => esCuentaCaja(String(l.CuentaPUC)) && !/Disposici[oó]n personal/i.test(l.Descripcion || ''));
      const sale = [...new Set(deCaja.filter((l) => Number(l.Credito) > 0).map((l) => String(l.CuentaPUC)))];
      const entra = [...new Set(deCaja.filter((l) => Number(l.Debito) > 0).map((l) => String(l.CuentaPUC)))];
      const unica = [...new Set([...sale, ...entra])];
      const cuentaCaja = doc.Tipo === 'TR' ? (sale.length === 1 ? sale[0] : null) : (esCuentaCaja(String(doc.CuentaCaja)) ? String(doc.CuentaCaja) : unica.length === 1 ? unica[0] : null);
      const ref = texto(doc.AnticipoRef, 60);
      consecutivo[doc.Tipo] = (consecutivo[doc.Tipo] || 0) + 1;
      const quotationId = cotizacionDe(doc.OrdenServicioID);
      const huerfano = !quotationId && doc.OrdenServicioID !== '';
      const porOrdenAnulada = huerfano && doc.Estado !== 'anulado';
      if (porOrdenAnulada) { deOrdenAnulada.add(String(doc.ID)); avisos.push(`${doc.Tipo} ${doc.Numero || ''} por $ ${new Intl.NumberFormat("es-CO").format(numero(doc.Total))} figura vigente en Qoda pero su orden ${ssDeOrden.get(String(doc.OrdenServicioID)) || ''} está anulada: queda anulado, como lo cuenta Qoda.`); }
      documentos.push({
        id, tipo: doc.Tipo, numero: consecutivo[doc.Tipo], fecha: diaDe(doc.Fecha),
        terceroId: tercero.get(String(doc.TerceroID)) || null, quotationId,
        ordenRef: !quotationId && doc.OrdenServicioID !== '' ? ssDeOrden.get(String(doc.OrdenServicioID)) || null : null,
        subtotal: numero(doc.Subtotal), iva: numero(doc.IVA), retencion: numero(doc.Retencion), total: numero(doc.Total),
        detalle: texto(doc.Detalle), tipoImputacion: texto(doc.TipoImputacion, 40), tipoCajaMenor: texto(doc.TipoCajaMenor, 20),
        anticipoRef: ref ? (doc.TipoImputacion === 'reembolsable' ? tercero.get(ref) : idNuevo.get(ref)) || null : null,
        cuentaCaja, cuentaDestino: doc.Tipo === 'TR' && entra.length === 1 ? entra[0] : null,
        anulado: doc.Estado === 'anulado' || porOrdenAnulada, motivoAnulacion: texto(doc.MotivoAnulacion, 300) || (porOrdenAnulada ? 'Orden anulada en Qoda' : null),
        numeroExterno: texto(doc.Numero, 60), consecutivoExterno: texto(doc.Consecutivo, 20), origen: ORIGEN, origenId: String(doc.ID), createdById: userId || null
      });
      for (const l of propias) {
        const cuenta = String(l.CuentaPUC);
        if (!cuentas.has(cuenta)) throw new TesoreriaError(`Un asiento usa la cuenta ${cuenta}, que no está en el plan de cuentas.`);
        lineas.push({ _pos: posicion.get(l), documentoId: id, cuenta, terceroId: tercero.get(String(l.TerceroID)) || null, quotationId: l.SS === '' || huerfano ? null : cotizacionDeSS.get(String(Number(l.SS))) || null, pagaDocumentoId: facturaPagada(l), atribucionFactura: facturaAtribuida(l), debito: numero(l.Debito), credito: numero(l.Credito), descripcion: texto(l.Descripcion, 200), fecha: diaDe(l.Fecha) || diaDe(doc.Fecha) });
      }
    }
    await porLotes(documentos, 1000, (lote) => tx.documentoContable.createMany({ data: lote }));
    // Se guardan en el orden de la hoja de Qoda: sus ventanas listan las órdenes según ese orden.
    lineas.sort((a, b) => a._pos - b._pos);
    for (const l of lineas) delete l._pos;
    await porLotes(lineas, 3000, (lote) => tx.lineaAsiento.createMany({ data: lote }));

    // ── Aclaraciones de caja menor: la clave nombra el documento, que aquí tiene otro identificador ──
    let aclaraciones = 0;
    for (const h of d.hallazgosCm || []) {
      const [regla, docQoda] = String(h.Clave || '').split(':');
      const nota = texto(h.Nota, 2000);
      if (!nota || !idNuevo.has(String(docQoda))) continue;
      const clave = `${regla}:${idNuevo.get(String(docQoda))}`;
      await tx.aclaracionCajaMenor.create({ data: { clave, texto: nota, responsable: texto(h.Responsable, 120) || null, fecha: diaDe(h.Fecha), createdById: userId || null } });
      aclaraciones += 1;
    }

    // ── Extractos y conciliaciones ──
    const huellas = new Set(); const veces = new Map(); const movNuevo = new Map();
    const grupoDeMov = new Map();
    for (const c of d.conciliaciones || []) grupoDeMov.set(String(c.MovBancoID), String(c.GrupoID));
    const grupos = new Map();
    for (const c of d.conciliaciones || []) {
      const g = grupos.get(String(c.GrupoID)) || { id: crypto.randomUUID(), cuenta: String(c.Cuenta), fecha: diaDe(c.Fecha) || new Date(), documentos: new Set(), valor: 0, orden: grupos.size };
      if (idNuevo.has(String(c.DocumentoID))) g.documentos.add(idNuevo.get(String(c.DocumentoID)));
      grupos.set(String(c.GrupoID), g);
    }
    const movimientos = [];
    (d.movBanco || []).forEach((m, i) => {
      const fecha = diaDe(m.Fecha); const valor = numero(m.Valor); const cuenta = String(m.Cuenta);
      if (!fecha || !valor || !cuentas.has(cuenta)) return;
      const descripcion = String(m.Descripcion || '').trim().slice(0, 300);
      // Misma huella que usa el cargue de extractos: volver a subir el archivo del banco no duplica.
      const base = `${fecha.toISOString().slice(0, 10)}|${valor}|${descripcion}`;
      const llaveArchivo = `${cuenta}|${m.Archivo}|${base}`;
      let n = veces.get(llaveArchivo) || 0; veces.set(llaveArchivo, n + 1);
      let huella = crypto.createHash('sha1').update(`${base}|${n}`).digest('hex');
      while (huellas.has(`${cuenta}|${huella}`)) { n += 1; huella = crypto.createHash('sha1').update(`${base}|${n}`).digest('hex'); }
      huellas.add(`${cuenta}|${huella}`);
      const grupo = grupos.get(grupoDeMov.get(String(m.ID)));
      if (grupo) grupo.valor = redondear(grupo.valor + valor);
      const id = crypto.randomUUID(); movNuevo.set(String(m.ID), id);
      movimientos.push({ id, cuenta, fecha, descripcion, valor, saldo: m.SaldoBanco === '' || m.SaldoBanco === null || m.SaldoBanco === undefined ? null : numero(m.SaldoBanco), orden: i, huella, archivo: texto(m.Archivo, 200) || null, conciliacionId: grupo ? grupo.id : null });
    });
    const enlaces = []; const vistos = new Set();
    for (const g of grupos.values()) for (const documentoId of g.documentos) { const k = `${documentoId}|${g.cuenta}`; if (!vistos.has(k)) { vistos.add(k); enlaces.push({ conciliacionId: g.id, documentoId, cuenta: g.cuenta }); } }
    await porLotes([...grupos.values()].map((g) => ({ id: g.id, cuenta: g.cuenta, valor: g.valor, orden: g.orden, createdAt: g.fecha, createdById: userId || null })), 1000, (lote) => tx.conciliacion.createMany({ data: lote }));
    await porLotes(movimientos, 2000, (lote) => tx.movimientoBanco.createMany({ data: lote }));
    await porLotes(enlaces, 2000, (lote) => tx.conciliacionDocumento.createMany({ data: lote }));

    return {
      terceros: d.terceros.length, tercerosNuevos, cuentasNuevas: cuentasNuevas.length, aclaraciones,
      ordenes: vivas.length, ordenesEnlazadas: enlazadas, ordenesHistoricas: historicas, ordenesAnuladas: anuladas,
      documentos: documentos.length, anulados: documentos.filter((x) => x.anulado).length, lineas: lineas.length,
      movimientosBanco: movimientos.length, conciliaciones: grupos.size
    };
  }, { timeout: 180000, maxWait: 20000 });

  // ── Comprobación contra el propio archivo ──
  const vigentes = new Set(d.documentos.filter((x) => x.Estado !== 'anulado' && !deOrdenAnulada.has(String(x.ID))).map((x) => String(x.ID)));
  const esperado = d.lineasAsiento.filter((l) => vigentes.has(String(l.DocumentoID))).reduce((s, l) => ({ debito: s.debito + numero(l.Debito), credito: s.credito + numero(l.Credito) }), { debito: 0, credito: 0 });
  const real = await prisma.lineaAsiento.aggregate({ where: { documento: { anulado: false, origen: ORIGEN } }, _sum: { debito: true, credito: true } });
  const comprobacion = { debitosArchivo: redondear(esperado.debito), debitosCargados: redondear(real._sum.debito || 0), creditosArchivo: redondear(esperado.credito), creditosCargados: redondear(real._sum.credito || 0) };
  comprobacion.coincide = Math.abs(comprobacion.debitosArchivo - comprobacion.debitosCargados) < 0.5 && Math.abs(comprobacion.creditosArchivo - comprobacion.creditosCargados) < 0.5;
  return { ...resumen, comprobacion, avisos };
};

module.exports = { importarQoda };
