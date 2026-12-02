import { useEffect, useState } from 'react';
import axios from 'axios';
import Conciliacion from './Conciliacion';
import { CuentasNegativo } from './Herramientas';
import { dinero, fechaCorta, formatoSS, hoyColombia } from './formato';
import { SiRegistra } from './permisos';

const api = (url) => axios.get(`/api/tesoreria/${url}`, { withCredentials: true }).then((r) => r.data);
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const MAS = [['cargar', 'Cargar otro mes'], ['cargue', 'Control de cargue'], ['tablero', 'Tablero de conciliación'], ['hechas', 'Conciliaciones hechas']];
const VISTA_DEL_PASO = { cargar: 'cargar', imputar: 'cargos', conciliar: 'conciliar', listo: 'tablero' };

// Tarjeta de la cuenta elegida: lo que dice el banco, lo que dice el sistema y el paso que sigue.
const TarjetaConciliacion = ({ cuenta, onAbrir }) => {
  const [menu, setMenu] = useState(false);
  if (!cuenta.estado) return <div className="flex min-h-[120px] items-center rounded-xl border border-dashed border-border-color p-4 text-sm text-text-muted" data-testid="tes-banco-nota">{cuenta.nota}</div>;
  const e = cuenta.estado;
  const rango = e.meses.length ? (e.meses.length === 1 ? e.meses[0] : `${e.meses[0]} a ${e.meses[e.meses.length - 1]}`) : 'sin cargar';
  const pasos = [
    [e.movimientos > 0, e.paso === 'cargar', 'Extracto', e.movimientos ? `${rango} · ${e.movimientos} movimientos` : 'ningún archivo cargado'],
    [e.movimientos > 0 && !e.cargosSinImputar, e.paso === 'imputar', 'Cargos banco', !e.movimientos ? '—' : e.cargosSinImputar ? `${e.cargosSinImputar} sin imputar` : 'imputados'],
    [e.movimientos > 0 && !e.pendientes, e.paso === 'conciliar', 'Conciliación', !e.movimientos ? '—' : e.pendientes ? `${e.conciliados} de ${e.movimientos} · faltan ${e.pendientes}` : 'completa']
  ];
  const cifra = (titulo, valor, alerta) => (
    <div className="min-w-0 text-center"><p className="ui-label truncate">{titulo}</p><p className={`font-semibold tabular-nums ${alerta ? 'text-brand-alert' : 'text-text-dark'}`}>{dinero(valor)}</p></div>
  );
  return (
    <div className="ui-card flex flex-col gap-3 p-4" data-testid="tes-banco-tarjeta">
      <div className="flex items-baseline justify-between gap-3"><p className="font-semibold text-text-dark">{cuenta.nombre}</p><p className="text-xs text-text-muted">{cuenta.numero}</p></div>
      {e.saldoBanco !== null && (
        <div className="grid grid-cols-3 gap-2">
          {cifra('Según el banco', e.saldoBanco)}{cifra('Según el sistema', e.saldoSistema)}{cifra('Diferencia', e.diferencia, Math.abs(e.diferencia) > 0.01)}
        </div>
      )}
      <div className="space-y-1 text-sm">
        {pasos.map(([hecho, actual, titulo, detalle]) => (
          <p key={titulo} className={`flex gap-3 ${actual ? 'font-semibold text-text-dark' : hecho ? 'text-text-dark' : 'text-text-muted'}`}>
            <span className="w-4">{actual ? '→' : hecho ? '✓' : '·'}</span><span className="w-28">{titulo}</span><span className="font-normal text-text-muted">{detalle}</span>
          </p>
        ))}
      </div>
      <div className="relative flex items-center justify-between">
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => onAbrir(VISTA_DEL_PASO[e.paso])} data-testid="tes-conciliar">{e.accion}</button>
        <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setMenu(!menu)} data-testid="tes-banco-mas">··· más</button>
        {menu && (
          <div className="absolute bottom-full right-0 z-10 mb-1 min-w-52 overflow-hidden rounded-lg border border-border-color bg-surface shadow-lg">
            {MAS.map(([vista, titulo]) => <button key={titulo} type="button" className="block w-full border-b border-border-color px-3 py-2 text-left text-sm last:border-b-0 hover:bg-background-light" onClick={() => { setMenu(false); onAbrir(vista); }}>{titulo}</button>)}
          </div>
        )}
      </div>
    </div>
  );
};

