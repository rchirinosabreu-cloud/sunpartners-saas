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
