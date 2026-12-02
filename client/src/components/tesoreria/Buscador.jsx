import { useState } from 'react';
import { matchesSearch } from '../../utils/formatters';

// Campo que busca mientras se escribe, como los de Qoda: se teclea parte del nombre y se elige de la lista.
const Buscador = ({ opciones, valor, onElegir, etiqueta, placeholder, onCrear, testid, required = false }) => {
  const [texto, setTexto] = useState(null);
  const [abierto, setAbierto] = useState(false);
  const elegida = opciones.find((o) => o.id === valor);
  const mostrado = texto ?? (elegida ? etiqueta(elegida) : '');
  const lista = abierto ? opciones.filter((o) => !texto || matchesSearch(etiqueta(o), texto)).slice(0, 40) : [];
  const elegir = (id) => { onElegir(id); setTexto(null); setAbierto(false); };
  return (
    <div className="relative">
      <input
        className="ui-input" autoComplete="off" placeholder={placeholder} value={mostrado} data-testid={testid}
        required={required && !valor} role="combobox" aria-expanded={abierto} aria-autocomplete="list"
        onFocus={() => setAbierto(true)}
        onChange={(e) => { setTexto(e.target.value); setAbierto(true); if (valor) onElegir(''); }}
        onBlur={() => setTimeout(() => { setAbierto(false); setTexto(null); }, 150)}
      />
      {abierto && (lista.length > 0 || (onCrear && texto)) && (
        <ul className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-xl border border-border-color bg-surface py-1 shadow-lg" role="listbox">
          {lista.map((o) => (
            <li key={o.id} role="option" aria-selected={o.id === valor}>
              <button type="button" className="block w-full px-3 py-2 text-left text-sm text-text-dark hover:bg-background" onMouseDown={(e) => { e.preventDefault(); elegir(o.id); }}>{etiqueta(o)}</button>
            </li>
          ))}
          {onCrear && texto && (
            <li>
              <button type="button" className="block w-full px-3 py-2 text-left text-sm font-semibold text-primary hover:bg-background" onMouseDown={(e) => { e.preventDefault(); setAbierto(false); onCrear(texto); }}>Crear «{texto}»</button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
};

export default Buscador;
