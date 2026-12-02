// Interruptor "Ver anulados": un modo de toda la tesorería. Apagado oculta órdenes y documentos anulados.
export default function VerAnulados({ activo, onChange }) {
  return (
    <button type="button" role="switch" aria-checked={activo} onClick={() => onChange(!activo)} data-testid="tes-ver-anulados" className="flex items-center gap-2 text-sm text-text-muted">
      <span className={`relative h-5 w-9 rounded-full transition-colors ${activo ? 'bg-primary' : 'bg-border-color'}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-surface shadow transition-all ${activo ? 'left-4.5' : 'left-0.5'}`} />
      </span>
      Ver anulados
    </button>
  );
}
