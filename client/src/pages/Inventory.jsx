import PageHeader from '../components/ui/PageHeader';
import SearchInput from '../components/ui/SearchInput';
import StatusBadge from '../components/ui/StatusBadge';
import { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import Modal from '../components/ui/Modal';
import { matchesSearch } from '../utils/formatters';

const API_URL = '/api';

const BodegaEnum = ['PRINCIPAL', 'AUXILIAR', 'CAPRIELLA', 'SHERYLANDIA'];
const SeccionEnum = [
  'CUARTO_1', 'CUARTO_2', 'CUARTO_3', 'CUARTO_4',
  'SALA', 'OFICINA', 'APTO', 'COCINA',
  'PATIO', 'HERRAMIENTAS', 'GENERAL'
];

const Inventory = () => {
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
  const [editingItem, setEditingItem] = useState(null);
  const [uiModal, setUiModal] = useState({ isOpen: false, title: '', content: '', type: 'info' });

  // Form state
  const [formData, setFormData] = useState({
    nombre: '',
    claseA: 0,
    claseB: 0,
    claseC: 0,
    bodega: 'PRINCIPAL',
    seccion: 'SALA',
    vlrUnitario: 0,
    observaciones: ''
  });

  const fetchItems = async () => {
    try {
      setLoading(true);
      const response = await axios.get(`${API_URL}/inventory/bodega`, { withCredentials: true });
      setItems(response.data);
    } catch (error) {
      console.error('Error fetching inventory:', error);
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

  const existenciaTotal = (parseInt(formData.claseA) || 0) + (parseInt(formData.claseB) || 0) + (parseInt(formData.claseC) || 0);
  const vlrTotal = existenciaTotal * (parseFloat(formData.vlrUnitario) || 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editingItem) {
        await axios.put(`${API_URL}/inventory/bodega/${editingItem.id}`, formData, { withCredentials: true });
      } else {
        await axios.post(`${API_URL}/inventory/bodega`, formData, { withCredentials: true });
      }
      setIsModalOpen(false);
      setEditingItem(null);
      resetForm();
      fetchItems();
      setUiModal({
        isOpen: true,
        title: 'Operación Exitosa',
        content: 'El inventario ha sido actualizado correctamente.',
        type: 'success'
      });
    } catch (error) {
      setUiModal({
        isOpen: true,
        title: 'Error de Guardado',
        content: error.response?.data?.error || error.message,
        type: 'error'
      });
    }
  };

  const handleEdit = (item) => {
    setEditingItem(item);
    setFormData({
      nombre: item.nombre,
      claseA: item.claseA,
      claseB: item.claseB,
      claseC: item.claseC,
      bodega: item.bodega,
      seccion: item.seccion,
      vlrUnitario: item.vlrUnitario,
      observaciones: item.observaciones || ''
    });
    setIsModalOpen(true);
  };

  const handleDelete = async (id) => {
    // Custom logic for delete confirmation would need a more complex modal or a separate confirm state
    // For now, keeping simple delete with success modal
    if (window.confirm('¿Estás seguro de archivar este artículo?')) {
      try {
        await axios.delete(`${API_URL}/inventory/${id}`, {
          data: { justification: 'Eliminado desde la interfaz' },
          withCredentials: true
        });
        fetchItems();
        setUiModal({
          isOpen: true,
          title: 'Artículo Archivado',
          content: 'El artículo ha sido removido del inventario activo.',
          type: 'success'
        });
      } catch (error) {
        setUiModal({ isOpen: true, title: 'Error', content: 'No se pudo archivar el artículo.', type: 'error' });
      }
    }
  };

  const resetForm = () => {
    setFormData({
      nombre: '',
      claseA: 0,
      claseB: 0,
      claseC: 0,
      bodega: 'PRINCIPAL',
      seccion: 'SALA',
      vlrUnitario: 0,
      observaciones: ''
    });
  };

  const filteredItems = useMemo(() => {
    return items.filter(item =>
      matchesSearch(item.nombre, debouncedSearch) ||
      matchesSearch(item.bodega, debouncedSearch)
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
        <PageHeader title="Inventario de Bodega" subtitle="Control de activos y costos maestros.">
          <SearchInput value={searchTerm} onChange={setSearchTerm} placeholder="Buscar por nombre o bodega..." />
          <button
            onClick={() => { resetForm(); setEditingItem(null); setIsModalOpen(true); }}
            className="ui-btn ui-btn-primary"
          >
            <span className="material-symbols-outlined text-[18px]">add</span>
            Nuevo artículo
          </button>
        </PageHeader>

        <div className="ui-table-wrap">
          <table className="ui-table ui-table-dense">
            <thead>
              <tr>
                <th className="w-[50px]">ID</th>
                <th className="max-w-[200px]">Nombre</th>
                <th className="w-[160px]">Clase (A|B|C)</th>
                <th className="w-[120px]">Bodega</th>
                <th className="w-[100px]">Sección</th>
                <th className="w-[110px]">Estado Op.</th>
                <th className="w-[100px] text-center">Estado (D/R)</th>
                <th className="w-[100px] ui-cell-num">Existencia Total</th>
                <th className="w-[120px] ui-cell-num">Vlr. Unitario</th>
                <th className="w-[140px] ui-cell-num">Vlr. Total</th>
                <th className="w-[150px]">Observaciones</th>
                <th className="w-[60px]"></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="11" className="ui-table-empty">Consultando motor de inventario...</td></tr>
              ) : filteredItems.length === 0 ? (
                <tr><td colSpan="11" className="ui-table-empty">No se encontraron artículos en la base de datos vinculada.</td></tr>
              ) : filteredItems.map((item, index) => (
                <tr key={item.id}>
                  <td className="ui-cell-muted">#{index + 1}</td>
                  <td className="ui-cell-strong max-w-[200px] truncate" title={item.nombre}>{item.nombre}</td>
                  <td>
                    <div className="flex items-center gap-1">
                      <span title="VIP" className="ui-badge ui-badge-ok">A:{item.claseA}</span>
                      <span title="Operativo" className="ui-badge ui-badge-info">B:{item.claseB}</span>
                      <span title="Dañado/Taller" className="ui-badge ui-badge-bad">C:{item.claseC}</span>
                    </div>
                  </td>
                  <td className="ui-cell-muted ui-cell-strong">{item.bodega}</td>
                  <td className="ui-cell-muted ui-cell-strong">{(item.seccion || 'GENERAL').replace('_', ' ')}</td>
                  <td>
                    <StatusBadge>{item.estado}</StatusBadge>
                  </td>
                  <td className="text-center">
                    <span className="ui-badge ui-badge-off">
                      {item.disponibles}/{item.enReparacion}
                    </span>
                  </td>
                  <td className="ui-cell-num">{item.existenciaTotal}</td>
                  <td className="ui-cell-num ui-cell-muted">${item.vlrUnitario.toLocaleString()}</td>
                  <td className="ui-cell-num ui-cell-strong">${(item.vlrTotal || 0).toLocaleString()}</td>
                  <td className="ui-cell-muted truncate max-w-[150px]">{item.observaciones || '-'}</td>
                  <td className="ui-cell-num">
                    <div className="flex items-center justify-end">
                      <button onClick={() => handleEdit(item)} className="ui-icon-btn" aria-label="Editar">
                        <span className="material-symbols-outlined text-[18px]">edit</span>
                      </button>
                      <button onClick={() => handleDelete(item.id)} className="ui-icon-btn ui-danger" aria-label="Archivar">
                        <span className="material-symbols-outlined text-[18px]">archive</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal / Sidebar for Create-Edit */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/20 backdrop-blur-sm z-50 flex justify-end">
          <div className="w-[450px] bg-white h-full border-l border-zinc-200 flex flex-col animate-in slide-in-from-right duration-300 shadow-none">
            <div className="h-16 flex items-center justify-between px-6 border-b border-zinc-200 bg-zinc-50">
              <h3 className="font-semibold text-lg text-zinc-900">
                {editingItem ? 'Editar Artículo' : 'Nuevo Artículo Maestro'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-zinc-500 hover:text-zinc-900 transition-colors">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-auto p-6 flex flex-col gap-5">
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-zinc-600">Nombre del Artículo *</label>
                <input required name="nombre" value={formData.nombre} onChange={handleInputChange} className="h-9 px-3 border border-zinc-200 rounded focus:border-primary transition-colors" />
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-medium text-zinc-600">Clase A (VIP) *</label>
                  <input required type="number" name="claseA" value={formData.claseA} onChange={handleInputChange} className="h-9 px-3 border border-zinc-200 rounded focus:border-primary" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-medium text-zinc-600">Clase B (OP) *</label>
                  <input required type="number" name="claseB" value={formData.claseB} onChange={handleInputChange} className="h-9 px-3 border border-zinc-200 rounded focus:border-primary" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-medium text-zinc-600">Clase C (Taller) *</label>
                  <input required type="number" name="claseC" value={formData.claseC} onChange={handleInputChange} className="h-9 px-3 border border-zinc-200 rounded focus:border-primary" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-medium text-zinc-600">Estado Operacional *</label>
                  <select name="estado" value={formData.estado} onChange={handleInputChange} className="h-9 px-2 border border-zinc-200 rounded focus:border-primary bg-white  text-xs font-bold">
                    <option value="ACTIVO">ACTIVO</option>
                    <option value="MANTENIMIENTO">MANTENIMIENTO</option>
                    <option value="DANADO">DANADO</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-medium text-zinc-600">Bodega *</label>
                  <select name="bodega" value={formData.bodega} onChange={handleInputChange} className="h-9 px-2 border border-zinc-200 rounded focus:border-primary bg-white  text-xs">
                    {BodegaEnum.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-medium text-zinc-600">Sección *</label>
                  <select name="seccion" value={formData.seccion} onChange={handleInputChange} className="h-9 px-2 border border-zinc-200 rounded focus:border-primary bg-white  text-xs">
                    {SeccionEnum.map(s => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-zinc-600">Valor Unitario ($) *</label>
                <input required type="number" name="vlrUnitario" value={formData.vlrUnitario} onChange={handleInputChange} className="h-9 px-3 border border-zinc-200 rounded focus:border-primary" />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-zinc-600">Observaciones</label>
                <textarea name="observaciones" value={formData.observaciones} onChange={handleInputChange} rows="3" className="p-3 border border-zinc-200 rounded focus:border-primary resize-none"></textarea>
              </div>

              {/* Summary Area */}
              <div className="mt-4 p-4 bg-primary rounded border border-zinc-800 flex flex-col gap-2 shadow-none">
                <div className="flex justify-between text-zinc-500 text-sm">
                  <span>Existencia Total:</span>
                  <span className="text-white font-medium">{existenciaTotal} uds</span>
                </div>
                <div className="flex justify-between items-center text-white">
                  <span className="text-sm font-semibold">Valor Total Calculado:</span>
                  <span className="text-xl font-bold text-primary">${vlrTotal.toLocaleString()}</span>
                </div>
              </div>

              <div className="mt-auto flex gap-3 pt-6">
                <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 h-10 border border-zinc-200 text-zinc-900 font-medium rounded hover:bg-zinc-50 transition-colors">
                  Cancelar
                </button>
                <button type="submit" className="flex-2 h-10 bg-primary text-white font-semibold rounded hover:bg-primary-hover transition-colors">
                  {editingItem ? 'Actualizar Artículo' : 'Guardar Artículo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
};

export default Inventory;
