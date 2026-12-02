import { Fragment, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import Dialog from '../ui/Dialog';
import StatusBadge from '../ui/StatusBadge';
import { AplicarBono, CruceCuentas } from './AccionesTercero';
import { dinero, fechaCorta, formatoSS } from './formato';
import { SiRegistra } from './permisos';

const Dato = ({ etiqueta, valor, tono = '' }) => (
  <div className="flex items-baseline justify-between gap-4 border-b border-border-color py-2">
    <span className="ui-label">{etiqueta}:</span>
    <span className={`text-sm tabular-nums ${tono}`}>{valor}</span>
  </div>
);
const Casilla = ({ marcada, parcial = false, ...resto }) => {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = parcial; }, [parcial]);
  return <input ref={ref} type="checkbox" checked={marcada} {...resto} />;
};

// "Recaudos y cruces" de Qoda: todo lo que el cliente ha pagado o cruzado, vigente o anulado.
const Recaudos = ({ terceroId, onClose }) => {
  const [datos, setDatos] = useState(null);
  useEffect(() => { axios.get(`/api/tesoreria/cxc/${terceroId}/recaudos`, { withCredentials: true }).then(({ data }) => setDatos(data)).catch(() => setDatos({ tercero: { nombre: 'Tercero' }, filas: [], recaudos: { cuantos: 0, total: 0 }, cruces: { cuantos: 0, total: 0 } })); }, [terceroId]);
  return (
    <Dialog onClose={onClose} title={`Recaudos y cruces — ${datos?.tercero.nombre || 'Cargando…'}`} icon="receipt_long" size="xl" zIndexClass="z-[115]">
      {!datos && <p className="ui-table-empty">Cargando…</p>}
      {datos && (
        <div data-testid="tes-recaudos">
          <div className="mb-4">
            <Dato etiqueta="Cliente" valor={datos.tercero.nombre} />
            <Dato etiqueta="NIT / CC" valor={datos.tercero.nit || '—'} />
            <Dato etiqueta="Recaudos (CI)" valor={`${datos.recaudos.cuantos}  ·  ${dinero(datos.recaudos.total)}`} />
            {datos.cruces.cuantos > 0 && <Dato etiqueta="Cruces (CC)" valor={`${datos.cruces.cuantos}  ·  ${dinero(datos.cruces.total)}`} />}
          </div>
          {datos.filas.length === 0 && <p className="ui-table-empty">Este cliente no tiene recaudos ni cruces registrados.</p>}
          {datos.filas.length > 0 && (
            <div className="ui-table-wrap">
              <table className="ui-table ui-table-dense">
                <thead><tr><th>Fecha</th><th>Tipo</th><th>N°</th><th>SS</th><th className="ui-cell-num">Recibido</th><th className="ui-cell-num">Retención</th><th className="ui-cell-num">Valor</th><th>Cuenta / Origen</th><th>Estado</th></tr></thead>
                <tbody>{datos.filas.map((f) => (
                  <tr key={f.id}>
                    <td>{fechaCorta(f.fecha)}</td><td>{f.tipo}</td><td>{f.numero || '—'}</td><td>{formatoSS(f.consecutivo)}</td>
                    <td className="ui-cell-num">{f.recibido === null ? '—' : dinero(f.recibido)}</td><td className="ui-cell-num">{f.retencion ? dinero(f.retencion) : '—'}</td>
                    <td className="ui-cell-num ui-cell-strong">{dinero(f.valor)}</td><td>{f.origen}</td>
                    <td><StatusBadge tone={f.anulado ? 'bad' : 'ok'}>{f.anulado ? 'ANULADO' : 'VIGENTE'}</StatusBadge></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
};

// "CxC — Cliente" de Qoda: órdenes con saldo pendiente, sus facturas y el recaudo de las que se marquen.
const DetalleCxC = ({ terceroId, onClose, onChanged, onDocumento }) => {
  const [datos, setDatos] = useState(null);
  const [abiertos, setAbiertos] = useState({});
  const [marcas, setMarcas] = useState({});
  const [ventana, setVentana] = useState(null);
  useEffect(() => { axios.get(`/api/tesoreria/cxc/${terceroId}`, { withCredentials: true }).then(({ data }) => setDatos(data)).catch(() => setDatos({ tercero: { nombre: 'Tercero' }, grupos: [], porEvento: [], total: 0 })); }, [terceroId]);
  const grupos = datos?.grupos || [];
  const elegidas = grupos.filter((g) => marcas[g.quotationId]);
  const suma = Math.round(elegidas.reduce((s, g) => s + g.pendiente, 0) * 100) / 100;
  const todas = grupos.length > 0 && elegidas.length === grupos.length;
  const recaudar = () => {
    if (!elegidas.length) return;
    const renglones = elegidas.flatMap((g) => g.facturas.map((f) => `${fechaCorta(f.fecha)} | ${g.evento} | ${dinero(f.total)}`));
    onDocumento({ tipo: 'CI', terceroId, quotationId: elegidas.length === 1 ? elegidas[0].quotationId : '', total: String(suma), detalle: `Recaudo de facturas:\n${renglones.join('\n')}` });
  };
  const boton = 'ui-btn ui-btn-secondary mb-2 w-full justify-start';
  return (
    <Dialog onClose={onClose} title={`CxC — ${datos?.tercero.nombre || 'Cargando…'}`} icon="account_balance_wallet" size="xl"
      footer={datos && grupos.length > 0 && (
        <>
          <span className="mr-auto text-sm font-semibold" data-testid="tes-cxc-seleccionado">Seleccionado: {dinero(suma)}</span>
          <SiRegistra><button type="button" className="ui-btn ui-btn-primary" disabled={!elegidas.length} onClick={recaudar} data-testid="tes-cxc-recaudar">Recaudar seleccionadas</button></SiRegistra>
        </>
      )}>
      {ventana === 'recaudos' && <Recaudos terceroId={terceroId} onClose={() => setVentana(null)} />}
      {ventana === 'cruce' && <CruceCuentas terceroId={terceroId} onClose={() => setVentana(null)} onSaved={onChanged} />}
      {ventana === 'bono' && <AplicarBono terceroId={terceroId} eventos={datos.porEvento} onClose={() => setVentana(null)} onSaved={onChanged} />}
      {!datos && <p className="ui-table-empty">Cargando…</p>}
      {datos && (
        <div data-testid="tes-cxc-detalle">
          <div className="mb-3">
            <Dato etiqueta="Cliente" valor={datos.tercero.nombre} />
            <Dato etiqueta="NIT / CC" valor={datos.tercero.nit || '—'} />
            <Dato etiqueta="Total CxC" valor={dinero(datos.total)} />
            {datos.reembolsable > 0.01 && <Dato etiqueta="Reembolsables por cobrar" valor={dinero(datos.reembolsable)} tono="font-semibold text-brand-alert" />}
            {datos.bono > 0.01 && <Dato etiqueta="Saldo a favor (bono)" valor={dinero(datos.bono)} tono="font-semibold text-primary" />}
          </div>
          <button type="button" className={boton} onClick={() => setVentana('recaudos')} data-testid="tes-cxc-recaudos">Ver recaudos registrados</button>
          {datos.porPagar > 0.01 && <SiRegistra><button type="button" className={boton} onClick={() => setVentana('cruce')} data-testid="tes-cxc-cruzar">Cruzar cuentas (CxP {dinero(datos.porPagar)})</button></SiRegistra>}
          {datos.bono > 0.01 && <SiRegistra><button type="button" className={boton} onClick={() => setVentana('bono')}>Aplicar bono ({dinero(datos.bono)})</button></SiRegistra>}
          {datos.reembolsable > 0.01 && <SiRegistra><button type="button" className={boton} onClick={() => onDocumento({ tipo: 'CI', imputacion: 'reembolsable', terceroId, total: String(Math.round(datos.reembolsable)), detalle: 'Cobro reembolsable' })}>Registrar cobro reembolsable ({dinero(datos.reembolsable)})</button></SiRegistra>}
          {grupos.length === 0 && datos.reembolsable <= 0.01 && <p className="ui-table-empty">Sin cartera pendiente para este cliente.</p>}
          {grupos.length > 0 && (
            <>
              <h4 className="ui-label mb-2 mt-3">Órdenes con saldo pendiente</h4>
              <div className="ui-table-wrap">
                <table className="ui-table ui-table-dense">
                  <thead><tr>
                    <th className="w-8"><Casilla marcada={todas} parcial={elegidas.length > 0 && !todas} title="Seleccionar / deseleccionar todo" aria-label="Seleccionar / deseleccionar todo" onChange={(e) => setMarcas(e.target.checked ? Object.fromEntries(grupos.map((g) => [g.quotationId, true])) : {})} /></th>
                    <th>SS</th><th>Evento</th><th>Facturas</th><th className="ui-cell-num">Total FV</th><th className="ui-cell-num">Pendiente</th>
                  </tr></thead>
                  <tbody>{grupos.map((g) => (
                    <Fragment key={g.quotationId}>
                      <tr data-testid="tes-cxc-orden">
                        <td><input type="checkbox" aria-label={`Recaudar ${g.evento}`} checked={Boolean(marcas[g.quotationId])} onChange={(e) => setMarcas((m) => ({ ...m, [g.quotationId]: e.target.checked }))} /></td>
                        <td>{formatoSS(g.consecutivo)}</td><td>{g.evento}</td>
                        <td><button type="button" className="text-sm font-semibold text-primary" data-testid="tes-cxc-fvs" onClick={() => setAbiertos((a) => ({ ...a, [g.quotationId]: !a[g.quotationId] }))}>{abiertos[g.quotationId] ? '▼' : '▶'} {g.facturas.length} {g.facturas.length === 1 ? 'FV' : 'FVs'}</button></td>
                        <td className="ui-cell-num">{dinero(g.totalFV)}</td><td className="ui-cell-num">{dinero(g.pendiente)}</td>
                      </tr>
                      {abiertos[g.quotationId] && (
                        <tr><td colSpan="6" className="bg-background-light p-0">
                          <table className="ui-table ui-table-dense">
                            <thead><tr><th>Número</th><th>Fecha</th><th>Detalle</th><th className="ui-cell-num">Total</th></tr></thead>
                            <tbody>{g.facturas.map((f) => <tr key={f.id}><td>{f.numero || '—'}</td><td>{fechaCorta(f.fecha)}</td><td>{f.detalle}</td><td className="ui-cell-num">{dinero(f.total)}</td></tr>)}</tbody>
                          </table>
                        </td></tr>
                      )}
                    </Fragment>
                  ))}</tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </Dialog>
  );
};

export default DetalleCxC;
