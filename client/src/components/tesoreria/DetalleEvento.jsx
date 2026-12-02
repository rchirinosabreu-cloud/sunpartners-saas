import { useEffect, useState } from 'react';
import axios from 'axios';
import Dialog from '../ui/Dialog';
import StatusBadge from '../ui/StatusBadge';
import { dinero, fechaCorta, formatoSS } from './formato';
import { SiRegistra, SiAnula, usePermisosTesoreria } from './permisos';
import RemisionOrden from './RemisionOrden';

const ESTADOS = { CONTRATADO: 'Contratado', 'EN PRODUCCIÓN': 'En producción', CERRADO: 'Cerrado' };
const dia = (valor) => (valor ? new Date(new Date(valor).getTime() - 5 * 3600000).toISOString().slice(0, 10) : '');

// Cada renglón del resumen abre la ventana con los documentos que lo sustentan y deja registrar uno nuevo.
const Renglon = ({ nombre, valor, onAbrir, onNuevo, testid }) => (
  <div className="flex items-center gap-2 border-b border-border-color py-2 text-sm">
    {onAbrir
      ? <button type="button" className="text-left text-xs font-semibold uppercase tracking-wide text-primary hover:underline" onClick={onAbrir} data-testid={testid}>{nombre}</button>
      : <span className="ui-label">{nombre}</span>}
    {onNuevo && <SiRegistra><button type="button" className="ui-icon-btn" title="Nuevo documento" onClick={onNuevo}><span className="material-symbols-outlined">add</span></button></SiRegistra>}
    <span className={`ml-auto tabular-nums ${valor < 0 ? 'font-semibold text-brand-alert' : 'text-text-dark'}`}>{dinero(valor)}</span>
  </div>
);
const Campo = ({ nombre, children, tono = '' }) => (
  <div className="flex items-baseline justify-between gap-4 border-b border-border-color py-2 text-sm"><dt className="ui-label">{nombre}:</dt><dd className={`text-right tabular-nums ${tono || 'text-text-dark'}`}>{children}</dd></div>
);
const Estado = ({ d }) => <StatusBadge tone={d.anulado ? 'bad' : 'ok'}>{d.anulado ? 'ANULADO' : 'VIGENTE'}</StatusBadge>;
const Icono = ({ icono, titulo, onClick, peligro }) => <button type="button" className={`ui-icon-btn ${peligro ? 'text-brand-alert' : ''}`} title={titulo} aria-label={titulo} onClick={onClick}><span className="material-symbols-outlined">{icono}</span></button>;
const Tabla = ({ cab, num = [], filas, vacio }) => (filas.length === 0 ? <p className="ui-table-empty">{vacio}</p> : (
  <div className="ui-table-wrap"><table className="ui-table ui-table-dense">
    <thead><tr>{cab.map((c, i) => <th key={c || i} className={num.includes(i) ? 'ui-cell-num' : ''}>{c}</th>)}</tr></thead>
    <tbody>{filas.map((f) => <tr key={f.id}>{f.celdas.map((c, i) => <td key={i} className={num.includes(i) ? 'ui-cell-num' : typeof c === 'string' && c.length < 24 ? 'whitespace-nowrap' : ''}>{c}</td>)}</tr>)}</tbody>
  </table></div>
));

