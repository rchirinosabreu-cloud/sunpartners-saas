import { useState } from 'react';
import axios from 'axios';
import Dialog from '../ui/Dialog';
import { dinero, hoyColombia, formatoSS } from './formato';

const nombreEvento = (e) => (e.consecutivo ? `${formatoSS(e.consecutivo)} · ${e.evento}` : e.evento);

// Usa el saldo a favor que el cliente tiene en un evento para bajar lo que debe en otro. No mueve dinero.
export const AplicarBono = ({ terceroId, eventos, onClose, onSaved }) => {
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
    <Dialog onClose={onClose} title="Aplicar bono" subtitle="Cruce entre eventos del mismo cliente. No mueve dinero." icon="redeem" size="md" zIndexClass="z-[115]" footer={(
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

// Paga de una vez varias deudas con un mismo proveedor: sale un comprobante de egreso por evento.
export const PagoEnLote = ({ terceroId, eventos, cuentas, onClose, onSaved, recaudo = false }) => {
  const deudas = eventos.filter((e) => e.saldo > 0);
  const cajas = cuentas.filter((c) => (c.codigo === '1105' || c.codigo.startsWith('111')) && !c.esPadre && c.activa && (recaudo || !c.personal));
  const [marcadas, setMarcadas] = useState(() => Object.fromEntries(deudas.map((d) => [d.quotationId || '', String(d.saldo)])));
  const [cuenta, setCuenta] = useState('');
  const [fecha, setFecha] = useState(hoyColombia());
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const total = Object.values(marcadas).reduce((s, v) => s + (Number(v) || 0), 0);
  const saldoCuenta = cajas.find((c) => c.codigo === cuenta)?.saldo;
  const guardar = async () => {
    setError('');
    const pagos = Object.entries(marcadas).filter(([, v]) => Number(v) > 0).map(([id, v]) => ({ quotationId: id || null, total: Number(v) }));
    if (!cuenta) return setError(recaudo ? 'Elige la cuenta donde entra la plata.' : 'Elige la cuenta de pago.');
    setGuardando(true);
    try {
      await axios.post(recaudo ? '/api/tesoreria/recaudos-lote' : '/api/tesoreria/pagos-lote', { terceroId, fecha, cuentaCaja: cuenta, pagos }, { withCredentials: true });
      onSaved();
    } catch (fallo) {
      setError(fallo.response?.data?.error || recaudo ? 'No se pudo registrar el recaudo.' : 'No se pudo registrar el pago.');
      setGuardando(false);
    }
  };
  return (
    <Dialog onClose={onClose} title={recaudo ? 'Recaudar seleccionadas' : 'Pago en lote'} subtitle={recaudo ? 'Se crea un comprobante de ingreso por cada orden marcada.' : 'Se crea un comprobante de egreso por cada evento marcado.'} icon="checklist" size="lg" zIndexClass="z-[115]" footer={(
      <>
        {error && <p className="mr-auto text-sm font-semibold text-brand-alert" role="alert">{error}</p>}
        <span className="mr-2 text-sm text-text-muted">Total: <b className="text-text-dark">{dinero(total)}</b></span>
        <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="ui-btn ui-btn-primary" disabled={guardando || total <= 0} onClick={guardar} data-testid="tes-lote-guardar">{recaudo ? 'Recaudar' : 'Pagar'}</button>
      </>
    )}>
      <div className="mb-4 grid grid-cols-2 gap-4">
        <div><label className="ui-field-label">{recaudo ? 'Cuenta de ingreso' : 'Cuenta de pago'}</label>
          <select className="ui-input" value={cuenta} onChange={(e) => setCuenta(e.target.value)}>
            <option value="">Elegir…</option>
            {cajas.map((c) => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}
          </select>
          {!recaudo && saldoCuenta !== undefined && <p className={`mt-1 text-xs ${saldoCuenta < total ? 'font-semibold text-brand-alert' : 'text-text-muted'}`}>Saldo disponible: {dinero(saldoCuenta)}</p>}</div>
        <div><label className="ui-field-label">Fecha</label><input type="date" className="ui-input" value={fecha} onChange={(e) => setFecha(e.target.value)} /></div>
      </div>
      <div className="ui-table-wrap">
        <table className="ui-table ui-table-dense">
          <thead><tr><th></th><th>Evento</th><th className="ui-cell-num">{recaudo ? 'Pendiente' : 'Se le debe'}</th><th className="ui-cell-num">{recaudo ? 'A recaudar' : 'A pagar'}</th></tr></thead>
          <tbody>{deudas.map((d) => {
            const llave = d.quotationId || '';
            const activa = marcadas[llave] !== undefined;
            return (
              <tr key={llave}>
                <td><input type="checkbox" aria-label={`${recaudo ? 'Recaudar' : 'Pagar'} ${d.evento}`} checked={activa} onChange={(e) => setMarcadas((m) => { const n = { ...m }; if (e.target.checked) n[llave] = String(d.saldo); else delete n[llave]; return n; })} /></td>
                <td className="ui-cell-strong">{nombreEvento(d)}</td>
                <td className="ui-cell-num">{dinero(d.saldo)}</td>
                <td className="ui-cell-num"><input type="number" min="0" step="any" className="ui-input ml-auto max-w-36 text-right" disabled={!activa} value={activa ? marcadas[llave] : ''} onChange={(e) => setMarcadas({ ...marcadas, [llave]: e.target.value })} /></td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
    </Dialog>
  );
};
