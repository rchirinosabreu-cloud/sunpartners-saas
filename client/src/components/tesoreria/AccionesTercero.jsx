import { useEffect, useState } from 'react';
import axios from 'axios';
import Dialog, { useCierreConAviso } from '../ui/Dialog';
import { dinero, hoyColombia, formatoSS } from './formato';

const nombreEvento = (e) => (e.consecutivo ? `${formatoSS(e.consecutivo)} · ${e.evento}` : e.evento);

// Usa el saldo a favor que el cliente tiene en un evento para bajar lo que debe en otro. No mueve dinero.
export const AplicarBono = ({ terceroId, eventos, onClose: cerrarSinAviso, onSaved }) => {
  const { cerrar: onClose, alEditar } = useCierreConAviso(cerrarSinAviso);
  const bonos = eventos.filter((e) => e.saldo < 0 && e.quotationId);
  const deudas = eventos.filter((e) => e.saldo > 0 && e.quotationId);
  const [origen, setOrigen] = useState(bonos[0]?.quotationId || '');
  const [destino, setDestino] = useState(deudas[0]?.quotationId || '');
  const maximo = Math.min(-(bonos.find((b) => b.quotationId === origen)?.saldo || 0), deudas.find((d) => d.quotationId === destino)?.saldo || 0);
  const [monto, setMonto] = useState('');
  const [error, setError] = useState('');
  const valor = monto === '' ? maximo : Number(monto);
  const guardar = async () => {
    setError('');
    if (!(valor > 0) || valor > maximo + 0.01) return setError(`El monto debe estar entre 1 y ${dinero(maximo)}.`);
    try {
      await axios.post('/api/tesoreria/documentos', { tipo: 'RB', fecha: hoyColombia(), terceroId, quotationId: destino, anticipoRef: origen, total: valor, detalle: 'Redención de bono' }, { withCredentials: true });
      onSaved();
    } catch (fallo) {
      setError(fallo.response?.data?.error || 'No se pudo aplicar el bono.');
    }
  };
  return (
    <Dialog onClose={onClose} onEdit={alEditar} title="Aplicar bono" subtitle="Cruce entre eventos del mismo cliente. No mueve dinero." icon="redeem" size="md" zIndexClass="z-[115]" footer={(
      <>
        {error && <p className="mr-auto text-sm font-semibold text-brand-alert" role="alert">{error}</p>}
        <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="ui-btn ui-btn-primary" onClick={guardar}>Aplicar bono</button>
      </>
    )}>
      <div className="grid gap-4">
        <div><label className="ui-field-label">Evento que tiene el bono</label>
          <select className="ui-input" value={origen} onChange={(e) => setOrigen(e.target.value)}>{bonos.map((b) => <option key={b.quotationId} value={b.quotationId}>{nombreEvento(b)} · bono {dinero(-b.saldo)}</option>)}</select></div>
        <div><label className="ui-field-label">Evento donde se aplica</label>
          <select className="ui-input" value={destino} onChange={(e) => setDestino(e.target.value)}>{deudas.map((d) => <option key={d.quotationId} value={d.quotationId}>{nombreEvento(d)} · debe {dinero(d.saldo)}</option>)}</select></div>
        <div><label className="ui-field-label">Monto</label>
          <input type="number" min="0" step="any" className="ui-input" placeholder={String(maximo)} value={monto} onChange={(e) => setMonto(e.target.value)} />
          <p className="mt-1 text-xs text-text-muted">Máximo posible: {dinero(maximo)}</p></div>
      </div>
    </Dialog>
  );
};

const Referencia = ({ titulo, filas, total, etiqueta }) => (
  <div>
    <p className="ui-field-label">{titulo}</p>
    <div className="ui-table-wrap"><table className="ui-table ui-table-dense"><tbody>
      {filas.map((f) => <tr key={f.id}><td>SS {formatoSS(f.consecutivo)}{f.evento ? ` — ${f.evento}` : ''}</td><td className="ui-cell-num">{dinero(f.saldo)}</td></tr>)}
      <tr><td className="font-semibold">{etiqueta}</td><td className="ui-cell-num font-semibold">{dinero(total)}</td></tr>
    </tbody></table></div>
  </div>
);

