import Dialog from '../components/ui/Dialog';
import PageHeader from '../components/ui/PageHeader';
import SearchInput from '../components/ui/SearchInput';
import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import imageCompression from 'browser-image-compression';
import Modal from '../components/ui/Modal';
import { toTitleCase } from '../utils/formatters';
import SharedUserAvatar from '../components/SharedUserAvatar';
import { useAuth } from '../context/AuthContext';

const EMPTY_CATALOG = { modules: [], extras: [], presets: {} };
const ROLE_HINTS = {
  ADMIN: 'Entra a todo y es quien administra el equipo y los ajustes.',
  EDITOR: 'Propone cotizaciones, tareas, bodega, catálogo, clientes y equipo.',
  CONSULTOR: 'Propone tareas, bodega, catálogo y clientes.'
};

const DEPARTMENT_LABELS = {
  ADMINISTRACION: 'Administración',
  OPERATIVO: 'Operativo',
  DIRECCION_COMERCIAL: 'Dirección / Comercial',
  LOGISTICA_TRANSPORTE: 'Logística / Transporte',
  COMERCIAL: 'Comercial',
};

const TeamSettings = () => {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [formData, setFormData] = useState({ nombre: '', username: '', position: '', email: '', password: '', role: 'EDITOR', department: 'ADMINISTRACION', isActive: true });
  const [messageModal, setMessageModal] = useState({ isOpen: false, title: '', content: '', type: 'info' });
  const [uploadingId, setUploadingId] = useState(null);
  const fileInputRef = useRef(null);
  const [selectedTargetUser, setSelectedTargetUser] = useState(null);
  // Catálogo de casillas y lo que propone cada rol: lo entrega el servidor para que haya una sola lista.
  const [catalog, setCatalog] = useState(EMPTY_CATALOG);
  const [permissions, setPermissions] = useState({});

  const isAdmin = currentUser?.role === 'ADMIN';

  const fetchUsers = async () => {
    try {
      const res = await axios.get('/api/users', { withCredentials: true });
      setUsers(Array.isArray(res.data) ? res.data : []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
    axios.get('/api/users/permission-catalog', { withCredentials: true })
      .then((res) => setCatalog({ ...EMPTY_CATALOG, ...res.data }))
      .catch((e) => console.error(e));
  }, []);

  const isAdminRole = formData.role === 'ADMIN';
  const isChecked = (key) => isAdminRole || permissions[key] === true;
  const extraAvailable = (extra) => isAdminRole || extra.requires.some((key) => permissions[key] === true);

  // Al cambiar el rol se proponen sus casillas; después se ajustan una por una.
  const handleRoleChange = (role) => {
    setFormData({ ...formData, role });
    setPermissions({ ...(catalog.presets[role] || {}) });
  };

  const togglePermission = (key) => {
    const next = { ...permissions, [key]: !permissions[key] };
    // Una casilla extra se apaga si se quita el módulo del que depende.
    for (const extra of catalog.extras) {
      if (!extra.requires.some((required) => next[required])) next[extra.key] = false;
    }
    setPermissions(next);
  };

  const openCreate = () => {
    setEditingUser(null);
    setFormData({ nombre: '', username: '', position: '', email: '', password: '', role: 'EDITOR', department: 'ADMINISTRACION', isActive: true });
    setPermissions({ ...(catalog.presets.EDITOR || {}) });
    setIsModalOpen(true);
  };

  const openEdit = (u) => {
    const { permissions: current, ...rest } = u;
    setEditingUser(u);
    setFormData({ ...rest, password: '' });
    setPermissions({ ...(current || catalog.presets[u.role] || {}) });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const dataToSubmit = { ...formData, modulePermissions: permissions };
      if (editingUser && !dataToSubmit.password) {
        delete dataToSubmit.password;
      }

      if (editingUser) {
        await axios.put(`/api/users/${editingUser.id}`, dataToSubmit, { withCredentials: true });
      } else {
        await axios.post('/api/users', dataToSubmit, { withCredentials: true });
      }
      setMessageModal({ isOpen: true, title: 'Éxito', content: `Usuario ${editingUser ? 'actualizado' : 'creado'} correctamente.`, type: 'success' });
      setIsModalOpen(false);
      fetchUsers();
    } catch (err) {
      setMessageModal({ isOpen: true, title: 'Error', content: err.response?.data?.error || 'No se pudo completar la acción.', type: 'error' });
    }
  };

  const handleToggleStatus = async (user) => {
    try {
      const { permissions: _current, ...rest } = user;
      await axios.put(`/api/users/${user.id}`, { ...rest, isActive: !user.isActive }, { withCredentials: true });
      fetchUsers();
    } catch (err) {
      console.error(err);
    }
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file || !selectedTargetUser) return;

    if (!file.type.startsWith('image/')) {
      return setMessageModal({ isOpen: true, title: 'Error', content: 'Por favor selecciona una imagen válida.', type: 'error' });
    }

    setUploadingId(selectedTargetUser.id);
    try {
      const options = { maxSizeMB: 0.3, maxWidthOrHeight: 800, useWebWorker: true };
      const compressedFile = await imageCompression(file, options);
      const formData = new FormData();
      formData.append('foto', compressedFile, file.name);

      await axios.post(`/api/users/${selectedTargetUser.id}/profile-picture`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        withCredentials: true
      });

      setMessageModal({ isOpen: true, title: 'Éxito', content: 'Foto de perfil actualizada.', type: 'success' });
      fetchUsers();
    } catch (err) {
      console.error(err);
      setMessageModal({ isOpen: true, title: 'Error', content: 'No se pudo cargar la imagen.', type: 'error' });
    } finally {
      setUploadingId(null);
      setSelectedTargetUser(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const filteredUsers = users.filter(u =>
    u.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (u.username || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (u.email || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <main className="ui-page flex-1 overflow-y-auto font-body">
      <Modal isOpen={messageModal.isOpen} onClose={() => setMessageModal({ ...messageModal, isOpen: false })} title={messageModal.title} type={messageModal.type}>{messageModal.content}</Modal>

      {/* User Form Modal */}
      {isModalOpen && (
        <Dialog onClose={() => setIsModalOpen(false)} title={editingUser ? 'Editar miembro de equipo' : 'Registrar nuevo miembro'} size="xl">
            <form onSubmit={handleSubmit}>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="ui-field-label">Nombre completo</label>
                  <input required type="text" autoComplete="new-password" value={formData.nombre} onChange={e => setFormData({ ...formData, nombre: e.target.value })} className="ui-input" />
                </div>
                <div>
                  <label className="ui-field-label">Usuario</label>
                  <input required type="text" autoComplete="new-password" value={formData.username} onChange={e => setFormData({ ...formData, username: e.target.value })} className="ui-input" />
                </div>
                <div>
                  <label className="ui-field-label">Cargo</label>
                  <input type="text" autoComplete="new-password" value={formData.position} onChange={e => setFormData({ ...formData, position: e.target.value })} className="ui-input" />
                </div>
                <div>
                  <label className="ui-field-label">Email (opcional)</label>
                  <input type="email" autoComplete="new-password" value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })} className="ui-input" />
                </div>
                <div>
                  <label className="ui-field-label">Rol de permisos</label>
                  <select data-testid="team-role" value={formData.role} onChange={e => handleRoleChange(e.target.value)} className="ui-input">
                    <option value="ADMIN">Administrador</option>
                    <option value="EDITOR">Editor</option>
                    <option value="CONSULTOR">Consultor</option>
                  </select>
                </div>
                <div>
                  <label className="ui-field-label">Departamento</label>
                  <select value={formData.department} onChange={e => setFormData({ ...formData, department: e.target.value })} className="ui-input">
                    <option value="ADMINISTRACION">Administración</option>
                    <option value="OPERATIVO">Operativo</option>
                    <option value="DIRECCION_COMERCIAL">Dirección / Comercial</option>
                    <option value="LOGISTICA_TRANSPORTE">Logística / Transporte</option>
                    <option value="COMERCIAL">Comercial</option>
                  </select>
                </div>
                <div>
                  <label className="ui-field-label">
                    {editingUser ? 'Nueva contraseña (opcional)' : 'Contraseña inicial'}
                  </label>
                  <input required={!editingUser} type="password" autoComplete="new-password" value={formData.password} onChange={e => setFormData({ ...formData, password: e.target.value })} className="ui-input" placeholder={editingUser ? "Clave temporal" : ""} />
                </div>
              </div>
                <div className="rounded-lg border border-border-color bg-zinc-50 p-4" data-testid="team-permissions">
                  <div className="flex items-baseline justify-between gap-4 mb-3">
                    <label className="ui-field-label">Permisos por módulo</label>
                    <p className="text-xs font-semibold text-zinc-500 text-right">{ROLE_HINTS[formData.role]}</p>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {catalog.modules.map((module) => (
                      <label key={module.key} className={`flex items-center gap-2 rounded-lg border bg-white px-3 py-2.5 text-sm transition-all ${isChecked(module.key) ? 'border-primary/40 text-zinc-900' : 'border-zinc-100 text-zinc-500'} ${isAdminRole ? 'cursor-default' : 'cursor-pointer hover:border-primary/40'}`}>
                        <input
                          type="checkbox"
                          data-permission={module.key}
                          className="h-4 w-4 accent-primary"
                          checked={isChecked(module.key)}
                          disabled={isAdminRole}
                          onChange={() => togglePermission(module.key)}
                        />
                        {module.label}
                      </label>
                    ))}
                  </div>
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {catalog.extras.filter(extraAvailable).map((extra) => (
                      <label key={extra.key} className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm transition-all ${isChecked(extra.key) ? 'border-alert/60 bg-alert/10 text-zinc-900' : 'border-zinc-100 bg-white text-zinc-500'} ${isAdminRole ? 'cursor-default' : 'cursor-pointer hover:border-alert/60'}`}>
                        <input
                          type="checkbox"
                          data-permission={extra.key}
                          className="mt-0.5 h-4 w-4 accent-alert"
                          checked={isChecked(extra.key)}
                          disabled={isAdminRole}
                          onChange={() => togglePermission(extra.key)}
                        />
                        <span>
                          {extra.label}
                        </span>
                      </label>
                    ))}
                  </div>
                  {isAdminRole && (
                    <p className="mt-3 text-xs font-semibold text-zinc-500">Un administrador entra a todo; sus casillas no se pueden desmarcar.</p>
                  )}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-5 mt-5 border-t border-border-color">
                <button type="button" onClick={() => setIsModalOpen(false)} className="ui-btn ui-btn-secondary">Cancelar</button>
                <button type="submit" className="ui-btn ui-btn-primary">
                  {editingUser ? 'Actualizar' : 'Guardar'}
                </button>
              </div>
            </form>
        </Dialog>
      )}

      <PageHeader title="Configuración de equipo" subtitle={`Acceso, roles y estado de cuenta. ${users.length} miembros registrados.`}>
        <SearchInput value={searchTerm} onChange={setSearchTerm} placeholder="Buscar por nombre o email..." />
        {isAdmin && (
          <button onClick={openCreate} className="ui-btn ui-btn-primary">
            <span className="material-symbols-outlined text-[18px]">person_add</span>
            Nuevo miembro
          </button>
        )}
      </PageHeader>

      <div className="ui-table-wrap">
        <table className="ui-table">
          <thead>
            <tr>
              <th>Nombre / Usuario</th>
              <th>Cargo / Email</th>
              <th>Rol / Depto</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filteredUsers.map(u => (
              <tr key={u.id} className={!u.isActive ? 'opacity-60' : ''}>
                <td>
                  <div className="flex items-center gap-3">
                    <div className="relative group/avatar">
                      <SharedUserAvatar user={u} size={36} className="border-zinc-100" />
                      {isAdmin && (
                        <button
                          disabled={uploadingId === u.id}
                          onClick={() => {
                            setSelectedTargetUser(u);
                            fileInputRef.current?.click();
                          }}
                          className="absolute inset-0 bg-zinc-900/40 text-white rounded-full flex items-center justify-center opacity-0 group-hover/avatar:opacity-100 transition-opacity cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[18px]">
                            {uploadingId === u.id ? 'sync' : 'photo_camera'}
                          </span>
                        </button>
                      )}
                    </div>
                    <div>
                      <div className="ui-cell-strong">{toTitleCase(u.nombre)}</div>
                      <div className="text-sm text-text-muted lowercase">@{u.username}</div>
                    </div>
                  </div>
                </td>
                <td>
                   <div className="text-sm text-text-dark">{toTitleCase(u.position) || 'Sin cargo'}</div>
                   <div className="text-sm text-text-muted lowercase">{u.email || 'Sin email'}</div>
                </td>
                <td>
                   <div className="grid grid-cols-[104px_1fr] items-center gap-4">
                     <span><span className="ui-badge ui-badge-info">{u.role}</span></span>
                     <span className="text-sm text-text-muted">{DEPARTMENT_LABELS[u.department] || toTitleCase((u.department || '').replace(/_/g, ' '))}</span>
                   </div>
                </td>
                <td>
                   <button
                     disabled={!isAdmin}
                     onClick={() => handleToggleStatus(u)}
                     className={`ui-badge ${u.isActive ? 'ui-badge-ok' : 'ui-badge-off'} ${!isAdmin ? 'cursor-default' : 'hover:opacity-80'}`}
                   >
                     {u.isActive ? 'ACTIVO' : 'INACTIVO'}
                   </button>
                </td>
                <td className="ui-cell-num">
                   {isAdmin && (
                     <button
                       onClick={() => openEdit(u)}
                       data-testid={`team-edit-${u.username}`}
                       className="ui-icon-btn ml-auto" aria-label="Editar"
                     >
                       <span className="material-symbols-outlined">edit</span>
                     </button>
                   )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleImageUpload}
        accept="image/*"
        className="hidden"
      />
    </main>
  );
};

export default TeamSettings;
