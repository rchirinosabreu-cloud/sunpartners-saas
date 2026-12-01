// Cabecera única de pantalla: título, subtítulo y acciones. Todas las pantallas deben usarla
// para que los títulos midan y pesen lo mismo en toda la plataforma.
const PageHeader = ({ title, subtitle, children }) => (
  <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
    <div className="min-w-0">
      <h1 className="ui-page-title">{title}</h1>
      {subtitle && <p className="ui-page-subtitle">{subtitle}</p>}
    </div>
    {children && <div className="flex flex-wrap items-center gap-2 shrink-0">{children}</div>}
  </header>
);

export default PageHeader;
