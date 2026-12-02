// Mercado y clientes del cierre de mes: venta por evento (cuenta 4135 de los documentos de cada orden),
// ubicada en el mes del evento. Sale la serie de doce meses, concentración, vendedores y clientes en riesgo.
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const pct = (parte, total) => r2((parte / total) * 100);
const suma = (lista, de) => lista.reduce((s, x) => s + de(x), 0);
const mediana = (valores) => (valores.length ? valores[Math.floor(valores.length / 2)] : 0);
const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

const mercado = ({ mes, fiscalIni, corte, la, docs, ordenes, ter, cxc, mesMas }) => {
  const ventaPorOrden = new Map();
  for (const l of la) {
    if (l.cuenta !== '4135') continue;
    const orden = docs.get(l.documentoId)?.quotationId;
    if (orden) ventaPorOrden.set(orden, (ventaPorOrden.get(orden) || 0) + l.credito - l.debito);
  }
  const eventos = [...ventaPorOrden].map(([id, valor]) => {
    const o = ordenes.get(id) || {};
    return { cli: o.clienteId || '', vend: o.vendedorId || '', mes: (o.fechaEvento || '').slice(0, 7), fecha: o.fechaEvento || '', v: r2(valor), anulado: o.anulado };
  }).filter((e) => e.v > 1 && e.mes && e.fecha <= corte && !e.anulado);

  const meses = Array.from({ length: 12 }, (_, i) => mesMas(mes, i - 11));
  const primerMes = new Map();
  for (const e of eventos.slice().sort((a, b) => (a.fecha < b.fecha ? -1 : 1))) if (!primerMes.has(e.cli)) primerMes.set(e.cli, e.mes);
  const inicioRegistro = [...primerMes.values()].sort()[0] || mes;
  const porCliente = new Map();
  for (const e of eventos) porCliente.set(e.cli, [...(porCliente.get(e.cli) || []), e]);

  const serie = meses.map((m) => {
    const suyos = eventos.filter((e) => e.mes === m);
    const clientes = [...new Set(suyos.map((e) => e.cli))];
    const nuevos = new Set(clientes.filter((c) => primerMes.get(c) === m));
    const ventaNuevos = suma(suyos.filter((e) => nuevos.has(e.cli)), (e) => e.v);
    const venta = suma(suyos, (e) => e.v);
    // Recompra acumulada: clientes que hasta ese mes han comprado en dos meses distintos o más.
    const mesesDe = new Map();
    for (const e of eventos) if (e.mes <= m) mesesDe.set(e.cli, (mesesDe.get(e.cli) || new Set()).add(e.mes));
    const porCli = new Map();
    for (const e of suyos) porCli.set(e.cli, (porCli.get(e.cli) || 0) + e.v);
    const mayores = [...porCli.values()].sort((a, b) => b - a);
    return {
      mes: m, eventos: suyos.length, clientes: clientes.length, nuevos: nuevos.size, ventaNuevos: r2(ventaNuevos), ventaRecurrentes: r2(venta - ventaNuevos), venta: r2(venta),
      ticket: suyos.length ? r2(venta / suyos.length) : 0, ticketMediana: mediana(suyos.map((e) => e.v).sort((a, b) => a - b)),
      recompraAcum: mesesDe.size ? pct([...mesesDe.values()].filter((s) => s.size >= 2).length, mesesDe.size) : 0,
      top5: venta ? pct(suma(mayores.slice(0, 5), (x) => x), venta) : 0, pctNuevos: venta ? pct(ventaNuevos, venta) : 0,
      recurrentesPct: clientes.length ? pct(clientes.length - nuevos.size, clientes.length) : 0
    };
  });

  const fiscales = eventos.filter((e) => e.mes >= fiscalIni && e.mes <= mes);
  const ventaCliente = new Map();
  for (const e of fiscales) ventaCliente.set(e.cli, (ventaCliente.get(e.cli) || 0) + e.v);
  const ranking = [...ventaCliente].map(([c, v]) => ({ cliente: ter(c), v: r2(v) })).sort((a, b) => b.v - a.v);
  const total = suma(ranking, (x) => x.v) || 1;
  let acumulado = 0; let n80 = 0;
  for (const x of ranking) { acumulado += x.v; n80 += 1; if (acumulado >= 0.8 * total) break; }
  const clientesFiscal = [...ventaCliente.keys()];
  const ventaNuevosFiscal = suma(serie.filter((m) => m.mes >= fiscalIni), (m) => m.ventaNuevos);
  const recompran = clientesFiscal.filter((c) => new Set(porCliente.get(c).filter((e) => e.mes >= fiscalIni && e.mes <= mes).map((e) => e.mes)).size >= 2).length;
  const top5Fiscal = pct(suma(ranking.slice(0, 5), (x) => x.v), total);

  // Clientes habituales (tres meses distintos o más) que llevan sin comprar el doble de su intervalo típico, mínimo 60 días.
  const riesgo = [...porCliente].map(([c, lista]) => {
    const es = lista.slice().sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
    if (new Set(es.map((e) => e.mes)).size < 3) return null;
    const intervalos = [];
    for (let i = 1; i < es.length; i += 1) { const x = diasEntre(es[i - 1].fecha, es[i].fecha); if (x > 0) intervalos.push(x); }
    intervalos.sort((a, b) => a - b);
    const tipico = intervalos.length ? mediana(intervalos) : null;
    const ultimo = es[es.length - 1].fecha; const sin = diasEntre(ultimo, corte);
    if (tipico === null || sin < Math.max(60, 2 * tipico)) return null;
    return { cliente: ter(c), eventos: es.length, ultimo, diasSin: sin, intervaloTipico: tipico, venta12: r2(suma(es.filter((e) => e.mes >= meses[0]), (e) => e.v)) };
  }).filter(Boolean).sort((a, b) => b.venta12 - a.venta12);

  // Venta por vendedor y sus comisiones (5205 por fecha de la línea dentro del año fiscal).
  const porVendedor = new Map();
  for (const e of fiscales) {
    const x = porVendedor.get(e.vend) || { vendedor: e.vend ? ter(e.vend) : 'Sin vendedor (venta directa)', venta: 0, eventos: 0, clientes: new Set(), meses: {} };
    x.venta += e.v; x.eventos += 1; x.clientes.add(e.cli); x.meses[e.mes] = (x.meses[e.mes] || 0) + e.v;
    porVendedor.set(e.vend, x);
  }
  const comision = new Map();
  for (const l of la) {
    if (l.cuenta !== '5205') continue;
    const f = l.fecha.slice(0, 7);
    if (f >= fiscalIni && f <= mes) comision.set(l.terceroId || '', (comision.get(l.terceroId || '') || 0) + l.debito - l.credito);
  }
  const mesAnterior = mesMas(mes, -1);
  const vendedores = [...porVendedor].map(([id, x]) => ({
    id, vendedor: x.vendedor, venta: r2(x.venta), eventos: x.eventos, clientes: x.clientes.size, ticket: r2(x.venta / x.eventos),
    comision: r2(comision.get(id) || 0), pctComision: x.venta && comision.get(id) ? pct(comision.get(id), x.venta) : 0, delMes: r2(x.meses[mes] || 0), delAnterior: r2(x.meses[mesAnterior] || 0)
  })).sort((a, b) => b.venta - a.venta);

  const cartera = cxc.clientes; const totalCartera = suma(cartera, (c) => c.total) || 1;
  const valoresFiscal = fiscales.map((e) => e.v).sort((a, b) => a - b);
  return {
    serie, inicioRegistro, riesgo, vendedores, comision5205: r2(suma([...comision.values()], (v) => v)),
    concVenta: { top: ranking.slice(0, 10), total: r2(total), clientes: ranking.length, top1: ranking.length ? pct(ranking[0].v, total) : 0, top5: top5Fiscal, n80 },
    concCartera: { top: cartera.slice(0, 5).map((c) => ({ cliente: c.cliente, v: c.total })), total: r2(totalCartera), top1: cartera.length ? pct(cartera[0].total, totalCartera) : 0, top5: pct(suma(cartera.slice(0, 5), (c) => c.total), totalCartera), clientes: cartera.length },
    acumulado: {
      venta: r2(total), eventos: fiscales.length, clientes: clientesFiscal.length, nuevos: clientesFiscal.filter((c) => primerMes.get(c) >= fiscalIni).length,
      ventaNuevos: r2(ventaNuevosFiscal), pctNuevos: pct(ventaNuevosFiscal, total), ticket: fiscales.length ? r2(total / fiscales.length) : 0, mediana: mediana(valoresFiscal),
      recompra: clientesFiscal.length ? pct(recompran, clientesFiscal.length) : 0, recompraN: recompran, top5: top5Fiscal
    }
  };
};

module.exports = { mercado };
