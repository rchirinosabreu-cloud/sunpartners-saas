import { Fragment, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import StatusBadge from '../ui/StatusBadge';
import { Evolucion, Leyenda, Participacion, VentaPorMes } from './cierre/Graficos';
import { ETIQUETA_CONDICION, ETIQUETA_TONO, INSIGNIA, TRAMOS, condiciones, decimal, fecha, indicadores, indicadoresMercado, mesCorto, nombreMes, plata, textos } from './cierre/textos';

const APARTADOS = [['estado', 'Estado del cierre'], ['indicadores', 'Indicadores'], ['mercado', 'Mercado y clientes'], ['resultados', 'Estado de resultados'], ['cxc', 'Cartera (CxC)'], ['cxp', 'Cuentas por pagar'], ['bancos', 'Conciliación bancaria'], ['metodo', 'Cómo se calculó'], ['verificacion', 'Verificación']];
const COLOR_TRAMO = ['bg-emerald-600', 'bg-primary', 'bg-amber-500', 'bg-red-600'];
const DESTINOS = ['bancos', 'auditoria', 'cxc', 'cxp', 'cajamenor'];
const BORDE_TONO = { ok: 'border-l-emerald-600', al: 'border-l-amber-500', no: 'border-l-red-600', ne: 'border-l-zinc-300' };

const Pastilla = ({ tono, children }) => <StatusBadge tone={INSIGNIA[tono]}>{children}</StatusBadge>;
const Ir = ({ destino, onIr }) => (DESTINOS.includes(destino) && onIr ? <button type="button" className="font-semibold text-primary hover:underline print:hidden" onClick={(e) => { e.stopPropagation(); onIr(destino); }}>Ir a resolverlo ›</button> : null);
const Seccion = ({ id, antetitulo, titulo, nota, children }) => (
  <section id={`cierre-${id}`} className="mt-8 scroll-mt-4">
    <p className="ui-label">{antetitulo}</p>
    <h2 className="text-lg font-semibold text-text-dark">{titulo}</h2>
    {nota && <p className="mb-3 mt-1 text-xs text-text-muted">{nota}</p>}
    {children}
  </section>
);
const Tabla = ({ cab, num = [], children, testid }) => (
  <div className="ui-table-wrap"><table className="ui-table ui-table-dense" data-testid={testid}>
    <thead><tr>{cab.map((c, j) => <th key={c} className={num.includes(j) ? 'ui-cell-num' : ''}>{c}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table></div>
);

// Tabla que compone un indicador: filas simples, subtotales y totales.
const Detalle = ({ tarjeta, onCerrar, onIr }) => {
  const t = tarjeta.desglose;
  return (
    <div className="ui-card col-span-full p-4" data-testid={`cierre-detalle-${tarjeta.id}`}>
      <div className="mb-1 flex items-start justify-between gap-3"><h3 className="font-semibold text-text-dark">{tarjeta.l}</h3><button type="button" className="ui-btn ui-btn-ghost" aria-label="Cerrar el detalle" onClick={onCerrar}>✕</button></div>
      <p className="mb-2 text-xs text-text-muted"><b>Cómo se lee.</b> {tarjeta.criterio}</p>
      <Tabla cab={t.cab} num={t.num}>
        {t.filas.length === 0 && <tr><td colSpan={t.cab.length} className="ui-table-empty">No hay registros que mostrar.</td></tr>}
        {t.filas.map((f, i) => { const celdas = Array.isArray(f) ? f : f.c; const fuerte = f.tot || f.sub;
          return <tr key={i} className={fuerte ? 'bg-background-light' : ''}>{celdas.map((v, j) => <td key={j} className={`${t.num.includes(j) ? 'ui-cell-num' : ''} ${fuerte ? 'ui-cell-strong' : ''}`}>{v}</td>)}</tr>; })}
      </Tabla>
      {tarjeta.ir && <p className="mt-2 text-sm"><Ir destino={tarjeta.ir} onIr={onIr} /></p>}
    </div>
  );
};

const Indicadores = ({ tarjetas, onIr }) => {
  // El detalle se abre debajo de la fila de la tarjeta pulsada: se guarda cuál es la última tarjeta de esa fila.
  const [abierta, setAbierta] = useState(null);
  const alternar = (id, tarjeta) => {
    if (abierta?.id === id) return setAbierta(null);
    let fin = tarjeta;
    for (let n = tarjeta.nextElementSibling; n && n.offsetTop === tarjeta.offsetTop; n = n.nextElementSibling) if (n.dataset.kpi) fin = n;
    return setAbierta({ id, tras: fin.dataset.kpi });
  };
  const actual = tarjetas.find((x) => x.id === abierta?.id);
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="cierre-kpis">
      {tarjetas.map((x) => (
        <Fragment key={x.id}>
        <div role="button" tabIndex={0} aria-expanded={abierta?.id === x.id} data-kpi={x.id} data-testid={`cierre-kpi-${x.id}`} onClick={(e) => alternar(x.id, e.currentTarget)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(x.id, e.currentTarget); } }}
          className={`ui-card flex cursor-pointer flex-col gap-1 border-l-4 p-4 text-sm ${BORDE_TONO[x.tono]} ${x.rector ? 'md:col-span-2 xl:col-span-3' : ''}`}>
          <span className="ui-label flex flex-wrap items-center gap-2">{x.l} <Pastilla tono={x.tono}>{ETIQUETA_TONO[x.tono]}</Pastilla></span>
          <span className={`font-semibold tabular-nums ${x.rector ? 'text-3xl' : 'text-2xl'} ${x.neg ? 'text-brand-alert' : 'text-text-dark'}`}>{x.v}</span>
          <span className="text-xs text-text-muted">{x.c}</span>
          <span className="text-text-dark"><b>Lectura.</b> {x.lectura}</span>
          <span className="text-text-dark"><b>Qué hacer.</b> {x.accion}</span>
          <span className="mt-1 text-xs font-semibold text-primary print:hidden">{abierta?.id === x.id ? 'Ocultar el detalle ▴' : 'Ver de qué se compone ▾'}</span>
        </div>
        {actual && abierta.tras === x.id && <Detalle tarjeta={actual} onCerrar={() => setAbierta(null)} onIr={onIr} />}
        </Fragment>
      ))}
    </div>
  );
};