// "Cruce de cuentas" de Qoda: el cliente que también es proveedor compensa una orden que debe con una que se le debe.
export const CruceCuentas = ({ terceroId, onClose: cerrarSinAviso, onSaved }) => {
  const { cerrar: onClose, alEditar } = useCierreConAviso(cerrarSinAviso);
  const [datos, setDatos] = useState(null);
  const [f, setF] = useState({ ordenCxC: '', ordenCxP: '', fecha: hoyColombia(), monto: '', detalle: '' });
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const ruta = `/api/tesoreria/cxc/${terceroId}/cruce`;
  const tope = (d, cxc, cxp) => Math.min(d.cxc.find((o) => o.id === cxc)?.saldo || 0, d.cxp.find((o) => o.id === cxp)?.saldo || 0);
  useEffect(() => {
    axios.get(ruta, { withCredentials: true }).then(({ data }) => {
      setDatos(data);
      if (data.cxc.length && data.cxp.length) setF((x) => ({ ...x, ordenCxC: data.cxc[0].id, ordenCxP: data.cxp[0].id, monto: tope(data, data.cxc[0].id, data.cxp[0].id).toFixed(2) }));
    }).catch(() => setError('No se pudo cargar.'));
  }, [ruta]);
  // Al cambiar de orden el monto vuelve al máximo posible, como en Qoda.
  const elegir = (campo, valor) => setF((x) => { const y = { ...x, [campo]: valor }; return { ...y, monto: tope(datos, y.ordenCxC, y.ordenCxP).toFixed(2) }; });
  const guardar = async () => {
    setError(''); setGuardando(true);
    try {
      await axios.post(ruta, { ...f, monto: Number(f.monto) }, { withCredentials: true });
      onSaved();
    } catch (fallo) {
      setError(fallo.response?.data?.error || 'Error al guardar el cruce');
      setGuardando(false);
    }
  };
  const falta = datos && (!datos.cxc.length ? 'Este cliente no tiene cartera CxC para cruzar' : !datos.cxp.length ? 'No le debes nada a este tercero (sin CxP para cruzar)' : '');
  return (
    <Dialog onClose={onClose} onEdit={alEditar} title={`Cruce de cuentas — ${datos?.tercero.nombre || 'Cargando…'}`} icon="swap_horiz" size="md" zIndexClass="z-[115]" footer={(
      <>
        {error && <p className="mr-auto text-sm font-semibold text-brand-alert" role="alert">{error}</p>}
        <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="ui-btn ui-btn-primary" onClick={guardar} disabled={!datos || Boolean(falta) || guardando} data-testid="tes-cruce-guardar">Registrar cruce</button>
      </>
    )}>
      {!datos && !error && <p className="ui-table-empty">Cargando…</p>}
      {falta && <p className="ui-table-empty">{falta}</p>}
      {datos && !falta && (
        <div className="grid gap-4" data-testid="tes-cruce">
          <Referencia titulo="Lo que te debe (CxC)" filas={datos.cxc} total={datos.totalCxC} etiqueta="Total CxC" />
          <Referencia titulo="Lo que le debes (CxP)" filas={datos.cxp} total={datos.totalCxP} etiqueta="Total CxP" />
          <div><label className="ui-field-label">Orden que te debe (CxC) *</label>
            <select className="ui-input" value={f.ordenCxC} onChange={(e) => elegir('ordenCxC', e.target.value)}>{datos.cxc.map((o) => <option key={o.id} value={o.id}>SS {formatoSS(o.consecutivo)} — te debe {dinero(o.saldo)}</option>)}</select></div>
          <div><label className="ui-field-label">Orden que le debes (CxP) *</label>
            <select className="ui-input" value={f.ordenCxP} onChange={(e) => elegir('ordenCxP', e.target.value)}>{datos.cxp.map((o) => <option key={o.id} value={o.id}>SS {formatoSS(o.consecutivo)} — le debes {dinero(o.saldo)}</option>)}</select></div>
          <div><label className="ui-field-label">Fecha</label>
            <input type="date" className="ui-input" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></div>
          <div><label className="ui-field-label">Monto a cruzar *</label>
            <input type="number" min="0" step="0.01" className="ui-input" value={f.monto} onChange={(e) => setF({ ...f, monto: e.target.value })} data-testid="tes-cruce-monto" />
            <p className="mt-1 text-xs text-text-muted">Máximo a cruzar (el menor de las dos órdenes): {dinero(tope(datos, f.ordenCxC, f.ordenCxP))}</p></div>
          <div><label className="ui-field-label">Detalle</label>
            <input type="text" className="ui-input" placeholder="Concepto del cruce (opcional)" value={f.detalle} onChange={(e) => setF({ ...f, detalle: e.target.value })} /></div>
        </div>
      )}
    </Dialog>
  );
};
