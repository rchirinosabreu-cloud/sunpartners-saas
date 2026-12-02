import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import Dialog from '../ui/Dialog';
import { BRAND } from '../../lib/brand';
import { dinero, fechaCorta, hoyColombia } from './formato';

// El extracto de cuenta de un tercero como lo muestra Qoda: saldos por concepto, neto y un renglón por documento.
const CONCEPTOS = [['cxc', 'CxC (te debe)', false], ['reembolsable', 'Reembolsable (te debe)', false], ['anticipos', 'Anticipos (te debe)', false], ['cxp', 'CxP (le debes)', true], ['garantias', 'Garantías (le debes)', true], ['custodia', 'Custodia (le debes)', true]];
const rojo = (si) => (si ? 'text-brand-alert' : 'text-text-dark');

const Ficha = ({ titulo, valor, enRojo, destacada }) => (
  <div className={`rounded-lg border px-3 py-2 ${destacada ? 'border-primary bg-background-light' : 'border-border-color'}`}>
    <p className="ui-label">{titulo}</p><p className={`font-semibold tabular-nums ${rojo(enRojo)}`}>{valor}</p>
  </div>
);

const calcular = (movimientos, desde, hasta) => {
  let arrastre = 0;
  for (const m of movimientos) if (desde && m.fecha < desde) arrastre += m.debito - m.credito;
  let saldo = arrastre;
  const filas = movimientos.filter((m) => !(desde && m.fecha < desde) && !(hasta && m.fecha > hasta)).map((m) => { saldo += m.debito - m.credito; return { ...m, neto: m.debito - m.credito, saldo }; });
  return { arrastre, filas, saldoFinal: saldo };
};

const documento = (m) => `${m.tipo}${m.ref ? ` ${m.ref}` : ''}`;
const detalle = (m) => `${m.grupo}${m.detalle ? ` · ${m.detalle}` : ''}`;
const escapar = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const exportarPdf = (datos, desde, hasta, avisar) => {
  const c = calcular(datos.movimientos, desde, hasta);
  const w = window.open('', '_blank', 'width=900,height=1000');
  if (!w) { avisar('Permite las ventanas emergentes para exportar el PDF'); return; }
  const neg = (v) => (v < -0.01 ? ' neg' : '');
  const rango = desde || hasta ? `Periodo: ${desde ? fechaCorta(desde) : 'inicio'} — ${hasta ? fechaCorta(hasta) : 'hoy'}` : 'Histórico completo';
  let filas = desde ? `<tr class="tot"><td colspan="5">Saldo inicial (${fechaCorta(desde)})</td><td class="num${neg(c.arrastre)}">${dinero(c.arrastre)}</td></tr>` : '';
  for (const m of c.filas) filas += `<tr><td>${fechaCorta(m.fecha)}</td><td>${escapar(documento(m))}</td><td class="det">${escapar(detalle(m))}</td><td class="num">${m.neto > 0.01 ? dinero(m.neto) : '—'}</td><td class="num">${m.neto < -0.01 ? dinero(-m.neto) : '—'}</td><td class="num${neg(m.saldo)}">${dinero(m.saldo)}</td></tr>`;
  if (!c.filas.length) filas += '<tr><td colspan="6" style="text-align:center">Sin movimientos en el rango.</td></tr>';
  filas += `<tr class="tot"><td colspan="5">Saldo final${hasta ? ` (${fechaCorta(hasta)})` : ''}</td><td class="num${neg(c.saldoFinal)}">${dinero(c.saldoFinal)}</td></tr>`;
  const css = `body{font-family:Urbanist,-apple-system,'Segoe UI',sans-serif;color:${BRAND.text};margin:0;padding:30px;font-size:12.5px}.head{border-bottom:2px solid ${BRAND.primary};padding-bottom:8px;margin-bottom:6px}.head h1{margin:0;font-size:17px;color:${BRAND.primary}}.terc{font-size:14px;font-weight:600;margin-top:3px}.meta{font-size:11px;color:${BRAND.muted};margin:2px 0 14px}.meta span{margin-right:16px}.neto{font-size:12px;margin:0 0 14px}table{border-collapse:collapse;width:100%;font-size:11.5px}th,td{border:1px solid ${BRAND.line};padding:4px 8px;text-align:left;vertical-align:top}th{background:${BRAND.soft};font-weight:600}.num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}td.det{font-size:11px;color:${BRAND.muted}}tr.tot td{background:${BRAND.soft};font-weight:700}td.neg{color:${BRAND.accent}}@page{margin:1.3cm}`;
  const nit = datos.tercero.nit_id || datos.tercero.nitTesoreria;
  w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Extracto — ${escapar(datos.tercero.razon_social)}</title><style>${css}</style></head><body><div class="head"><h1>EventSuite — Extracto de cuenta</h1><div class="terc">${escapar(datos.tercero.razon_social)}${nit ? ` · ${escapar(nit)}` : ''}</div></div><div class="meta"><span>${rango}</span><span>Generado: ${fechaCorta(hoyColombia())}</span></div><div class="neto">Posición neta actual: <strong>${datos.neto >= 0 ? 'te debe' : 'le debes'} ${dinero(Math.abs(datos.neto))}</strong></div><table><thead><tr><th>Fecha</th><th>Documento</th><th>Detalle</th><th class="num">Débito</th><th class="num">Crédito</th><th class="num">Saldo</th></tr></thead><tbody>${filas}</tbody></table></body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 250);
};

