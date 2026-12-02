import { useState } from 'react';
import axios from 'axios';
import Dialog, { useCierreConAviso } from '../ui/Dialog';
import { formatoSS, hoyColombia } from './formato';

// Una orden que nace en tesorería, para un evento que no pasó por una cotización.
export const NuevaOrden = ({ terceros, onClose: cerrarSinAviso, onSaved }) => {
  const { cerrar: onClose, alEditar } = useCierreConAviso(cerrarSinAviso);
  const [form, setForm] = useState({ consecutivo: '', clienteId: '', vendedorId: '', evento: '', fechaEvento: '', fechaSolicitud: hoyColombia(), tipoCobro: 'F' });
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const set = (cambios) => setForm((actual) => ({ ...actual, ...cambios }));
  const guardar = async (event) => {
    event.preventDefault();
    setError('');
    if (!form.clienteId) return setError('Elige el cliente.');
    setGuardando(true);
    try {
      const { data } = await axios.post('/api/tesoreria/eventos', { ...form, consecutivo: form.consecutivo || null, vendedorId: form.vendedorId || null }, { withCredentials: true });
      onSaved(data);
    } catch (fallo) {
      setError(fallo.response?.data?.error || 'No se pudo crear la orden.');
    } finally {
      setGuardando(false);
    }
  };
  return (
    <Dialog
      onClose={onClose}
      onEdit={alEditar}
      title="Nueva orden de servicio"
      subtitle="Para un evento que no viene de una cotización. Si ya hay cotización aprobada, la orden es esa misma."
      icon="event_available"
      size="lg"
      footer={(
        <>
          {error && <p className="mr-auto text-sm font-semibold text-brand-alert" role="alert">{error}</p>}
          <button type="button" onClick={onClose} className="ui-btn ui-btn-secondary">Cancelar</button>
          <button type="submit" form="form-orden" disabled={guardando} className="ui-btn ui-btn-primary" data-testid="tes-orden-guardar">{guardando ? 'Guardando…' : 'Guardar'}</button>
        </>
      )}
    >
      <form id="form-orden" onSubmit={guardar} className="grid grid-cols-1 gap-4 md:grid-cols-6">
        <div className="md:col-span-2">
          <label className="ui-field-label">N.º de la orden</label>
          <input type="number" min="1" step="1" className="ui-input" placeholder="El siguiente" value={form.consecutivo} onChange={(e) => set({ consecutivo: e.target.value })} />
        </div>
        <div className="md:col-span-4">
          <label className="ui-field-label">Cliente</label>
          <select className="ui-input" value={form.clienteId} onChange={(e) => set({ clienteId: e.target.value })} data-testid="tes-orden-cliente">
            <option value="">Elegir…</option>
            {terceros.filter((t) => t.esCliente !== false).map((t) => <option key={t.id} value={t.id}>{t.razon_social}</option>)}
          </select>
        </div>
        <div className="md:col-span-4">
          <label className="ui-field-label">Evento</label>
          <input className="ui-input" placeholder="Nombre del evento" value={form.evento} onChange={(e) => set({ evento: e.target.value })} data-testid="tes-orden-evento" />
        </div>
        <div className="md:col-span-2">
          <label className="ui-field-label">Vendedor</label>
          <select className="ui-input" value={form.vendedorId} onChange={(e) => set({ vendedorId: e.target.value })}>
            <option value="">Sin vendedor</option>
            {terceros.filter((t) => t.esVendedor).map((t) => <option key={t.id} value={t.id}>{t.razon_social}</option>)}
          </select>
        </div>
        <div className="md:col-span-2">
          <label className="ui-field-label">Fecha de montaje</label>
          <input type="date" required className="ui-input" value={form.fechaEvento} onChange={(e) => set({ fechaEvento: e.target.value })} data-testid="tes-orden-fecha" />
        </div>
        <div className="md:col-span-2">
          <label className="ui-field-label">Fecha de solicitud</label>
          <input type="date" className="ui-input" value={form.fechaSolicitud} onChange={(e) => set({ fechaSolicitud: e.target.value })} />
        </div>
        <div className="md:col-span-2">
          <label className="ui-field-label">Tipo de cobro</label>
          <select className="ui-input" value={form.tipoCobro} onChange={(e) => set({ tipoCobro: e.target.value })}>
            <option value="F">F · Factura + IVA (19 %)</option>
            <option value="R">R · Remisión sin IVA</option>
          </select>
        </div>
      </form>
    </Dialog>
  );
};

// Anular o reactivar una orden, decidiendo si sus documentos la acompañan.
export const AnularOrden = ({ orden, onClose, onDone }) => {
  const anular = !orden.anulada;
  const [cascada, setCascada] = useState(true);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const enviar = async () => {
    setEnviando(true);
    try {
      await axios.post(`/api/tesoreria/eventos/${orden.id}/${anular ? 'anular' : 'reactivar'}`, { cascada }, { withCredentials: true });
      onDone();
    } catch (fallo) {
      setError(fallo.response?.data?.error || 'No se pudo completar.');
      setEnviando(false);
    }
  };
  return (
    <Dialog
      onClose={onClose}
      title={`¿Confirma ${anular ? 'anular' : 'reactivar'} la orden ${formatoSS(orden.consecutivo)}?`}
      subtitle={`${orden.cliente} · ${orden.evento}`}
      icon={anular ? 'block' : 'undo'}
      size="md"
      footer={(
        <>
          {error && <p className="mr-auto text-sm font-semibold text-brand-alert" role="alert">{error}</p>}
          <button type="button" onClick={onClose} className="ui-btn ui-btn-secondary">Cancelar</button>
          <button type="button" onClick={enviar} disabled={enviando} className={`ui-btn ui-btn-primary`} data-testid="tes-orden-confirmar">{anular ? 'Anular orden' : 'Reactivar orden'}</button>
        </>
      )}
    >
      <p className="text-sm text-text-dark">{anular ? 'La orden sale de la lista de eventos y de sus resultados. La cotización no se toca.' : 'La orden vuelve a la lista de eventos.'}</p>
      <label className="mt-4 flex items-start gap-2 text-sm text-text-dark">
        <input type="checkbox" className="mt-0.5" checked={cascada} onChange={(e) => setCascada(e.target.checked)} />
        <span>
          {anular ? 'Anular también los documentos asociados (FV, CI, FC) y sus asientos' : 'Reactivar también los documentos asociados (FV, CI, FC) y sus asientos'}
          <span className="block text-xs text-text-muted">{anular ? 'Recomendado: mantiene la contabilidad coherente. Sin marcar, solo cambia el estado de la orden y sus documentos no cuentan mientras siga anulada.' : 'Recomendado: mantiene la contabilidad coherente. Sin marcar, solo vuelven los documentos que esperaban a la orden.'}</span>
        </span>
      </label>
    </Dialog>
  );
};