// Las ventanas que abre cada renglón, con los mismos títulos, columnas y avisos de Qoda.
const Ventana = ({ clave, datos, ss, verAnulados, onClose, onNuevo, onVer, onEditar }) => {
  const { registra } = usePermisosTesoreria();
  const e = datos.evento; const v = datos.ventanas;
  const acciones = (d, editar) => (
    <div className="flex justify-end gap-1">
      {editar && registra ? <Icono icono="edit" titulo="Editar" onClick={() => onEditar(d)} /> : <Icono icono="visibility" titulo="Ver asientos" onClick={() => onVer(d)} />}
      {!d.anulado && <SiAnula><Icono icono="delete" titulo="Anular" peligro onClick={() => onVer(d)} /></SiAnula>}
    </div>
  );
  const deTipos = (tipos) => datos.documentos.filter((d) => tipos.includes(d.tipo) && (!d.anulado || verAnulados));
  if (clave === 'facturado' || clave === 'cartera') {
    const tipos = clave === 'facturado' ? ['FV'] : ['FV', 'CI'];
    return (
      <Dialog onClose={onClose} title={`${clave === 'facturado' ? 'Facturación' : 'Cartera (FV / CI)'} — SS ${ss}`} size="lg">
        <div className="mb-3 flex gap-2">{registra && tipos.map((t) => <button key={t} type="button" className="ui-btn ui-btn-primary" onClick={() => onNuevo(t, t === 'CI' ? { terceroId: e.clienteId, total: datos.resumen.cartera > 0 ? String(datos.resumen.cartera) : '' } : { terceroId: e.clienteId })}><span className="material-symbols-outlined">add</span> Nuevo {t}</button>)}</div>
        <Tabla cab={['Tipo', 'Número', 'Fecha', 'Total', 'Estado', '']} vacio="Sin documentos registrados."
          filas={deTipos(tipos).map((d) => ({ id: d.id, celdas: [<StatusBadge key="t" tone="info">{d.tipo}</StatusBadge>, d.numeroExterno || '—', fechaCorta(d.fecha), dinero(d.total), <Estado key="e" d={d} />, acciones(d, true)] }))} />
      </Dialog>
    );
  }
  if (clave === 'costos') {
    const docs = datos.documentos.filter((d) => d.tipo === 'FC' && !d.anulado);
    const fuera = (d) => ['inversion', 'dividendo', 'comision'].includes(d.imputacion);
    const suma = (lista) => lista.reduce((s, d) => s + (d.subtotal || 0), 0);
    const dentro = docs.filter((d) => !fuera(d)); const aparte = docs.filter(fuera);
    return (
      <Dialog onClose={onClose} title={`Costos — SS ${ss}`} size="lg">
        <Tabla cab={['Beneficiario', 'Detalle', 'Valor', '', '']} vacio="Sin documentos registrados."
          filas={docs.map((d) => ({ id: d.id, celdas: [<button key="b" type="button" className="text-left font-medium text-primary hover:underline" onClick={() => onVer(d)}>{d.tercero}</button>, d.detalle || '—', dinero(d.subtotal || 0), fuera(d) ? <StatusBadge key="i" tone="off">{`no es costo · ${d.imputacion}`}</StatusBadge> : '', acciones(d, true)] }))} />
        {docs.length > 0 && (
          <div className="mt-3 border-t-2 border-border-color pt-3">
            <div className="flex justify-between gap-4 text-sm font-semibold text-text-dark"><span>Costo del evento · {dentro.length} factura(s)</span><span className="tabular-nums">{dinero(suma(dentro))}</span></div>
            {aparte.length > 0 && <div className="flex justify-between gap-4 text-xs text-text-muted"><span>No entra al costo ({aparte.length}) — se informa aparte</span><span className="tabular-nums">{dinero(suma(aparte))}</span></div>}
          </div>
        )}
      </Dialog>
    );
  }
  if (clave === 'notas') return (
    <Dialog onClose={onClose} title={`Notas crédito / Bonos — SS ${ss}`} size="lg">
      <Tabla cab={['Fecha', 'Tipo', 'Subtotal', 'Total', 'Estado', 'Acciones']} vacio="No hay notas crédito en esta orden."
        filas={v.notas.map((d) => ({ id: d.id, celdas: [fechaCorta(d.fecha), d.clase, dinero(d.subtotal), dinero(d.total), <Estado key="e" d={d} />, acciones(d)] }))} />
    </Dialog>
  );
  if (clave === 'garantias') {
    const retenido = datos.resumen.garantias;
    return (
      <Dialog onClose={onClose} title={`Garantías — SS ${ss}`} size="lg">
        <dl className="mb-3"><Campo nombre="SS">{ss}</Campo><Campo nombre="Depósito retenido actualmente" tono={retenido > 0.01 ? 'font-semibold text-brand-alert' : ''}>{dinero(retenido)}</Campo></dl>
        <Tabla cab={['Fecha', 'Tipo', 'Monto', 'Cuenta', 'Estado', 'Acciones']} vacio="No hay garantías registradas para esta orden."
          filas={v.garantias.map((d) => ({ id: d.id, celdas: [fechaCorta(d.fecha), d.devolucion ? 'Devolución' : 'Depósito recibido', `${d.devolucion ? '−' : ''}${dinero(d.total)}`, d.cuenta, <Estado key="e" d={d} />, acciones(d)] }))} />
        {v.garantias.length > 0 && retenido > 0.01 && <SiRegistra><button type="button" className="ui-btn ui-btn-secondary mt-3" onClick={() => onNuevo('GAR', { terceroId: e.clienteId })}>Registrar devolución</button></SiRegistra>}
      </Dialog>
    );
  }
  return (
    <Dialog onClose={onClose} title={`Cruces — SS ${ss}`} size="lg">
      <Tabla cab={['Fecha', 'Monto', 'Efecto', 'Contraparte', 'Estado', 'Acciones']} vacio="No hay cruces que afecten esta orden."
        filas={v.cruces.map((d) => ({ id: d.id, celdas: [fechaCorta(d.fecha), dinero(d.total), d.efecto, `↔ SS ${d.contraparte}`, <Estado key="e" d={d} />, acciones(d)] }))} />
    </Dialog>
  );
};

