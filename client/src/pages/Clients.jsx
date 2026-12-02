import PageHeader from '../components/ui/PageHeader';
import SearchInput from '../components/ui/SearchInput';
import StatusBadge from '../components/ui/StatusBadge';
import { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { can } from '../lib/permissions';
import Modal from '../components/ui/Modal';
import NewClientModal from '../components/modals/NewClientModal';
import ExtractoTercero from '../components/tesoreria/ExtractoTercero';
import { toTitleCase, matchesSearch } from '../utils/formatters';

const Clients = () => {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 150);
    return () => clearTimeout(timer);
  }, [searchTerm]);
  const [uiModal, setUiModal] = useState({ isOpen: false, title: '', content: '', type: 'info' });
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [clientToDelete, setClientToDelete] = useState(null);
  // Extracto de tesorería del cliente: solo para quien tiene el módulo de Tesorería.
  const [extractoDe, setExtractoDe] = useState(null);
  const { user } = useAuth();

  const fetchClients = async () => {
    try {
      const response = await axios.get('/api/clients', { withCredentials: true });
      setClients(response.data);
    } catch (error) {
      console.error('Error fetching clients:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchClients();
  }, []);

  const filteredClients = useMemo(() => {
    return clients.filter(c =>
      matchesSearch(c.razon_social || '', debouncedSearch) ||
      matchesSearch(c.nit_id || '', debouncedSearch) ||
      matchesSearch(c.email || '', debouncedSearch)
    );
  }, [clients, debouncedSearch]);

  const handleDelete = async (id) => {
    try {
      await axios.delete(`/api/clients/${id}`, { withCredentials: true });
      setUiModal({
        isOpen: true,
        title: 'Cliente Eliminado',
        content: 'El registro ha sido removido correctamente del directorio.',
        type: 'success'
      });
      fetchClients();
    } catch (error) {
      console.error('Error deleting client:', error);
      setUiModal({
        isOpen: true,
        title: 'Error al Eliminar',
        content: 'No se pudo completar la acción. Inténtalo de nuevo.',
        type: 'error'
      });
    } finally {
      setClientToDelete(null);
    }
  };

  return (
    <main className="flex-1 flex flex-col h-full bg-background-light overflow-hidden font-body">
      <Modal
        isOpen={uiModal.isOpen}
        onClose={() => setUiModal({ ...uiModal, isOpen: false })}
        title={uiModal.title}
        type={uiModal.type}
      >
        {uiModal.content}
      </Modal>

      <Modal
        isOpen={!!clientToDelete}
        onClose={() => setClientToDelete(null)}
        title="Confirmar Eliminación"
        type="warning"
        action={{
          label: 'Confirmar Eliminación',
          onClick: () => handleDelete(clientToDelete.id),
          color: 'danger'
        }}
      >
        ¿Estás seguro de eliminar a <span className="font-semibold text-zinc-900">{clientToDelete?.razon_social}</span>? Esta acción no se puede deshacer y el registro será archivado.
      </Modal>

      {extractoDe && <ExtractoTercero terceroId={extractoDe} onClose={() => setExtractoDe(null)} />}
      <NewClientModal
        isOpen={isClientModalOpen}
        onClose={() => { setIsClientModalOpen(false); setEditingClient(null); }}
        onClientCreated={() => { fetchClients(); setEditingClient(null); }}
        initialData={editingClient}
      />

      <div className="ui-page flex-1 overflow-auto">
        <PageHeader title="Directorio de Clientes" subtitle="Empresas, contactos y datos de facturación.">
          <SearchInput value={searchTerm} onChange={setSearchTerm} placeholder="Buscar por empresa, NIT o email..." />
          <button
            onClick={() => { setEditingClient(null); setIsClientModalOpen(true); }}
            className="ui-btn ui-btn-primary"
          >
            <span className="material-symbols-outlined text-[18px]">person_add</span>
            Nuevo cliente
          </button>
        </PageHeader>

        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th className="w-1/3">Empresa / Razón Social</th>
                <th className="w-1/4">NIT / Identificación</th>
                <th className="w-1/4">Contacto Principal</th>
                <th className="text-center w-32">Estado</th>
                <th className="ui-cell-num w-20"></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="5" className="ui-table-empty">Sincronizando base de clientes...</td></tr>
              ) : filteredClients.length === 0 ? (
                <tr><td colSpan="5" className="ui-table-empty">No se encontraron clientes registrados.</td></tr>
              ) : filteredClients.map((client) => (
                <tr key={client.id}>
                  <td>
                    <div className="ui-cell-strong flex items-center gap-2">
                      {toTitleCase(client.razon_social)}
                      {client.contacts?.length > 1 && (
                        <span className="ui-badge ui-badge-off">
                          +{client.contacts.length - 1} más
                        </span>
                      )}
                    </div>
                    <div className="text-sm text-text-muted mt-0.5 flex items-center gap-1">
                      <span className="material-symbols-outlined text-[12px]">mail</span>
                      {(client.contacts || []).find(c => c.isPrimary)?.email || client.email || 'Sin email'}
                    </div>
                  </td>
                  <td>
                    <span className="ui-cell-muted tabular-nums">
                      {client.nit_id || 'Pendiente'}
                    </span>
                  </td>
                  <td>
                    <div className="text-sm text-text-dark">{toTitleCase((client.contacts || []).find(c => c.isPrimary)?.name || client.responsable || 'No asignado')}</div>
                    <div className="text-sm text-text-muted mt-0.5">{toTitleCase(client.ciudad) || '-'}</div>
                  </td>
                  <td className="text-center">
                    <StatusBadge>ACTIVO</StatusBadge>
                  </td>
                  <td className="ui-cell-num">
                    <div className="flex items-center justify-end gap-2">
                      {can(user, 'tesoreria') && (
                        <button
                          onClick={(e) => { e.stopPropagation(); setExtractoDe(client.id); }}
                          className="ui-icon-btn"
                          title="Ver extracto de tesorería"
                          data-testid="cliente-extracto"
                        >
                          <span className="material-symbols-outlined">receipt_long</span>
                        </button>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingClient(client);
                          setIsClientModalOpen(true);
                        }}
                        className="ui-icon-btn"
                        title="Editar cliente"
                      >
                        <span className="material-symbols-outlined">edit</span>
                      </button>
                      {can(user, 'clientes-borrar') && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setClientToDelete(client);
                          }}
                          className="ui-icon-btn ui-danger"
                          title="Eliminar cliente"
                        >
                          <span className="material-symbols-outlined">delete</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
};

export default Clients;
