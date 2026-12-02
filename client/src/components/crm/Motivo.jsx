import { useState } from 'react';
import Dialog from '../ui/Dialog';
import { Campo, Aviso } from './piezas';

// Ventana corta que pide un texto obligatorio antes de seguir: por qué se perdió, por qué se fija un color.
const Motivo = ({ titulo, etiqueta, ayuda, confirmar = 'Guardar', onClose, onConfirmar }) => {
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const enviar = async (e) => {
    e.preventDefault();
    if (!texto.trim()) { setError('Este dato es obligatorio.'); return; }
    setEnviando(true);
    try { await onConfirmar(texto.trim()); } catch (fallo) { setError(fallo.message); setEnviando(false); }
  };
  return (
    <Dialog onClose={onClose} size="sm" zIndexClass="z-[120]" title={titulo} subtitle={ayuda}
      footer={<><button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cancelar</button><button type="submit" form="crm-motivo" className="ui-btn ui-btn-primary" disabled={enviando} data-testid="crm-motivo-guardar">{confirmar}</button></>}>
      <form id="crm-motivo" onSubmit={enviar} className="space-y-3">
        <Campo etiqueta={etiqueta}><textarea rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus data-testid="crm-motivo" /></Campo>
        <Aviso>{error}</Aviso>
      </form>
    </Dialog>
  );
};

export default Motivo;