const DetalleEvento = ({ eventoId, vendedores, onClose, onChanged, onDocumento, onAbrirDocumento, onEditarDocumento, onCierre, editarAlAbrir = false, verAnulados = false }) => {
  const [datos, setDatos] = useState(null);
  const [seccion, setSeccion] = useState('');
  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState({});
  const [error, setError] = useState('');
  useEffect(() => {
    axios.get(`/api/tesoreria/eventos/${eventoId}`, { withCredentials: true }).then((r) => {
      setDatos(r.data);
      // Abierto desde el lápiz de la lista: entra directo a corregir.
      if (editarAlAbrir) {
        const ev = r.data.evento;
        setForm({ vendedorId: ev.vendedorId || '', fechaEvento: dia(ev.fechaEvento), fechaSolicitud: dia(ev.fechaSolicitud), tipoCobro: ev.tipoCobro });
        setEditando(true);
      }
    });
  }, [eventoId, editarAlAbrir]);

  const e = datos?.evento; const r = datos?.resumen;
  const guardar = async () => {
    setError('');
    try {
      const respuesta = await axios.put(`/api/tesoreria/eventos/${eventoId}`, form, { withCredentials: true });
      setDatos(respuesta.data); setEditando(false); onChanged();
    } catch (fallo) {
      setError(fallo.response?.data?.error || 'No se pudo guardar.');
    }
  };
  const nuevo = (tipo, extra = {}) => onDocumento({ tipo, quotationId: e.id, ...extra });
  const ss = e ? formatoSS(e.consecutivo) : '';

  return (
    <Dialog onClose={onClose} title={e ? `Orden ${ss}` : 'Cargando…'} icon="event_note" size="lg"
      footer={e && editando && (
        <>
          {error && <p className="mr-auto text-sm font-semibold text-brand-alert" role="alert">{error}</p>}
          <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setEditando(false)}>Cancelar</button>
          <button type="button" className="ui-btn ui-btn-primary" data-testid="tes-evento-guardar" onClick={guardar}>Guardar</button>
        </>
      )}>
      {!datos && <p className="ui-table-empty">Cargando…</p>}
      {datos && !editando && (
        <dl>
          <Campo nombre="SS">{ss}</Campo>
          <Campo nombre="Cliente">{e.cliente || '—'}</Campo>
          <Campo nombre="Vendedor">{e.vendedor || '—'}</Campo>
          <Campo nombre="Evento">{e.nombre || '—'}</Campo>
          <Campo nombre="Estado">{ESTADOS[e.estado] || e.estado}</Campo>
          <Campo nombre="Tipo cobro">{e.tipoCobro === 'F' ? 'F — Factura + IVA' : 'R — Remisión'}</Campo>
          <Campo nombre="Fecha evento">{fechaCorta(e.fechaEvento)}</Campo>
          <Campo nombre="Fecha solicitud">{fechaCorta(e.fechaSolicitud)}</Campo>
        </dl>
      )}
      {datos && editando && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div><label className="ui-field-label">Vendedor</label>
            <select className="ui-input" value={form.vendedorId} onChange={(ev) => setForm({ ...form, vendedorId: ev.target.value })}>
              <option value="">Sin vendedor</option>
              {vendedores.map((v) => <option key={v.id} value={v.id}>{v.razon_social}</option>)}
            </select></div>
          <div><label className="ui-field-label">Tipo de cobro</label>
            <select className="ui-input" value={form.tipoCobro} onChange={(ev) => setForm({ ...form, tipoCobro: ev.target.value })}>
              <option value="F">F · Factura + IVA (19 %)</option>
              <option value="R">R · Remisión sin IVA</option>
            </select></div>
          <div><label className="ui-field-label">Fecha del evento</label>
            <input type="date" className="ui-input" value={form.fechaEvento} onChange={(ev) => setForm({ ...form, fechaEvento: ev.target.value })} />
            <p className="mt-1 text-xs text-text-muted">Define el mes en que cuentan sus resultados. No cambia la fecha de la cotización ({fechaCorta(e.fechaCotizacion)}).</p></div>
          <div><label className="ui-field-label">Fecha de solicitud</label>
            <input type="date" className="ui-input" value={form.fechaSolicitud} onChange={(ev) => setForm({ ...form, fechaSolicitud: ev.target.value })} /></div>
        </div>
      )}
      {datos && !editando && (
        <>
          <h4 className="ui-label mb-1 mt-6 text-primary">Resumen financiero</h4>
          <Renglon nombre="Valor facturado" valor={r.facturado} testid="tes-orden-facturado" onAbrir={() => setSeccion('facturado')} onNuevo={() => nuevo('FV', { terceroId: e.clienteId, subtotal: r.facturado ? '' : String(e.cotizado || '') })} />
          <Renglon nombre="Notas crédito / Bonos" valor={r.notasCredito > 0.01 ? -r.notasCredito : 0} testid="tes-orden-notas" onAbrir={r.notasCredito > 0.01 ? () => setSeccion('notas') : null} onNuevo={() => nuevo('NC', { terceroId: e.clienteId })} />
          <Renglon nombre="Cartera pendiente (CxC)" valor={r.cartera} testid="tes-orden-cartera" onAbrir={() => setSeccion('cartera')} onNuevo={() => nuevo('CI', { terceroId: e.clienteId, total: r.cartera > 0 ? String(r.cartera) : '' })} />
          <Renglon nombre="Costos de proyecto" valor={r.costos} testid="tes-orden-costos" onAbrir={() => setSeccion('costos')} onNuevo={() => nuevo('FC')} />
          <Renglon nombre="Garantías (depósitos)" valor={r.garantias} testid="tes-orden-garantias" onAbrir={datos.ventanas.garantias.length ? () => setSeccion('garantias') : null} onNuevo={() => nuevo('GAR', { terceroId: e.clienteId })} />
          <dl className="mt-1 border-t border-border-color">
            <Campo nombre="CxP pendiente" tono={r.porPagar > 0 ? 'font-semibold text-brand-alert' : ''}>{dinero(r.porPagar)}</Campo>
          </dl>
          {datos.ventanas.cruces.some((c) => !c.anulado) && <Renglon nombre="Cruces de cuentas" valor={r.cruces} testid="tes-orden-cruces" onAbrir={() => setSeccion('cruces')} />}
          <dl>
            <Campo nombre="Resultado operativo" tono={r.resultado < 0 ? 'font-semibold text-brand-alert' : 'font-semibold text-primary'}>{dinero(r.resultado)}</Campo>
            {r.comision > 0.01 && <Campo nombre="Comisión de ventas" tono="text-text-muted">{dinero(r.comision)}</Campo>}
          </dl>
          {r.inversion > 0.01 && (
            <dl className="mt-1 border-t border-border-color">
              <Campo nombre="Inversión (activos)" tono="font-semibold text-brand-alert">−{dinero(r.inversion)}</Campo>
              <Campo nombre="Resultado después de inversión" tono={r.despuesDeInversion < 0 ? 'font-semibold text-brand-alert' : 'font-semibold text-primary'}>{dinero(r.despuesDeInversion)}</Campo>
            </dl>
          )}
          {!e.historica && <RemisionOrden remision={datos.remision} eventoId={e.id} ss={ss} />}
          {!e.anulada && <SiAnula><button type="button" className={`ui-btn mt-4 ${e.cerrado ? 'ui-btn-secondary' : 'ui-btn-primary'}`} data-testid="tes-orden-cierre" onClick={() => onCierre(e.id)}>{e.cerrado ? 'Reabrir orden' : 'Cerrar orden'}</button></SiAnula>}
          {seccion && <Ventana clave={seccion} datos={datos} ss={ss} verAnulados={verAnulados} onClose={() => setSeccion('')} onNuevo={nuevo} onVer={onAbrirDocumento} onEditar={onEditarDocumento} />}
        </>
      )}
    </Dialog>
  );
};

export default DetalleEvento;
