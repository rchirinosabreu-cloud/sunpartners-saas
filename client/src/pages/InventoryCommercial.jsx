import Dialog from '../components/ui/Dialog';
import PageHeader from '../components/ui/PageHeader';
import SearchInput from '../components/ui/SearchInput';
import StatusBadge from '../components/ui/StatusBadge';
import { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import Modal from '../components/ui/Modal';
import CompositionModal from '../components/modals/CompositionModal';
import { matchesSearch } from '../utils/formatters';
import { confirmDialog } from '../components/ui/ConfirmDialog';

const API_URL = '/api';

const InventoryCommercial = () => {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 150);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isCompositionModalOpen, setIsCompositionModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [uiModal, setUiModal] = useState({ isOpen: false, title: '', content: '', type: 'info' });

  // Form state
  const [formData, setFormData] = useState({
    nombre_comercial: '',
    valor_alquiler: 0,
    claseA: 0,
    claseB: 0,
    claseC: 0,
    isExternal: false,
    isComposition: false,
    vendorCost: 0,
    estado: 'ACTIVO'
  });

  const fetchItems = async () => {
    try {
      setLoading(true);
      const response = await axios.get(`${API_URL}/inventory/commercial`, { withCredentials: true });
      setItems(response.data);
    } catch (error) {
      console.error('Error fetching commercial inventory:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchItems();
  }, []);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editingItem) {
        await axios.put(`${API_URL}/inventory/commercial/${editingItem.id}`, formData, { withCredentials: true });
      } else {
        await axios.post(`${API_URL}/inventory/commercial`, formData, { withCredentials: true });
      }
      setIsModalOpen(false);
      setEditingItem(null);
      fetchItems();
      setUiModal({
        isOpen: true,
        title: 'Operación Exitosa',
        content: editingItem ? 'El catálogo comercial ha sido actualizado.' : 'Nuevo ítem añadido al catálogo comercial.',
        type: 'success'
      });
    } catch (error) {
      const errorMsg = error.response?.data?.error || error.response?.data?.message || error.message;
      setUiModal({
        isOpen: true,
        title: 'Error de Guardado',
        content: `No se pudo procesar la solicitud: ${errorMsg}`,
        type: 'error'
      });
    }
  };

  const handleEdit = (item) => {
    setEditingItem(item);
    if (item.isComposition) {
      setIsCompositionModalOpen(true);
    } else {
      setFormData({
        nombre_comercial: item.nombre_comercial,
        valor_alquiler: item.valor_alquiler,
        claseA: item.claseA,
        claseB: item.claseB,
        claseC: item.claseC,
        isExternal: item.isExternal || false,
        isComposition: item.isComposition || false,
        vendorCost: item.vendorCost || 0,
        estado: item.estado
      });
      setIsModalOpen(true);
    }
  };

  const handleSaveComposition = async (compData) => {
    try {
      const payload = {
        nombre_comercial: compData.customName,
        valor_alquiler: compData.precio_pactado,
        isComposition: true,
        isExternal: false, // Compositions are usually internal
        compositions: compData.items.map(it => ({
          componentCatalogItemId: it.componentCatalogItemId,
          warehouseItemId: it.warehouseItemId,
          quantity: it.quantity
        }))
      };

      if (editingItem) {
        await axios.put(`${API_URL}/inventory/commercial/${editingItem.id}`, payload, { withCredentials: true });
      } else {
        await axios.post(`${API_URL}/inventory/commercial`, payload, { withCredentials: true });
      }

      fetchItems();
      setUiModal({
        isOpen: true,
        title: 'Operación Exitosa',
        content: editingItem ? 'La composición ha sido actualizada.' : 'Nueva composición añadida al catálogo.',
        type: 'success'
      });
    } catch (error) {
       const errorMsg = error.response?.data?.error || error.response?.data?.message || error.message;
       setUiModal({
         isOpen: true,
         title: 'Error de Guardado',
         content: `No se pudo procesar la solicitud: ${errorMsg}`,
         type: 'error'
       });
    }
  };

  const handleCreate = () => {
    setEditingItem(null);
    setFormData({
      nombre_comercial: '',
      valor_alquiler: 0,
      claseA: 0,
      claseB: 0,
      claseC: 0,
      isExternal: true, // Focus on external services from this view
      isComposition: false,
      vendorCost: 0,
      estado: 'ACTIVO'
    });
    setIsModalOpen(true);
  };

  const handleCreateComposition = () => {
    setEditingItem(null);
    setIsCompositionModalOpen(true);
  };

  const handleDelete = async (id) => {
    if (!(await confirmDialog({ title: 'Eliminar del catálogo', message: '¿Seguro que quieres eliminar este servicio del catálogo?' }))) return;
    try {
      await axios.post(`${API_URL}/inventory/soft-delete/${id}`, {
        type: 'Commercial',
        justification: 'Eliminado desde el gestor de catálogo comercial.'
      }, { withCredentials: true });
      fetchItems();
      setUiModal({
        isOpen: true,
        title: 'Eliminado',
        content: 'El ítem ha sido removido del catálogo comercial.',
        type: 'success'
      });
    } catch (error) {
      const errorMsg = error.response?.data?.error || error.response?.data?.message || error.message;
      setUiModal({
        isOpen: true,
        title: 'Error',
        content: `Error al intentar eliminar: ${errorMsg}`,
        type: 'error'
      });
    }
  };

  const filteredItems = useMemo(() => {
    return items.filter(item =>
      matchesSearch(item.nombre_comercial, debouncedSearch) ||
      (item.bodega?.nombre && matchesSearch(item.bodega.nombre, debouncedSearch))
    );
  }, [items, debouncedSearch]);

  return (
    <main className="flex-1 flex flex-col h-full relative overflow-hidden font-body bg-white">
      <Modal
        isOpen={uiModal.isOpen}
        onClose={() => setUiModal({ ...uiModal, isOpen: false })}
        title={uiModal.title}
        type={uiModal.type}
      >
        {uiModal.content}
      </Modal>

      <div className="ui-page flex-1 overflow-auto">
        <PageHeader title="Catálogo Comercial" subtitle="Gestión de ventas y precios de renta.">
          <SearchInput value={searchTerm} onChange={setSearchTerm} placeholder="Buscar en el catálogo..." />
          <button onClick={handleCreateComposition} className="ui-btn ui-btn-secondary">
            <span className="material-symbols-outlined text-[18px]">auto_awesome</span>
            Nueva composición
          </button>
          <button onClick={handleCreate} className="ui-btn ui-btn-primary">
            <span className="material-symbols-outlined text-[18px]">add</span>
            Nuevo ítem
          </button>
        </PageHeader>

        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>Nombre Comercial</th>
                <th className="w-[120px]">Origen</th>
                <th className="w-[180px]">Disponibilidad (A|B)</th>
                <th className="w-[120px]">Estado</th>
                <th className="w-[150px] ui-cell-num">Precio Alquiler</th>
                <th className="w-[150px]">Ref. Bodega</th>
                <th className="w-[100px]"></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="6" className="ui-table-empty">Cargando catálogo comercial...</td></tr>
              ) : filteredItems.length === 0 ? (
                <tr><td colSpan="6" className="ui-table-empty">No hay ítems registrados en el catálogo.</td></tr>
              ) : filteredItems.map((item) => (
                <tr key={item.id}>
                  <td className="ui-cell-strong">
                    <div className="flex items-center gap-2">
                       <span className="material-symbols-outlined text-[18px] text-zinc-400">
                          {item.isComposition ? 'auto_awesome' : 'package_2'}
                       </span>
                       {item.nombre_comercial}
                       {item.isExternal && <span className="ui-badge ui-badge-info">EXTERNO</span>}
                    </div>
                  </td>
                  <td>
                    <StatusBadge tone={item.isExternal ? 'info' : 'off'}>{item.isExternal ? 'Terceros' : 'Bodega propia'}</StatusBadge>
                  </td>
                  <td>
                    <div className="flex items-center gap-2">
                       <span className="ui-badge ui-badge-ok">A: {item.claseA}</span>
                       <span className="ui-badge ui-badge-info">B: {item.claseB}</span>
                    </div>
                  </td>
                  <td>
                    <StatusBadge>{item.estado}</StatusBadge>
                  </td>
                  <td className="ui-cell-num ui-cell-strong">
                    ${item.valor_alquiler.toLocaleString('es-CO', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="ui-cell-muted">
                    {item.bodega?.nombre}
                  </td>
                  <td className="ui-cell-num">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => handleEdit(item)} className="ui-icon-btn" aria-label="Editar">
                        <span className="material-symbols-outlined">edit</span>
                      </button>
                      <button onClick={() => handleDelete(item.id)} className="ui-icon-btn ui-danger" aria-label="Eliminar">
                        <span className="material-symbols-outlined">delete</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <CompositionModal
        isOpen={isCompositionModalOpen}
        onClose={() => {
          setIsCompositionModalOpen(false);
          setEditingItem(null);
        }}
        onSave={handleSaveComposition}
        initialData={editingItem ? {
          ...editingItem,
          precio_pactado: editingItem.valor_alquiler,
          precio_dia_adicional: editingItem.valor_alquiler * 0.5
        } : null}
        title={editingItem ? "Editar composición maestra" : "Crear composición maestra"}
      />

      {/* Sidebar for Edit */}
      {isModalOpen && (
        <Dialog onClose={() => setIsModalOpen(false)} title={'Ajuste de catálogo'} size="lg">
            <form onSubmit={handleSubmit} className="flex flex-col gap-5">
              <div className="flex flex-col">
                <label className="ui-field-label">Nombre comercial</label>
                <input required name="nombre_comercial" value={formData.nombre_comercial} onChange={handleInputChange} className="h-11 px-4 border border-zinc-100 rounded-sm focus:border-primary outline-none transition-all font-bold text-lg" />
              </div>

              <div className="grid grid-cols-2 gap-4">
                  <div className="flex flex-col">
                    <label className="ui-field-label">Precio de renta sugerido</label>
                    <input required type="number" name="valor_alquiler" value={formData.valor_alquiler} onChange={handleInputChange} className="h-11 px-4 border border-zinc-100 rounded-sm focus:border-primary outline-none text-xl font-semibold text-primary" />
                  </div>
                  <div className="flex flex-col">
                    <label className="ui-field-label">Costo base del proveedor</label>
                    <input type="number" name="vendorCost" value={formData.vendorCost} onChange={handleInputChange} className="h-11 px-4 border border-zinc-100 rounded-sm focus:border-primary outline-none text-xl font-semibold text-zinc-500 bg-zinc-50" />
                  </div>
              </div>

              <div className="flex items-center gap-3 px-4 py-3 bg-zinc-50 rounded-lg border border-border-color">
                  <input
                    type="checkbox"
                    id="isExternalEdit"
                    checked={formData.isExternal}
                    onChange={e => setFormData({...formData, isExternal: e.target.checked})}
                    className="size-5 accent-blue-500 rounded border-zinc-300"
                  />
                  <div>
                      <label htmlFor="isExternalEdit" className="text-sm font-semibold text-text-dark cursor-pointer">Servicio de terceros (externo)</label>
                      <p className="text-xs text-text-muted mt-0.5">Activa este check para servicios que no requieren stock físico de bodega.</p>
                  </div>
              </div>

              {!formData.isExternal && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <span className="ui-field-label">Estado operacional (sincronizado con bodega)</span>
                      <div className="grid grid-cols-3 gap-2">
                        {['ACTIVO', 'MANTENIMIENTO', 'DANADO'].map(est => (
                          <button
                            key={est}
                            type="button"
                            onClick={() => setFormData({...formData, estado: est})}
                            className={`ui-btn ${formData.estado === est ? 'ui-btn-primary' : 'ui-btn-secondary'}`}
                            style={{ padding: '0 8px', fontSize: 12 }}
                          >
                            {{ ACTIVO: 'Activo', MANTENIMIENTO: 'Mantenim.', DANADO: 'Dañado' }[est]}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <span className="ui-field-label">Existencias disponibles</span>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex items-center gap-2 text-sm text-text-muted">
                          A
                          <input type="number" name="claseA" value={formData.claseA} onChange={handleInputChange} />
                        </label>
                        <label className="flex items-center gap-2 text-sm text-text-muted">
                          B
                          <input type="number" name="claseB" value={formData.claseB} onChange={handleInputChange} />
                        </label>
                      </div>
                      <p className="text-xs text-text-muted mt-1.5">Cualquier cambio en cantidades impacta el stock de Bodega.</p>
                    </div>
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-5 border-t border-border-color">
                <button type="button" onClick={() => setIsModalOpen(false)} className="ui-btn ui-btn-secondary">Cancelar</button>
                <button type="submit" className="ui-btn ui-btn-primary">
                  Guardar cambios
                </button>
              </div>
            </form>
        </Dialog>
      )}
    </main>
  );
};

export default InventoryCommercial;