const Bancos = ({ version, onNuevaCuenta, onChanged }) => {
  const [panel, setPanel] = useState(null);
  const [elegida, setElegida] = useState(null);
  const [detalle, setDetalle] = useState(null);
  const [conciliando, setConciliando] = useState(null);
  const [negativos, setNegativos] = useState(false);
  // Como en Qoda, los movimientos abren en el mes en curso.
  const [periodo, setPeriodo] = useState({ anio: hoyColombia().slice(0, 4), mes: hoyColombia().slice(5, 7) });
  useEffect(() => { api('bancos').then(setPanel).catch(() => setPanel({ cuentas: [], total: 0, ajeno: 0, detalleAjeno: [], libre: 0 })); }, [version]);
  const codigo = elegida || panel?.cuentas[0]?.codigo;
  useEffect(() => {
    if (!codigo) return undefined;
    let vigente = true;
    api(`cuentas/${codigo}/movimientos`).then((d) => { if (vigente) setDetalle(d); }).catch(() => { if (vigente) setDetalle({ movimientos: [] }); });
    return () => { vigente = false; };
  }, [codigo, version]);
  if (!panel) return <p className="ui-table-empty">Cargando…</p>;
  const cuenta = panel.cuentas.find((c) => c.codigo === codigo);
  const todos = detalle?.cuenta?.codigo === codigo ? detalle.movimientos : null;
  const anios = todos ? [...new Set(todos.map((m) => String(m.fecha).slice(0, 4)))].sort().reverse() : [];
  const vista = (todos || []).filter((m) => (!periodo.anio || String(m.fecha).slice(0, 4) === periodo.anio) && (!periodo.mes || String(m.fecha).slice(5, 7) === periodo.mes));
  const nombrePeriodo = periodo.anio || periodo.mes ? `${periodo.mes ? MESES[Number(periodo.mes) - 1] : ''}${periodo.mes && periodo.anio ? ' ' : ''}${periodo.anio}` : 'todo el histórico';

  return (
    <div data-testid="tes-bancos">
      {conciliando && <Conciliacion cuenta={conciliando.cuenta} cuentas={panel.cuentas.filter((c) => !c.personal && c.codigo !== '1105')} vistaInicial={conciliando.vista} onClose={() => setConciliando(null)} onChanged={onChanged} />}
      {negativos && <CuentasNegativo onClose={() => setNegativos(false)} />}
      <div className="mb-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="ui-card overflow-hidden">
          {panel.cuentas.map((c) => (
            <button key={c.codigo} type="button" onClick={() => setElegida(c.codigo)} data-testid="tes-banco-cuenta" className={`flex w-full items-center justify-between gap-3 border-b border-border-color px-3 py-2.5 text-left ${c.codigo === codigo ? 'bg-background-light shadow-[inset_3px_0_0_var(--color-accent)]' : ''}`}>
              <span className="min-w-0"><span className="block truncate text-sm font-semibold text-text-dark">{c.nombre}</span><span className="block text-xs text-text-muted">{c.detalle}</span></span>
              <span className={`text-sm font-semibold tabular-nums ${c.personal ? 'text-text-muted' : c.valor < 0 ? 'text-brand-alert' : 'text-text-dark'}`}>{dinero(c.valor)}</span>
            </button>
          ))}
          <p className="flex justify-between border-b border-border-color bg-background-light px-3 py-2.5 text-sm font-semibold"><span className="ui-label text-text-dark">Total en cuentas</span><span className="tabular-nums">{dinero(panel.total)}</span></p>
          {Math.abs(panel.ajeno) > 0.01 && (
            <div className="border-b border-border-color px-3 py-2 text-xs text-text-muted">
              <p className="flex justify-between text-sm"><span>(−) De terceros, ya causado</span><span className="tabular-nums text-text-dark">{dinero(panel.ajeno)}</span></p>
              {panel.detalleAjeno.length > 0 && <p className="mt-1">{panel.detalleAjeno.map((d) => `${d.nombre} ${dinero(d.valor)}`).join(' · ')}</p>}
            </div>
          )}
          <p className={`flex justify-between bg-background-light px-3 py-2.5 text-sm font-semibold ${panel.libre < 0 ? 'shadow-[inset_3px_0_0_var(--color-alert)]' : ''}`}><span className="ui-label text-text-dark">Disponible libre</span><span className={`tabular-nums ${panel.libre < 0 ? 'text-brand-alert' : ''}`}>{dinero(panel.libre)}</span></p>
        </div>
        <div>
          {cuenta && <TarjetaConciliacion key={cuenta.codigo} cuenta={cuenta} onAbrir={(v) => setConciliando({ cuenta, vista: v })} />}
          <div className="mt-2 flex items-center justify-between gap-3">
            <button type="button" className="text-left text-xs font-semibold text-text-muted underline" onClick={() => setNegativos(true)} data-testid="tes-ver-negativos">Ver cuentas en negativo</button>
            <SiRegistra><button type="button" className="ui-btn ui-btn-secondary" onClick={onNuevaCuenta}><span className="material-symbols-outlined text-[18px]">add</span>Nueva cuenta</button></SiRegistra>
          </div>
        </div>
      </div>
      <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="ui-label text-text-dark">Movimientos — {cuenta?.nombre}</h3>
          {vista.length > 0 && <p className="text-xs text-text-muted" data-testid="tes-banco-resumen">{vista.length} movimientos en {nombrePeriodo} · Saldo al {fechaCorta(vista[0].fecha)}: {dinero(vista[0].saldo)}{todos.length !== vista.length ? ` · ${todos.length} en total` : ''}</p>}
        </div>
        <div className="ui-card flex gap-3 p-3">
          <div><label className="ui-label">Año</label><select className="ui-input" data-testid="tes-banco-anio" value={periodo.anio} onChange={(e) => setPeriodo({ ...periodo, anio: e.target.value })}><option value="">Todos</option>{[...new Set([...anios, periodo.anio].filter(Boolean))].sort().reverse().map((a) => <option key={a}>{a}</option>)}</select></div>
          <div><label className="ui-label">Mes</label><select className="ui-input" data-testid="tes-banco-mes" value={periodo.mes} onChange={(e) => setPeriodo({ ...periodo, mes: e.target.value })}><option value="">Todos</option>{MESES.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}</select></div>
        </div>
      </div>
      {!todos && <p className="ui-table-empty">Cargando movimientos…</p>}
      {todos && vista.length === 0 && <p className="ui-table-empty italic">{todos.length ? 'Sin movimientos en el periodo seleccionado.' : 'Sin movimientos registrados en esta cuenta.'}</p>}
      {vista.length > 0 && (
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead><tr><th>Fecha</th><th>Tipo</th><th>SS</th><th>Descripción</th><th className="ui-cell-num">Ingreso</th><th className="ui-cell-num">Egreso</th><th className="ui-cell-num">Saldo</th></tr></thead>
            <tbody>{vista.slice(0, 600).map((m) => (
              <tr key={m.id}>
                <td className="whitespace-nowrap">{fechaCorta(m.fecha)}</td><td>{m.documento?.tipo || ''}</td><td>{m.consecutivo ? formatoSS(m.consecutivo) : ''}</td><td>{m.descripcion || ''}</td>
                <td className="ui-cell-num">{m.entra > 0 ? dinero(m.entra) : ''}</td><td className="ui-cell-num text-brand-alert">{m.sale > 0 ? dinero(m.sale) : ''}</td><td className="ui-cell-num ui-cell-strong">{dinero(m.saldo)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default Bancos;
