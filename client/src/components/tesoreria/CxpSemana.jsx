import { useEffect, useState } from 'react';
import axios from 'axios';
import { dinero, fechaCorta } from './formato';

const api = (url) => axios.get(`/api/tesoreria/${url}`, { withCredentials: true }).then((r) => r.data);
const Kpi = ({ titulo, valor }) => (
  <div className="ui-card px-3 py-2"><p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">{titulo}</p><p className="text-base font-semibold text-text-dark">{valor}</p></div>
);
const EnlaceSS = ({ o, onEvento, children }) => (
  <button type="button" className="font-semibold text-primary underline" onClick={(e) => { e.stopPropagation(); onEvento?.(o.quotationId); }}>{children || `SS ${o.ss}`}</button>
);
const Marca = ({ children, titulo }) => <span className="ui-badge ui-badge-warn ml-1" title={titulo}>{children}</span>;
const pesos = (n) => (n > 0.01 ? dinero(n) : '—');

const Tablas = ({ bloques, onDocumento, onEvento }) => bloques.map((b) => (
  <div key={b.terceroId} className="mb-4">
    <p className="border-l-4 border-primary bg-background-light px-3 py-2 text-sm font-bold text-text-dark">{b.nombre}</p>
    <div className="ui-table-wrap">
      <table className="ui-table ui-table-dense">
        <thead><tr><th>Fecha</th><th className="text-center">Concepto</th><th className="text-center">SS</th><th className="ui-cell-num">Valor</th><th className="ui-cell-num">Pagado</th><th className="ui-cell-num">Saldo</th></tr></thead>
        <tbody>
          {b.cargos.map((c) => (
            <tr key={c.documentoId} className="cursor-pointer" onClick={() => onDocumento?.({ id: c.documentoId })}>
              <td className="whitespace-nowrap">{c.fecha}</td>
              <td><span title={c.concepto}>{c.concepto}</span>{c.marca && <Marca>{c.marca}</Marca>}{c.tarde && <Marca>registrada después</Marca>}</td>
              <td className="whitespace-nowrap text-center">{c.quotationId ? <EnlaceSS o={c} onEvento={onEvento}>{c.ss}</EnlaceSS> : <Marca titulo={c.clase}>{c.ss}</Marca>}</td>
              <td className="ui-cell-num">{dinero(c.valor)}</td><td className="ui-cell-num">{pesos(c.pagado)}</td><td className="ui-cell-num">{pesos(c.saldo)}</td>
            </tr>
          ))}
          <tr className="bg-background-light"><td colSpan={3} className="ui-cell-strong">Total · {b.cargos.length} cargo(s)</td><td className="ui-cell-num ui-cell-strong">{dinero(b.valor)}</td><td className="ui-cell-num ui-cell-strong">{pesos(b.pagado)}</td><td className="ui-cell-num ui-cell-strong">{dinero(b.saldo)}</td></tr>
        </tbody>
      </table>
    </div>
  </div>
));