const ExtractoTercero = ({ terceroId, onClose }) => {
  const [datos, setDatos] = useState(null);
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [aviso, setAviso] = useState('');
  useEffect(() => {
    axios.get(`/api/tesoreria/terceros/${terceroId}/extracto`, { withCredentials: true }).then((r) => setDatos(r.data)).catch(() => setDatos({ tercero: {}, movimientos: [], saldos: {}, neto: 0 }));
  }, [terceroId]);
  const c = useMemo(() => (datos ? calcular(datos.movimientos, desde, hasta) : null), [datos, desde, hasta]);
  return (
    <Dialog onClose={onClose} title={datos ? `Extracto de cuenta — ${datos.tercero.razon_social || ''}` : 'Cargando…'} icon="description" size="xl">
      {!datos && <p className="ui-table-empty">Cargando…</p>}
      {datos && (
        <div data-testid="tes-extracto">
          <div className="mb-3 flex flex-wrap gap-2">
            {CONCEPTOS.filter(([clave]) => Math.abs(datos.saldos[clave] || 0) > 0.01).map(([clave, titulo, invierte]) => <Ficha key={clave} titulo={titulo} valor={dinero(datos.saldos[clave])} enRojo={invierte ? datos.saldos[clave] > 0.01 : datos.saldos[clave] < -0.01} />)}
            <Ficha destacada titulo={datos.neto >= 0 ? 'NETO — te debe' : 'NETO — le debes'} valor={dinero(Math.abs(datos.neto))} enRojo={datos.neto < -0.01} />
          </div>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <label htmlFor="ext-desde" className="text-text-muted">Desde</label><input id="ext-desde" type="date" className="ui-input w-auto" title="Desde" value={desde} onChange={(e) => setDesde(e.target.value)} />
            <label htmlFor="ext-hasta" className="text-text-muted">Hasta</label><input id="ext-hasta" type="date" className="ui-input w-auto" title="Hasta" value={hasta} onChange={(e) => setHasta(e.target.value)} />
            {aviso && <span role="alert" className="text-sm font-semibold text-brand-alert">{aviso}</span>}
            <button type="button" className="ui-btn ui-btn-secondary ml-auto" onClick={() => exportarPdf(datos, desde, hasta, setAviso)}><span className="material-symbols-outlined text-[18px]">print</span>Exportar PDF</button>
          </div>
          {(desde || hasta) && (
            <div className="mb-3 flex flex-wrap gap-2">
              <Ficha titulo={`Saldo inicial${desde ? ` (${fechaCorta(desde)})` : ' (inicio)'}`} valor={dinero(c.arrastre)} enRojo={c.arrastre < -0.01} />
              <Ficha titulo={`Saldo final${hasta ? ` (${fechaCorta(hasta)})` : ''}`} valor={dinero(c.saldoFinal)} enRojo={c.saldoFinal < -0.01} />
            </div>
          )}
          <div className="ui-table-wrap">
            <table className="ui-table ui-table-dense">
              <thead><tr><th>Fecha</th><th>Documento</th><th>Detalle</th><th className="ui-cell-num">Débito</th><th className="ui-cell-num">Crédito</th><th className="ui-cell-num">Saldo</th></tr></thead>
              <tbody>
                <tr><td colSpan="5" className="ui-cell-strong">Saldo final</td><td className={`ui-cell-num font-semibold ${rojo(c.saldoFinal < -0.01)}`}>{dinero(c.saldoFinal)}</td></tr>
                {c.filas.length === 0 && <tr><td colSpan="6" className="ui-table-empty">Sin movimientos en el rango.</td></tr>}
                {[...c.filas].reverse().map((m) => (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap">{fechaCorta(m.fecha)}</td><td className="whitespace-nowrap">{documento(m)}</td><td className="ui-cell-muted">{detalle(m)}</td>
                    <td className="ui-cell-num">{m.neto > 0.01 ? dinero(m.neto) : '—'}</td><td className="ui-cell-num">{m.neto < -0.01 ? dinero(-m.neto) : '—'}</td>
                    <td className={`ui-cell-num font-semibold ${rojo(m.saldo < -0.01)}`}>{dinero(m.saldo)}</td>
                  </tr>
                ))}
                {desde && <tr><td colSpan="5" className="ui-cell-strong">Saldo inicial ({fechaCorta(desde)})</td><td className={`ui-cell-num font-semibold ${rojo(c.arrastre < -0.01)}`}>{dinero(c.arrastre)}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Dialog>
  );
};

export default ExtractoTercero;