// Antigüedad de cartera o de cuentas por pagar: barra de reparto, leyenda y tabla con los 15 mayores.
const Edades = ({ lista, columna, nota }) => {
  const tramos = [0, 1, 2, 3].map((i) => lista.reduce((s, c) => s + c.b[i], 0)); const total = tramos.reduce((a, b) => a + b, 0);
  const mayores = lista.slice(0, 15); const resto = lista.slice(15); const delResto = [0, 1, 2, 3].map((i) => resto.reduce((s, c) => s + c.b[i], 0));
  const celda = (v, k) => <td key={k} className="ui-cell-num">{v > 0.5 ? plata(v) : ''}</td>;
  return (
    <>
      <div className="ui-card mb-3 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="font-semibold text-text-dark">Total {plata(total)}</h3><span className="text-xs text-text-muted">{lista.length} tercero(s)</span></div>
        <div className="my-2 flex h-3 overflow-hidden rounded-full bg-background-light" role="img" aria-label="Distribución por antigüedad">{tramos.map((v, i) => (v > 0 ? <span key={TRAMOS[i]} className={COLOR_TRAMO[i]} style={{ width: `${(v / total) * 100}%` }} /> : null))}</div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">{tramos.map((v, i) => <span key={TRAMOS[i]}><i className={`mr-1 inline-block h-2 w-2 rounded-sm ${COLOR_TRAMO[i]}`} />{TRAMOS[i]}: {plata(v)} ({total ? Math.round((v / total) * 100) : 0} %)</span>)}</div>
        <p className="mt-2 text-xs text-text-muted">{nota}</p>
      </div>
      <Tabla cab={[columna, ...TRAMOS, 'Total']} num={[1, 2, 3, 4, 5]}>
        {mayores.map((c) => <tr key={c.cliente || c.proveedor}><td>{c.cliente || c.proveedor}</td>{c.b.map(celda)}<td className="ui-cell-num">{plata(c.total)}</td></tr>)}
        {resto.length > 0 && <tr><td>Otros {resto.length}</td>{delResto.map(celda)}<td className="ui-cell-num">{plata(delResto.reduce((a, b) => a + b, 0))}</td></tr>}
        <tr className="bg-background-light"><td className="ui-cell-strong">Total</td>{tramos.map((v, i) => <td key={i} className="ui-cell-num ui-cell-strong">{plata(v)}</td>)}<td className="ui-cell-num ui-cell-strong">{plata(total)}</td></tr>
      </Tabla>
    </>
  );
};