// CxP logísticos de la semana como en Qoda: lo de los eventos y gastos de la semana y lo que sigue pendiente de antes.
const CxpSemana = ({ onDocumento, onEvento }) => {
  const [semana, setSemana] = useState('');
  const [desde, setDesde] = useState('');
  const [datos, setDatos] = useState(null);
  useEffect(() => {
    const q = new URLSearchParams({ ...(semana ? { semana } : {}), ...(desde ? { desde } : {}) }).toString();
    api(`informes/cxp-semana${q ? `?${q}` : ''}`).then(setDatos);
  }, [semana, desde]);
  if (!datos) return <p className="ui-table-empty">Calculando…</p>;
  const lista = (eventos, extra) => eventos.map((o, i) => <span key={o.quotationId}>{i > 0 && ' · '}<EnlaceSS o={o} onEvento={onEvento} />{extra?.(o)}</span>);
  const desdeTexto = fechaCorta(datos.desde);
  return (
    <div data-testid="tes-semana">
      <div className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
        <div><label className="ui-field-label">Semana de operación</label>
          <select className="ui-input" value={datos.semana.iso} onChange={(e) => setSemana(e.target.value)} data-testid="tes-semana-select">
            {!datos.semanas.some((s) => s.value === datos.semana.iso) && <option value={datos.semana.iso} hidden>{datos.semana.iso}</option>}
            {datos.semanas.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select></div>
        <div><label className="ui-field-label">Pendientes desde</label><input type="date" className="ui-input" value={datos.desde} max={datos.semana.desde} onChange={(e) => setDesde(e.target.value)} /></div>
        <button type="button" className="ui-btn ui-btn-secondary ml-auto" onClick={() => window.print()}>Imprimir / PDF</button>
      </div>
      <h3 className="text-base font-bold text-text-dark">Cuentas por pagar registradas — Logísticos y Proveedores</h3>
      <p className="text-sm font-semibold text-primary">{datos.semana.enPalabras}</p>
      <p className="mb-4 text-xs text-text-muted">Corte: {datos.corte} · Pendientes de semanas anteriores desde el {desdeTexto} · Valores neteados por documento</p>
      {datos.abiertas.length > 0 && <p className="mb-3 rounded-lg border border-brand-alert bg-brand-alert/10 p-3 text-sm">La política exige que las SS de la semana estén <b>cerradas</b> —es decir, con todos sus costos de ejecución registrados— antes de liquidar. <b>{datos.abiertas.length} sin cerrar:</b> {lista(datos.abiertas, (o) => ` (${o.estado})`)}</p>}
      {datos.fechaMal.length > 0 && <p className="mb-3 rounded-lg border border-accent bg-accent/10 p-3 text-sm"><b>{datos.fechaMal.length} SS con la fecha de evento anterior a su solicitud.</b> Sus costos se ubicaron por la fecha de la factura para que no se queden por fuera; corrige la fecha del evento: {lista(datos.fechaMal, (o) => ` (${fechaCorta(o.fecha)})`)}</p>}
      {datos.sinCosto.length > 0 && <p className="mb-3 rounded-lg border border-accent bg-accent/10 p-3 text-sm"><b>{datos.sinCosto.length} evento(s) de la semana sin un solo costo registrado.</b> No entran a la liquidación mientras no se registren: {lista(datos.sinCosto)}</p>}
      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
        <Kpi titulo="Eventos de la semana" valor={datos.eventosSemana} /><Kpi titulo="Beneficiarios" valor={datos.beneficiarios} /><Kpi titulo="Cargos" valor={datos.cargos} />
        <Kpi titulo="Causado" valor={dinero(datos.causado)} /><Kpi titulo="Pagado" valor={dinero(datos.pagado)} /><Kpi titulo="Saldo de la semana" valor={dinero(datos.saldoSemana)} />
        <Kpi titulo="Pendiente anterior" valor={dinero(datos.pendienteAnterior)} /><Kpi titulo="Saldo por pagar" valor={dinero(datos.saldoPorPagar)} />
      </div>
      <h4 className="mb-2 text-sm font-bold text-text-dark">1 · Eventos y gastos de la semana</h4>
      {datos.seccion1.length ? <Tablas bloques={datos.seccion1} onDocumento={onDocumento} onEvento={onEvento} /> : <p className="ui-table-empty mb-4">Ningún costo de los eventos de esta semana ni gasto con fecha en ella.</p>}
      <h4 className="mb-2 mt-5 text-sm font-bold text-text-dark">2 · Pendiente de semanas anteriores · desde el {desdeTexto}</h4>
      {datos.seccion2.length ? <Tablas bloques={datos.seccion2} onDocumento={onDocumento} onEvento={onEvento} /> : <p className="ui-table-empty mb-4">Nada pendiente con fecha entre el {desdeTexto} y el inicio de la semana.</p>}
      <p className="mt-3 text-xs text-text-muted">La sección 1 trae todos los costos con cargo a un <b>evento de la semana</b>, sin importar cuándo se registró la factura, más los <b>gastos</b> con fecha de la semana, pagados o no. La sección 2 trae lo anterior a la semana, desde la fecha «desde», que <b>sigue con saldo</b>, para que lo que no se paga no quede en punto ciego: el costo de evento se ubica por la fecha del evento y el gasto por la suya. Sin evento, la columna SS dice la clase: <b>GA</b> administración, <b>GM</b> mantenimiento, <b>GC</b> comisiones de ventas, <b>RET</b> retiro del dueño, <b>CSE</b> costo sin evento. No entra nada pagado por <b>caja menor</b>, que tiene su propio informe{datos.fueraPorCajaMenor > 0 && ` (${datos.fueraPorCajaMenor} factura(s) del periodo quedaron fuera por eso)`}. Los valores están <b>neteados por documento</b>: un documento editado deja original, reversión y nuevo, y sumar sin netear cuenta dos veces lo corregido. Los pagos se atribuyen por la factura que el comprobante dice pagar, luego por su SS y, lo no atribuible, por antigüedad: un saldo parcial es el renglón más probable de estar mal repartido. Clic en una fila abre el documento; clic en la SS abre el evento.</p>
    </div>
  );
};

export default CxpSemana;
