import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import PageHeader from '../components/ui/PageHeader';
import SearchInput from '../components/ui/SearchInput';
import { useAuth } from '../context/AuthContext';
import { crm } from '../components/crm/crmApi';
import { Aviso } from '../components/crm/piezas';
import Tablero from '../components/crm/Tablero';
import Lista from '../components/crm/Lista';
import Seguimientos from '../components/crm/Seguimientos';
import Ficha from '../components/crm/Ficha';
import OportunidadForm from '../components/crm/OportunidadForm';

const PESTANAS = [
  { valor: 'tablero', nombre: 'Tablero', Pantalla: Tablero },
  { valor: 'oportunidades', nombre: 'Oportunidades', Pantalla: Lista },
  { valor: 'seguimientos', nombre: 'Seguimientos', Pantalla: Seguimientos }
];

// CRM: de la primera pregunta de una persona hasta su cotización aprobada.
const Crm = () => {
  const { user } = useAuth();
  const [parametros, setParametros] = useSearchParams();
  const [catalogos, setCatalogos] = useState(null);
  const [error, setError] = useState('');
  const [buscar, setBuscar] = useState('');
  const [nueva, setNueva] = useState(false);
  const [version, setVersion] = useState(0);
  const pestana = PESTANAS.find((p) => p.valor === parametros.get('vista')) || PESTANAS[0];
  const fichaId = parametros.get('oportunidad');

  useEffect(() => { crm.catalogos().then(setCatalogos).catch((fallo) => setError(fallo.message)); }, []);
  const cambiar = (clave, valor) => setParametros((actuales) => {
    const siguientes = new URLSearchParams(actuales);
    if (valor) siguientes.set(clave, valor); else siguientes.delete(clave);
    return siguientes;
  }, { replace: clave === 'vista' });
  const recargar = () => setVersion((v) => v + 1);

  return (
    <main className="flex h-full flex-1 flex-col overflow-hidden bg-background-light font-body">
      <div className="ui-page flex-1 overflow-auto">
        <PageHeader title="CRM" subtitle="Quién preguntó, en qué va y a quién hay que responderle hoy.">
          <SearchInput value={buscar} onChange={setBuscar} placeholder="Buscar por nombre, teléfono o evento..." />
          <button type="button" className="ui-btn ui-btn-primary" onClick={() => setNueva(true)} disabled={!catalogos} data-testid="crm-nueva">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
            Nueva oportunidad
          </button>
        </PageHeader>
        <nav className="mb-5 flex gap-1 border-b border-border-color" aria-label="Vistas del CRM">
          {PESTANAS.map((p) => (
            <button key={p.valor} type="button" onClick={() => cambiar('vista', p.valor === 'tablero' ? '' : p.valor)} data-testid={`crm-vista-${p.valor}`}
              aria-current={p.valor === pestana.valor ? 'page' : undefined}
              className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold transition-colors ${p.valor === pestana.valor ? 'border-accent text-text-dark' : 'border-transparent text-text-muted hover:text-text-dark'}`}>
              {p.nombre}
            </button>
          ))}
        </nav>
        <Aviso>{error}</Aviso>
        {catalogos && <pestana.Pantalla catalogos={catalogos} version={version} buscar={buscar} onAbrir={(id) => cambiar('oportunidad', id)} onCambio={recargar} />}
      </div>
      {catalogos && fichaId && <Ficha key={fichaId} id={fichaId} catalogos={catalogos} onClose={() => cambiar('oportunidad', '')} onCambio={recargar} />}
      {catalogos && nueva && (
        <OportunidadForm catalogos={catalogos} usuarioId={user?.id} onClose={() => setNueva(false)}
          onGuardada={(ficha) => { setNueva(false); recargar(); cambiar('oportunidad', ficha.id); }} />
      )}
    </main>
  );
};

export default Crm;