const Mercado = ({ D, P }) => {
  const M = D.mercado; const S = M.serie; const V = M.vendedores;
  const total = V.reduce((s, v) => s + v.venta, 0);
  const sinComision = V.filter((v) => v.id && v.venta > 0 && !v.comision && v.vendedor !== V[0]?.vendedor);
  const sumaV = (k) => V.reduce((s, v) => s + v[k], 0);
  const nombres = (lista) => lista.map((x) => ({ nombre: x.cliente, v: x.v }));
  return (
    <>
      <p className="ui-card mb-3 p-3 text-xs text-text-muted">El registro de eventos arranca en {P.arrTxt}. En los primeros meses casi todo cliente aparece como nuevo porque no hay historia anterior, y no hay base para comparar contra el mismo mes del año pasado: el crecimiento se mide mes contra mes y trimestre contra trimestre.</p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4" data-testid="cierre-kpis-mercado">
        {indicadoresMercado(D, P).map((x) => (
          <div key={x.l} className="ui-card flex flex-col gap-1 p-4 text-sm">
            <span className="ui-label">{x.l}</span>
            <div className="flex gap-6">
              <div><span className="block text-[11px] text-text-muted">{P.Mes}</span><span className={`text-xl font-semibold tabular-nums ${x.neg ? 'text-brand-alert' : 'text-text-dark'}`}>{x.m}</span></div>
              <div><span className="block text-[11px] text-text-muted">Año fiscal</span><span className={`text-xl font-semibold tabular-nums ${x.a === null ? 'text-text-muted' : 'text-text-dark'}`}>{x.a === null ? 'no aplica' : x.a}</span></div>
            </div>
            <span className="text-xs text-text-muted">{x.c}</span>
            <span className="text-text-dark">{x.x}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-2">
        <div className="ui-card p-4">
          <h3 className="font-semibold text-text-dark">Venta por mes: clientes recurrentes y nuevos</h3>
          <p className="mb-2 text-xs text-text-muted">Últimos 12 meses por fecha de evento. Pasa el cursor sobre una barra para ver el detalle.</p>
          <Leyenda nombres={['Clientes recurrentes', 'Clientes nuevos']} />
          <VentaPorMes serie={S} arranque={P.arranque} />
          <details className="mt-2 text-sm"><summary className="cursor-pointer text-xs font-semibold text-primary">Ver como tabla</summary>
            <div className="mt-2"><Tabla cab={['Mes', 'Eventos', 'Clientes', 'Nuevos', 'Venta recurrentes', 'Venta nuevos', 'Venta', 'Ticket promedio', 'Mediana']} num={[1, 2, 3, 4, 5, 6, 7, 8]}>
              {S.map((s) => <tr key={s.mes}><td>{mesCorto(s.mes)}{P.arranque.includes(s.mes) ? ' *' : ''}</td><td className="ui-cell-num">{s.eventos}</td><td className="ui-cell-num">{s.clientes}</td><td className="ui-cell-num">{s.nuevos}</td><td className="ui-cell-num">{plata(s.ventaRecurrentes)}</td><td className="ui-cell-num">{plata(s.ventaNuevos)}</td><td className="ui-cell-num">{plata(s.venta)}</td><td className="ui-cell-num">{plata(s.ticket)}</td><td className="ui-cell-num">{plata(s.ticketMediana)}</td></tr>)}
            </Tabla></div>
          </details>
        </div>
        <div className="ui-card p-4">
          <h3 className="font-semibold text-text-dark">Concentración de la venta del año fiscal</h3>
          <p className="mb-2 text-xs text-text-muted">Los 10 mayores clientes de {P.fiscalRango} ({plata(M.concVenta.total)} en total). {M.concVenta.n80} de {M.concVenta.clientes} clientes hacen el 80 % de la venta.</p>
          <Participacion items={nombres(M.concVenta.top)} total={M.concVenta.total} />
        </div>
      </div>
      <h3 className="mt-6 font-semibold text-text-dark">Evolución mensual</h3>
      <p className="mb-3 text-xs text-text-muted">Cada indicador por mes de evento. Los primeros meses del registro van punteados: es el arranque y no son comparables. Pasa el cursor para ver cada mes.</p>
      <Evolucion serie={S} arranque={P.arranque} P={P} />
      <h3 className="mt-6 font-semibold text-text-dark">Venta por vendedor · año fiscal {P.fiscalRango}</h3>
      <p className="mb-3 text-xs text-text-muted">Vendedor asignado a cada evento. Comisión: lo registrado en la cuenta 5205 a nombre del vendedor en el mismo periodo.</p>
      {V.length > 0 && (
        <div className="ui-card mb-3 p-4">
          <div className="max-w-3xl"><Participacion items={V.map((v) => ({ nombre: v.vendedor, v: v.venta }))} total={total} etiqueta="Participación en la venta por vendedor" alto={30} margen={210} largo={28} /></div>
          <p className="mt-2 text-xs text-text-muted">{V[0].vendedor} origina el {Math.round((V[0].venta / total) * 100)} % de la venta del año fiscal: el comercial depende de una sola persona. {sinComision.length > 0 && `${sinComision.map((v) => v.vendedor).join(' y ')}${sinComision.length > 1 ? ' vendieron ' : ' vendió '}${plata(sinComision.reduce((s, v) => s + v.venta, 0))} sin comisión registrada en la 5205: confirmar si está pactada y falta registrarla, o si no aplica.`}</p>
        </div>
      )}
      <Tabla cab={['Vendedor', 'Venta', 'Eventos', 'Clientes', 'Ticket', P.Mc, P.Ac, 'Comisión']} num={[1, 2, 3, 4, 5, 6, 7]}>
        {V.map((v) => <tr key={v.id || 'directa'}><td>{v.vendedor}</td><td className="ui-cell-num">{plata(v.venta)}</td><td className="ui-cell-num">{v.eventos}</td><td className="ui-cell-num">{v.clientes}</td><td className="ui-cell-num">{plata(v.ticket)}</td><td className="ui-cell-num">{plata(v.delMes)}</td><td className="ui-cell-num">{plata(v.delAnterior)}</td><td className="ui-cell-num">{v.comision ? `${plata(v.comision)} · ${decimal(v.pctComision)} %` : '—'}</td></tr>)}
        <tr className="bg-background-light"><td className="ui-cell-strong">Total</td><td className="ui-cell-num ui-cell-strong">{plata(total)}</td><td className="ui-cell-num ui-cell-strong">{sumaV('eventos')}</td><td /><td /><td className="ui-cell-num ui-cell-strong">{plata(sumaV('delMes'))}</td><td className="ui-cell-num ui-cell-strong">{plata(sumaV('delAnterior'))}</td><td className="ui-cell-num ui-cell-strong">{plata(sumaV('comision'))}</td></tr>
      </Tabla>
      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-2">
        <div className="ui-card p-4">
          <h3 className="font-semibold text-text-dark">Concentración de la cartera al {P.corte}</h3>
          <p className="mb-2 text-xs text-text-muted">Los 5 mayores deudores sobre {plata(M.concCartera.total)} de cartera en {M.concCartera.clientes} clientes.</p>
          <Participacion items={nombres(M.concCartera.top)} total={M.concCartera.total} />
        </div>
        <div className="ui-card p-4">
          <h3 className="font-semibold text-text-dark">Clientes que dejaron de comprar</h3>
          <p className="mb-2 text-xs text-text-muted">Compraban con regularidad (3 meses o más) y llevan más del doble de su intervalo habitual sin evento.</p>
          {M.riesgo.length === 0 && <p className="text-xs text-text-muted">Ningún cliente habitual lleva más del doble de su intervalo sin comprar.</p>}
          <div className="space-y-2 text-sm text-text-dark">{M.riesgo.map((r) => <div key={r.cliente}><b>{r.cliente}</b>: {r.eventos} eventos, compraba cada {r.intervaloTipico} días y lleva {r.diasSin} sin evento (el último el {fecha(r.ultimo)}). Vendió {plata(r.venta12)} en 12 meses. <span className="text-text-muted">Contactarlo antes de que se pierda.</span></div>)}</div>
        </div>
      </div>
    </>
  );
};

const Conciliacion = ({ D, P }) => (
  <>
    <Tabla cab={['Cuenta', `Libros al ${P.corte}`, 'Extracto cargado', 'Movimiento según banco', 'Según libros', 'Diferencia', 'Explicada por partidas sin conciliar', 'Sin explicar', 'Estado']} num={[1, 3, 4, 5, 6, 7]}>
      {D.conciliacion.map((c) => (!c.extracto ? (
        <tr key={c.cuenta}><td>{c.nombre}</td><td className="ui-cell-num">{plata(c.libros)}</td><td colSpan="6" className="text-xs">{c.cuenta === '111005' ? 'Nequi no entrega extracto: el saldo lo declara la responsable en cada solicitud de reembolso de caja menor.' : 'Efectivo físico: se comprueba con arqueo, no con extracto.'}</td><td><Pastilla tono="ne">{c.cuenta === '1105' ? 'efectivo · no se concilia' : 'sin extracto'}</Pastilla></td></tr>
      ) : (
        <tr key={c.cuenta}><td>{c.nombre}</td><td className="ui-cell-num">{plata(c.libros)}</td><td>{fecha(c.desde)} al {fecha(c.hasta || c.extracto)}<br /><span className="text-xs text-text-muted">{c.pendientes} movimientos sin conciliar</span></td><td className="ui-cell-num">{plata(c.bancoMov)}</td><td className="ui-cell-num">{plata(c.librosMov)}</td><td className="ui-cell-num">{plata(c.difMov)}</td><td className="ui-cell-num">{plata(c.explicado)}</td><td className={`ui-cell-num ui-cell-strong ${Math.abs(c.residuo) > 1 ? 'text-brand-alert' : ''}`}>{plata(c.residuo)}</td>
          <td>{!c.diasSinExtracto ? <Pastilla tono="ok">extracto al corte</Pastilla> : <Pastilla tono={c.diasSinExtracto > 30 ? 'no' : 'al'}>{`${c.diasSinExtracto} días sin extracto`}</Pastilla>}</td></tr>
      )))}
    </Tabla>
    <p className="mt-2 text-xs text-text-muted">Se compara el MOVIMIENTO del periodo de cada extracto, no el saldo: el saldo arrastra la apertura, que ya está en duda. Lo que está sólo en el banco (movimientos pendientes) menos lo que está sólo en libros (documentos sin conciliar) explica parte de la diferencia; el resto queda «sin explicar» y hay que buscarlo movimiento a movimiento: suele ser un documento conciliado contra un movimiento por un monto distinto, o un movimiento conciliado con un documento de otra cuenta. Caja / Efectivo físico tiene {plata(D.conciliacion.find((c) => c.cuenta === '1105')?.libros)} en libros: parte son cobros que entraron a cuentas personales y quedaron en Caja general (mesa de trabajo, TK-07).</p>
  </>
);

const METODO = [
  ['Fuente.', 'Asientos vigentes de la plataforma (los documentos anulados no cuentan). Mismo motor que usan las pantallas: un solo cálculo, una sola cifra.'],
  ['Disponible.', 'Caja y bancos del negocio (sin las cuentas personales) menos dinero de terceros en custodia (2815), garantías por devolver (2430) y cuentas por pagar (2335). El impuesto recaudado está incluido, no restado.'],
  ['Salida fija.', 'Promedio de los últimos seis meses completos de administración (5105, 5145, 5305) más lo pagado al dueño desde cuentas del negocio. Un mes es completo cuando aparecen todos los gastos fijos que el sistema aprendió de la historia (presentes en al menos el 75 % de su periodo activo); los incompletos no entran al promedio.'],
  ['Autonomía requerida.', 'Días de cartera ÷ 30, más el déficit del trimestre valle (nov–ene) del año fiscal anterior cuando sus tres meses están completos. Si ese trimestre no está completo, la requerida cuenta sólo la cartera.'],
  ['Estado de resultados.', 'Una línea con evento vivo toma la fecha del evento; sin evento conserva la suya. Las órdenes anuladas no cuentan.'],
  ['Aging.', 'CxC: saldo de 1305 por evento, edad desde su primera factura. CxP: saldo de 2335 por proveedor; los pagos cancelan las facturas más viejas primero.']
];

const Informe = ({ D, onIr }) => {
  const P = useMemo(() => textos(D), [D]);
  const cond = useMemo(() => condiciones(D, P), [D, P]);
  const tarjetas = useMemo(() => indicadores(D, P), [D, P]);
  const faltan = cond.filter((x) => x.e === 'no');
  const A = D.autonomia; const completo = A.sepEstado === 'completo';
  const er = [D.er.mes, D.er.anterior, D.er.acumulado];
  const filaEr = (etiqueta, de, fuerte) => <tr key={etiqueta} className={fuerte ? 'bg-background-light' : ''}><td className={fuerte ? 'ui-cell-strong' : ''}>{etiqueta}</td>{er.map((x, i) => <td key={i} className={`ui-cell-num ${fuerte ? 'ui-cell-strong' : ''}`}>{de(x)}</td>)}</tr>;
  const V = D.verificacion; const cuadran = V.filter((v) => v.ok).length;
  const sinExplicar = D.conciliacion.filter((c) => c.residuo).reduce((s, c) => s + Math.abs(c.residuo), 0);
  return (
    <div data-testid="cierre-informe">
      <header className="ui-card p-5">
        <p className="ui-label">Sun Partners Global Logistic S.A.S. · EventSuite</p>
        <div className="mt-1 flex flex-wrap items-center gap-3"><h1 className="text-2xl font-semibold text-text-dark">Cierre de {P.mes} {P.anio}</h1><StatusBadge tone={faltan.length ? 'warn' : 'ok'}>{faltan.length ? 'PRELIMINAR' : 'DEFINITIVO'}</StatusBadge></div>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm md:grid-cols-3 xl:grid-cols-6">
          {[['Periodo', `${P.iniF} al ${P.corteF}`], ['Año fiscal', P.fiscalNombre], ['Corte de saldos', P.corteF], ['Datos leídos de la plataforma', D.generado], ['Informe generado', D.generado], ['Versión de la plataforma', 'EventSuite']].map(([dt, dd]) => <div key={dt}><dt className="text-[11px] text-text-muted">{dt}</dt><dd className="font-medium text-text-dark">{dd}</dd></div>)}
        </dl>
      </header>
      <nav aria-label="Apartados del informe" className="mt-3 flex flex-wrap gap-2 print:hidden">{APARTADOS.map(([id, nombre]) => <a key={id} href={`#cierre-${id}`} className="ui-btn ui-btn-secondary">{nombre}</a>)}</nav>

      <Seccion id="estado" antetitulo="Semáforos y alertas" titulo={`¿Se puede cerrar ${P.mes}?`} nota="Cada condición se comprueba sobre los datos. Mientras alguna esté en rojo, las cifras de este informe pueden cambiar y el cierre se presenta como preliminar.">
        <div className="ui-card mb-3 p-4 text-sm text-text-dark">
          {faltan.length ? (
            <>
              <p><b>Cierre preliminar.</b> Faltan {faltan.length} de {cond.length} condiciones para declarar el cierre de {P.mes}: {faltan.map((x) => x.c.toLowerCase()).join('; ')}.</p>
              <p className="mt-1 text-xs text-text-muted">Las cifras de abajo son las del {P.corte} tal como están hoy en la plataforma. El resultado del mes está sobrestimado mientras falten los gastos fijos, y los saldos bancarios no están comprobados contra el banco desde agosto.</p>
            </>
          ) : <p><b>{P.Mes} se puede cerrar.</b> Todas las condiciones se cumplen.</p>}
        </div>
        <Tabla cab={['Estado', 'Condición', 'Lo que muestran los datos', 'Qué hacer', 'Quién']} testid="cierre-condiciones">
          {cond.map((x) => <tr key={x.c}><td><Pastilla tono={x.e}>{ETIQUETA_CONDICION[x.e]}</Pastilla></td><td className="ui-cell-strong">{x.c}</td><td>{x.ev}</td><td>{x.q}{x.e !== 'ok' && <> <Ir destino={x.ir} onIr={onIr} /></>}</td><td className="text-xs">{x.rol}</td></tr>)}
        </Tabla>
      </Seccion>

      <Seccion id="indicadores" antetitulo="Indicadores operativos" titulo="¿Cuánto tiempo puede operar el negocio, y qué lo mueve?" nota="El indicador rector es la autonomía de caja. Los demás explican por qué se mueve. Cada uno trae su periodo, la comparación con el mes anterior y qué hacer.">
        <Indicadores tarjetas={tarjetas} onIr={onIr} />
      </Seccion>

      <Seccion id="mercado" antetitulo="Comportamiento del mercado" titulo="¿Quién compra, cuánto y qué tan concentrado?" nota={<>Cada indicador muestra {P.mes} y el acumulado del año fiscal ({P.fiscalRango}). Venta por mes del evento, igual que el estado de resultados. Un cliente es <b>nuevo</b> el mes de su primer evento registrado y <b>recurrente</b> desde el segundo.</>}>
        <Mercado D={D} P={P} />
      </Seccion>

      <Seccion id="resultados" antetitulo="Estado de resultados" titulo={`Resultado de ${P.mes} por fecha de evento`} nota="El ingreso y su costo directo caen en el mes en que se prestó el servicio; la administración y lo financiero, en el mes en que se registraron. Año fiscal: noviembre a octubre.">
        <p className="ui-card mb-3 p-3 text-xs text-text-muted">{completo ? `${P.Mes} tiene todos sus gastos fijos registrados.` : `${P.Mes} es preliminar: le faltan ${A.sepFaltan.length} gastos fijos (unos ${plata(A.sepFaltante)}), así que la administración y el resultado del mes están incompletos.`}</p>
        <Tabla cab={['Concepto', `${P.Mes}${completo ? '' : ' (preliminar)'}`, P.Ant, `Acumulado fiscal ${P.fiscalCorto}`]} num={[1, 2, 3]} testid="cierre-resultados">
          {filaEr('Ingreso por servicios', (x) => plata(x.ingreso))}
          {filaEr('− Costo directo de eventos', (x) => plata(x.costo))}
          {filaEr('Contribución', (x) => plata(x.contribucion), true)}
          {filaEr('Margen de contribución', (x) => `${decimal(x.margen)} %`)}
          {filaEr('− Administración y mantenimiento', (x) => plata(x.administracion))}
          {filaEr('− Comisiones de ventas', (x) => plata(x.comisiones))}
          {filaEr('± Financiero', (x) => plata(x.financiero))}
          {filaEr('Resultado', (x) => plata(x.resultado), true)}
        </Tabla>
      </Seccion>

      <Seccion id="cxc" antetitulo="Aging de cartera" titulo={`Lo que los clientes deben al ${P.corte}`} nota="Antigüedad contada desde la primera factura de cada evento. Lo que más tiempo lleva es lo más difícil de cobrar y lo que más pesa en la autonomía.">
        <Edades lista={D.cxc.clientes} columna="Cliente" nota={`Además: ${plata(D.cxc.aFavor)} en saldos a favor de clientes (bonos y sobrepagos, se descuentan de la cartera en el saldo de la cuenta ${plata(D.cxc.saldo1305)}) y ${plata(D.cxc.reembolsables)} en gastos reembolsables por cobrar.`} />
      </Seccion>
      <Seccion id="cxp" antetitulo="Aging de cuentas por pagar" titulo={`Lo que se debe a proveedores al ${P.corte}`} nota="Antigüedad por factura: los pagos de cada proveedor cancelan primero sus facturas más viejas.">
        <Edades lista={D.cxp.proveedores} columna="Proveedor" nota={`Además: ${plata(D.cxp.anticipos)} pagados de más o por adelantado a proveedores, que se descuentan en el saldo de la cuenta (${plata(D.cxp.saldo2335)}).`} />
      </Seccion>

      <Seccion id="bancos" antetitulo="Conciliación bancaria" titulo="¿Lo que dice la plataforma está comprobado contra el banco?" nota={`Saldo en libros al ${P.corte} frente al último extracto cargado de cada cuenta, y lo que falta por conciliar.`}>
        <Conciliacion D={D} P={P} />
      </Seccion>

      <Seccion id="metodo" antetitulo="Anexo" titulo="Cómo se calculó">
        <div className="ui-card mt-3 space-y-2 p-4 text-xs text-text-muted">{METODO.map(([t, texto]) => <p key={t}><b>{t}</b> {texto}</p>)}</div>
      </Seccion>

      <Seccion id="verificacion" antetitulo="Anexo" titulo="Verificación de consistencia" nota="Cada cifra del informe contra un camino independiente sobre los mismos datos. Las identidades se comprueban al peso.">
        <div className="ui-card p-4 text-sm text-text-dark">
          <p><b>{cuadran} de {V.length} comprobaciones cuadran.</b>{cuadran < V.length && ` Fallan: ${V.filter((v) => !v.ok).map((v) => v.que).join('; ')}.`}</p>
          <p className="mt-1 text-xs text-text-muted">Cuadrar no es lo mismo que estar bien: la conciliación bancaria deja {plata(sinExplicar)} sin explicar entre las cuentas{completo ? '' : `, y ${P.mes} sigue incompleto`}. Mientras haya diferencias sin explicar, el cierre se mantiene preliminar.</p>
        </div>
        <details className="mt-2 text-sm"><summary className="cursor-pointer text-xs font-semibold text-primary">Ver todas las comprobaciones</summary>
          <div className="mt-2"><Tabla cab={['Estado', 'Apartado', 'Comprobación', 'Informe', 'Camino independiente']} num={[3, 4]}>
            {V.map((v) => <tr key={v.que}><td><Pastilla tono={v.ok ? 'ok' : 'no'}>{v.ok ? 'cuadra' : 'falla'}</Pastilla></td><td>{v.sec}</td><td>{v.que}</td><td className="ui-cell-num">{plata(v.a)}</td><td className="ui-cell-num">{plata(v.b)}</td></tr>)}
          </Tabla></div>
        </details>
      </Seccion>
      <footer className="mt-6 text-xs text-text-muted">Informe generado desde los asientos de EventSuite. Preliminar: no reemplaza el cierre contable del revisor. Generado el {D.generado.slice(0, 10)} a las {D.generado.slice(11)}.</footer>
    </div>
  );
};

const CierreMes = ({ onIr }) => {
  const [mes, setMes] = useState('');
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let vigente = true;
    axios.get('/api/tesoreria/informes/cierre-mes', { params: mes ? { mes } : {} })
      .then((r) => { if (vigente) { setDatos(r.data); setError(''); } })
      .catch((e) => { if (vigente) setError(e.response?.data?.error || 'No se pudo calcular el cierre.'); });
    return () => { vigente = false; };
  }, [mes]);
  if (error) return <p className="ui-card p-4 text-sm text-brand-alert">{error}</p>;
  if (!datos) return <p className="text-sm text-text-muted">Leyendo los datos…</p>;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3 print:hidden">
        <label className="inline-flex items-center gap-2 text-sm text-text-muted">Mes del cierre
          <select className="ui-input w-auto" value={datos.mes} onChange={(e) => setMes(e.target.value)} data-testid="cierre-mes-select">
            {datos.mesesDisponibles.map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
          </select>
        </label>
        <button type="button" className="ui-btn ui-btn-secondary ml-auto" onClick={() => window.print()}>Imprimir / PDF</button>
      </div>
      <Informe D={datos} onIr={onIr} />
    </>
  );
};

export default CierreMes;
