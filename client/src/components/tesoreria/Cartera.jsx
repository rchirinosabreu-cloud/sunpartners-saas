import { useEffect, useState } from 'react';
import axios from 'axios';
import Columna from './Columna';
import { ordenarFilas, siguienteOrden } from './orden';
import { dinero } from './formato';
import { SiRegistra } from './permisos';

const api = (url) => axios.get(`/api/tesoreria/${url}`, { withCredentials: true }).then((r) => r.data);

const Tarjeta = ({ titulo, valor, alerta }) => (
  <div className="ui-card p-4">
    <p className="ui-label">{titulo}</p>
    <p className={`mt-2 text-xl font-semibold tabular-nums ${alerta ? 'text-brand-alert' : 'text-text-dark'}`}>{valor}</p>
  </div>
);

// Cartera por edades (CxC o cuentas por pagar), con los depósitos de terceros y los saldos a favor.
const Cartera = ({ lado, datos: todos, onAbrir, onExtracto, onDocumento, depositos = [] }) => {
  const [cobro, setCobro] = useState('');
  const [filtrados, setFiltrados] = useState(null);
  const [orden, setOrden] = useState({ campo: null, asc: true });
  // La lista completa llega con la página; al filtrar por factura o remisión se pide solo esa parte.
  useEffect(() => {
    let vigente = true;
    if (cobro) api(`cartera/cobrar?cobro=${cobro}`).then((d) => { if (vigente) setFiltrados(d); });
    return () => { vigente = false; };
  }, [cobro, todos]);
  const datos = cobro ? filtrados : todos;
  if (!datos) return <p className="ui-table-empty">Cargando…</p>;
  const { favor, totales } = datos;
  const filas = ordenarFilas(datos.filas, orden);
  const col = { orden, onOrdenar: (campo) => setOrden(siguienteOrden(orden, campo)) };
  const cobrar = lado === 'cobrar';
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tarjeta titulo={cobrar ? 'Clientes con saldo' : 'Terceros con saldo'} valor={totales.terceros} />
        <Tarjeta titulo={cobrar ? 'Cartera 0–30 días' : 'CxP 0–30 días'} valor={dinero(totales.d30)} />
        <Tarjeta titulo={cobrar ? 'Cartera 31–60 días' : 'CxP 31–60 días'} valor={dinero(totales.d60)} />
        <Tarjeta titulo={cobrar ? 'Cartera 60+ días' : 'CxP 60+ días'} valor={dinero(totales.mas)} alerta={totales.mas > 0} />
        <Tarjeta titulo={cobrar ? 'Total cartera' : 'Total CxP'} valor={dinero(totales.total)} />
      </div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="ui-section-title">{cobrar ? 'Cartera por Cobrar' : 'Cuentas por Pagar'}</h3>
        {cobrar && (
          <select className="ui-input max-w-xs" aria-label="Tipo de cobro" data-testid="tes-cartera-cobro" value={cobro} onChange={(e) => { setFiltrados(null); setCobro(e.target.value); }}>
            <option value="">Todos (factura + remisión)</option>
            <option value="F">Facturado (F)</option>
            <option value="R">Remisionado (R)</option>
          </select>
        )}
      </div>
      <div className="ui-table-wrap">
        <table className="ui-table">
          <thead><tr><Columna {...col} campo="nombre">{cobrar ? 'Cliente' : 'Tercero'}</Columna><Columna {...col} campo="nit">NIT / CC</Columna><Columna {...col} campo="d30" num>0–30 días</Columna><Columna {...col} campo="d60" num>31–60 días</Columna><Columna {...col} campo="mas" num>60+ días</Columna><Columna {...col} campo="total" num>{cobrar ? 'Total CxC' : 'Total CxP'}</Columna><th className="ui-cell-num">Acciones</th></tr></thead>
          <tbody>
            {filas.length === 0 && <tr><td colSpan="7" className="ui-table-empty">{cobrar ? 'No hay cartera pendiente de cobro.' : 'No hay cuentas por pagar pendientes.'}</td></tr>}
            {filas.map((f) => (
              <tr key={f.terceroId} className="cursor-pointer" onClick={() => onAbrir(f.terceroId)}>
                <td className="ui-cell-strong">{f.nombre}</td>
                <td className="ui-cell-muted">{f.nit || '—'}</td>
                <td className="ui-cell-num">{f.d30 ? dinero(f.d30) : '—'}</td>
                <td className="ui-cell-num">{f.d60 ? dinero(f.d60) : '—'}</td>
                <td className="ui-cell-num">{f.mas ? <span className="font-semibold text-brand-alert">{dinero(f.mas)}</span> : '—'}</td>
                <td className="ui-cell-num ui-cell-strong">{dinero(f.total)}</td>
                <td className="ui-cell-num"><button type="button" className="ui-icon-btn" title={cobrar ? 'Ver / Recaudar' : 'Ver / Pagar'} aria-label={cobrar ? 'Ver / Recaudar' : 'Ver / Pagar'}><span className="material-symbols-outlined">visibility</span></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!cobrar && (
        <>
          <h3 className="ui-section-title mt-8 mb-1">Depósitos de terceros (custodia y garantías)</h3>
          <p className="mb-3 max-w-4xl text-sm text-text-muted">Dinero de terceros que la empresa tiene y debe devolver o pagar por mandato (no es operación del negocio). Registra aquí lo recibido y su devolución para que los bancos concilien.</p>
          <SiRegistra><button type="button" className="ui-btn ui-btn-secondary mb-3" data-testid="tes-deposito-nuevo" onClick={() => onDocumento({ tipo: 'CI', imputacion: 'custodia' })}>Registrar depósito recibido</button></SiRegistra>
          {depositos.length === 0 && <p className="ui-table-empty">No hay depósitos de terceros en custodia ni garantías pendientes.</p>}
          {depositos.length > 0 && (
            <div className="ui-table-wrap">
              <table className="ui-table" data-testid="tes-depositos">
                <thead><tr><th>Tercero</th><th className="ui-cell-num">En custodia</th><th className="ui-cell-num">Garantías</th><th className="ui-cell-num">Total le debes</th><th className="ui-cell-num">Acciones</th></tr></thead>
                <tbody>{depositos.map((d) => (
                  <tr key={d.terceroId || 'sin'}>
                    <td className="ui-cell-strong">{d.nombre}</td><td className="ui-cell-num">{d.custodia > 0.01 ? dinero(d.custodia) : '—'}</td><td className="ui-cell-num">{d.garantias > 0.01 ? dinero(d.garantias) : '—'}</td><td className="ui-cell-num ui-cell-strong">{dinero(d.total)}</td>
                    <td className="ui-cell-num whitespace-nowrap">
                      {d.terceroId && <button type="button" className="ui-icon-btn" title="Ver movimientos" aria-label="Ver movimientos" onClick={() => onExtracto(d.terceroId)}><span className="material-symbols-outlined">receipt_long</span></button>}
                      {d.terceroId && d.custodia > 0.01 && <SiRegistra><button type="button" className="ui-icon-btn" title="Devolver / pagar por mandato" aria-label="Devolver / pagar por mandato" onClick={() => onDocumento({ tipo: 'CE', imputacion: 'custodia', terceroId: d.terceroId, total: String(d.custodia) })}><span className="material-symbols-outlined">undo</span></button></SiRegistra>}
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </>
      )}
      {cobrar && favor.length > 0 && (
        <>
          <h3 className="ui-section-title mt-8 mb-3">Saldos a favor (bonos por redimir)</h3>
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead><tr><th>{cobrar ? 'Cliente' : 'Tercero'}</th><th>NIT / CC</th><th className="ui-cell-num">Saldo a favor</th><th className="ui-cell-num">Acciones</th></tr></thead>
              <tbody>{favor.map((f) => <tr key={f.terceroId} className="cursor-pointer" onClick={() => onAbrir(f.terceroId)}><td className="ui-cell-strong">{f.nombre}</td><td className="ui-cell-muted">{f.nit || '—'}</td><td className="ui-cell-num">{dinero(f.saldo)}</td><td className="ui-cell-num"><button type="button" className="ui-icon-btn" title="Ver" aria-label="Ver"><span className="material-symbols-outlined">visibility</span></button></td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
};

export default Cartera;
