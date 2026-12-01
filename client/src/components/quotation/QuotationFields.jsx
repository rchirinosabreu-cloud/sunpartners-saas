// Campos del constructor de cotizaciones: lista con escritura libre, buscador de equipo y selector de fecha.
import { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { matchesSearch } from '../../utils/formatters';
import Flatpickr from 'react-flatpickr';
import 'flatpickr/dist/flatpickr.css';
import 'flatpickr/dist/themes/light.css';

export const ComboBox = ({ label, value, options, onChange }) => {
  const [isManual, setIsManual] = useState(!options.includes(value) && value !== '' && value !== null);

  return (
    <div className="space-y-2">
      <label className="block text-[10px] font-black  tracking-widest text-zinc-400">{label}</label>
      <div className="flex gap-2">
        {!isManual ? (
          <select
            value={value}
            onChange={e => {
              if (e.target.value === 'CUSTOM') {
                setIsManual(true);
                onChange('');
              } else {
                onChange(e.target.value);
              }
            }}
            className="flex-1 border-2 border-zinc-100 rounded-lg p-3 font-bold bg-zinc-50 outline-none focus:border-primary transition-all text-xs"
          >
            {options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
            <option value="CUSTOM">[ Personalizado... ]</option>
          </select>
        ) : (
          <div className="flex-1 flex gap-2">
            <input
              type="text"
              autoFocus
              value={value}
              onChange={e => onChange(e.target.value)}
              className="flex-1 border-2 border-primary/30 rounded-lg p-3 font-bold bg-white outline-none focus:border-primary transition-all text-xs"
              placeholder="Especificar..."
            />
            <button
              type="button"
              onClick={() => { setIsManual(false); onChange(options[0]); }}
              className="bg-zinc-100 text-zinc-400 p-3 rounded-lg hover:bg-zinc-200 transition-all"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export const SearchableSelect = ({ value, options, onChange, placeholder = "Seleccionar equipo...", icon = "package_2" }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 150);
    return () => clearTimeout(timer);
  }, [search]);

  const containerRef = useRef(null);
  const dropdownRef = useRef(null);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 0 });

  const selectedItem = useMemo(() => options.find(opt => opt.id === value), [value, options]);

  const filteredOptions = useMemo(() => {
    return options.filter(opt =>
      matchesSearch(opt.nombre_comercial, debouncedSearch)
    );
  }, [options, debouncedSearch]);

  const updateCoords = () => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setCoords({
        top: rect.bottom + window.scrollY,
        left: rect.left + window.scrollX,
        width: rect.width
      });
    }
  };

  useEffect(() => {
    if (isOpen) {
      updateCoords();
      window.addEventListener('scroll', updateCoords, true);
      window.addEventListener('resize', updateCoords);
    }
    return () => {
      window.removeEventListener('scroll', updateCoords, true);
      window.removeEventListener('resize', updateCoords);
    };
  }, [isOpen]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target) &&
          dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="relative searchable-select flex-1" ref={containerRef}>
      <div
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full border-2 rounded-lg p-2.5 flex items-center justify-between cursor-pointer transition-all bg-zinc-50 ${isOpen ? 'border-primary shadow-sm bg-white' : 'border-zinc-100 hover:border-zinc-200'}`}
      >
        <div className="flex items-center gap-2 overflow-hidden">
          {icon && (
            <span className={`material-symbols-outlined text-[18px] shrink-0 ${selectedItem ? 'text-zinc-400' : 'text-zinc-300'}`}>
              {icon}
            </span>
          )}
          <span className={`text-xs font-bold truncate ${selectedItem ? 'text-zinc-900 ' : 'text-zinc-400'}`}>
            {selectedItem ? selectedItem.nombre_comercial : placeholder}
          </span>
        </div>
        <span className={`material-symbols-outlined text-zinc-400 text-[18px] transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}>
          expand_more
        </span>
      </div>

      {isOpen && createPortal(
        <div
          ref={dropdownRef}
          style={{
            position: 'absolute',
            top: `${coords.top + 8}px`,
            left: `${coords.left}px`,
            width: `${coords.width}px`,
          }}
          className="bg-white border-2 border-primary/20 rounded-[12px] shadow-2xl z-[200] overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        >
          <div className="p-3 border-b border-zinc-100 bg-zinc-50/50">
            <div className="relative">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 text-[16px]">search</span>
              <input
                autoFocus
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nombre..."
                className="w-full pl-9 pr-4 py-2 text-xs font-bold border-2 border-zinc-200 rounded-lg focus:outline-none focus:border-primary transition-all"
                onClick={(e) => e.stopPropagation()}
              />
            </div>
          </div>
          <div className="max-h-[300px] overflow-y-auto p-1 custom-scrollbar">
            {filteredOptions.length === 0 ? (
              <div className="p-6 text-center text-zinc-400 text-[10px] font-black  tracking-widest">No hay resultados</div>
            ) : (
              filteredOptions.map(opt => (
                <div
                  key={opt.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange(opt.id);
                    setIsOpen(false);
                    setSearch("");
                  }}
                  className={`p-3 rounded-lg cursor-pointer transition-all flex flex-col gap-0.5 hover:bg-zinc-50 ${value === opt.id ? 'bg-primary/5 border border-primary/10' : 'border border-transparent'}`}
                >
                  <span className="text-[11px] font-black text-zinc-900  tracking-tight">{opt.nombre_comercial}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-[9px] font-bold text-zinc-400 ">Stock: {opt.claseA + opt.claseB} und</span>
                    <span className="text-[9px] font-black text-primary">$ {opt.valor_alquiler.toLocaleString()}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export const BlindajeDatePicker = ({ id, label, value, onChange }) => {
  const config = {
    enableTime: true,
    dateFormat: "d/m/Y h:i K",
    time_24hr: false,
    allowInput: true,
    locale: { firstDayOfWeek: 1 },
    static: false,
    // v73.0: Prevent auto-close on select to allow time adjustment without flicker
    closeOnSelect: false
  };

  return (
    <div className="space-y-1">
      <label className="block text-[9px] font-black  text-zinc-400 tracking-tighter">{label}</label>
      <Flatpickr
        id={id}
        name={id}
        value={value}
        onChange={(dates) => {
          if (dates && dates.length > 0) {
            onChange(dates[0]);
          }
        }}
        options={config}
        className="w-full border-2 border-zinc-100 rounded p-2 text-xs font-black bg-white outline-none focus:border-primary transition-all"
        placeholder="Día/Mes/Año --:--"
      />
    </div>
  );
};
