// Buscador único de las pantallas de lista.
const SearchInput = ({ value, onChange, placeholder = 'Buscar...', className = 'w-full sm:w-72' }) => (
  <div className={`relative ${className}`}>
    <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-text-muted" aria-hidden="true">search</span>
    <input
      type="search"
      className="ui-input"
      style={{ paddingLeft: 38 }}
      placeholder={placeholder}
      aria-label={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  </div>
);

export default SearchInput;
