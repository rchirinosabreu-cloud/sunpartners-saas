import { useMemo, useState } from 'react';
import Columna from './Columna';
import { ordenarFilas, siguienteOrden } from './orden';
import axios from 'axios';
import Dialog, { useCierreConAviso } from '../ui/Dialog';
import StatusBadge from '../ui/StatusBadge';
import { matchesSearch } from '../../utils/formatters';
import { SiRegistra } from './permisos';

const PAPELES = [['esCliente', 'Cliente'], ['esProveedor', 'Proveedor'], ['esVendedor', 'Vendedor'], ['esComunidad', 'Comunidad']];
const VACIO = { nit_id: '', razon_social: '', esCliente: true, esProveedor: false, esVendedor: false, esComunidad: false, comisionPct: '', telefono: '', email: '' };
const POR_PAGINA = 15;

const Tarjeta = ({ titulo, valor }) => (
  <div className="ui-card p-4"><p className="ui-label">{titulo}</p><p className="mt-1 text-right text-xl font-semibold tabular-nums text-text-dark">{valor}</p></div>
);

// Dígito de verificación de la DIAN, calculado mientras se escribe el NIT.
const digitoVerificacion = (nit) => {
  const digitos = String(nit || '').replace(/\D/g, '');
  if (!digitos) return '';
  const pesos = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43];
  let suma = 0;
  for (let i = 0; i < digitos.length; i += 1) suma += Number(digitos[digitos.length - 1 - i]) * pesos[i % pesos.length];
  const r = suma % 11;
  return String(r < 2 ? r : 11 - r);
};

// El formulario de tercero de Qoda: el mismo para crear y para editar.
export const FichaTercero = ({ tercero, onClose: cerrarSinAviso, onSaved, inicial = {} }) => {
  const { cerrar: onClose, alEditar } = useCierreConAviso(cerrarSinAviso);
  const [form, setForm] = useState(tercero
    ? { nit_id: tercero.nit_id || tercero.nitTesoreria || '', razon_social: (tercero.razon_social || '').toUpperCase(), esCliente: tercero.esCliente, esProveedor: tercero.esProveedor, esVendedor: tercero.esVendedor, esComunidad: tercero.esComunidad, comisionPct: tercero.comisionPct ?? '', telefono: tercero.telefono || '', email: tercero.email || '' }
    : { ...VACIO, ...inicial, razon_social: (inicial.razon_social || '').toUpperCase() });
  const [error, setError] = useState('');
  const campo = (clave) => ({ value: form[clave], onChange: (e) => setForm({ ...form, [clave]: e.target.value }) });
  const dv = digitoVerificacion(form.nit_id);
  const guardar = async () => {
    setError('');
    const cuerpo = { ...form, comisionPct: form.esVendedor ? form.comisionPct : '' };
    // El NIT que solo vive en tesorería no se manda si no cambió, para no chocar con el de Clientes.
    if (tercero && !tercero.nit_id && form.nit_id === (tercero.nitTesoreria || '')) delete cuerpo.nit_id;
    try {
      const { data } = tercero
        ? await axios.put(`/api/tesoreria/terceros/${tercero.id}`, cuerpo, { withCredentials: true })
        : await axios.post('/api/tesoreria/terceros', cuerpo, { withCredentials: true });
      onSaved(data);
    } catch (fallo) {
      setError(fallo.response?.data?.error || 'No se pudo guardar.');
    }
  };
  return (
    <Dialog onClose={onClose} onEdit={alEditar} title={tercero ? 'Editar tercero' : 'Nuevo tercero'} icon="group" size="md"
      footer={(
        <>
          {error && <p className="mr-auto text-sm font-semibold text-brand-alert" role="alert">{error}</p>}
          <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cancelar</button>
          <button type="button" className="ui-btn ui-btn-primary" data-testid="tes-tercero-guardar" onClick={guardar}>{tercero ? 'Guardar cambios' : 'Guardar'}</button>
        </>
      )}>
      <div className="space-y-4">
        <div><label className="ui-field-label" htmlFor="ter-nitcc">NIT / CC</label>
          <div className="flex items-center gap-2"><input id="ter-nitcc" className="ui-input" placeholder="Sin puntos ni guión" {...campo('nit_id')} />{dv && <span className="ui-badge ui-badge-info whitespace-nowrap" title="Dígito de verificación DIAN">DV {dv}</span>}</div></div>
        <div><label className="ui-field-label" htmlFor="ter-rs">Razón Social *</label><input id="ter-rs" className="ui-input" data-testid="tes-tercero-nombre" value={form.razon_social} onChange={(e) => setForm({ ...form, razon_social: e.target.value.toUpperCase() })} autoFocus={!tercero} /></div>
        {[['esCliente', 'Es cliente'], ['esProveedor', 'Es proveedor'], ['esVendedor', 'Es vendedor'], ['esComunidad', 'Es comunidad']].map(([clave, etiqueta]) => (
          <label key={clave} className="flex items-center gap-2 text-sm text-text-dark"><input type="checkbox" checked={!!form[clave]} onChange={(e) => setForm({ ...form, [clave]: e.target.checked, ...(clave === 'esVendedor' && !e.target.checked ? { comisionPct: '' } : {}) })} />{etiqueta}</label>
        ))}
        {form.esVendedor && <div><label className="ui-field-label" htmlFor="ter-comision">Comisión %</label><input id="ter-comision" type="number" min="0" max="100" step="0.01" className="ui-input" placeholder="Ej: 5" {...campo('comisionPct')} /></div>}
        <div><label className="ui-field-label" htmlFor="ter-telefono">Teléfono</label><input id="ter-telefono" type="tel" className="ui-input" placeholder="Ej: 3001234567" {...campo('telefono')} /></div>
        <div><label className="ui-field-label" htmlFor="ter-correo">Correo electrónico</label><input id="ter-correo" type="email" className="ui-input" placeholder="Ej: nombre@empresa.com" {...campo('email')} /></div>
      </div>
    </Dialog>
  );
};

const ORDEN_TERCEROS = { nit_id: (t) => t.nit_id || t.nitTesoreria || '', activo: (t) => t.activoTesoreria !== false };

const Terceros = ({ terceros, busqueda, onExtracto, onChanged }) => {
  const [rol, setRol] = useState('');
  const [estado, setEstado] = useState('');
  const [ficha, setFicha] = useState(null);
  const [pagina, setPagina] = useState(1);
  const [aviso, setAviso] = useState('');
  const [orden, setOrden] = useState({ campo: 'razon_social', asc: true });
  const col = { orden, onOrdenar: (campo) => setOrden(siguienteOrden(orden, campo)) };
  const filtrados = useMemo(() => terceros.filter((t) => (!rol || t[rol])
    && (!estado || (estado === 'activos') === (t.activoTesoreria !== false))
    && (!busqueda || matchesSearch(`${t.razon_social} ${t.nit_id || ''} ${t.nitTesoreria || ''} ${t.email || ''}`, busqueda))), [terceros, rol, estado, busqueda]);
  const filas = ordenarFilas(filtrados, orden, ORDEN_TERCEROS);
  const paginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA));
  const actual = Math.min(pagina, paginas);
  const cuantos = (clave) => filtrados.filter((t) => t[clave]).length;
  const filtrar = (poner) => (e) => { poner(e.target.value); setPagina(1); };
  const alternar = async (t) => {
    const activo = t.activoTesoreria === false;
    try { await axios.put(`/api/tesoreria/terceros/${t.id}`, { activo }, { withCredentials: true }); setAviso(activo ? 'Tercero activado' : 'Tercero desactivado'); onChanged(); } catch (fallo) { setAviso(fallo.response?.data?.error || 'Error'); }
  };
  return (
    <>
      {ficha && <FichaTercero tercero={ficha === 'nuevo' ? null : ficha} onClose={() => setFicha(null)} onSaved={() => { setAviso(ficha === 'nuevo' ? 'Tercero creado' : 'Tercero actualizado'); setFicha(null); onChanged(); }} />}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tarjeta titulo="Total" valor={filtrados.length} />
        <Tarjeta titulo="Clientes" valor={cuantos('esCliente')} />
        <Tarjeta titulo="Proveedores" valor={cuantos('esProveedor')} />
        <Tarjeta titulo="Vendedores" valor={cuantos('esVendedor')} />
        <Tarjeta titulo="Activos" valor={filtrados.filter((t) => t.activoTesoreria !== false).length} />
      </div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-text-dark">Terceros</h2>
        {aviso && <p className="ml-auto text-sm text-text-muted" role="status">{aviso}</p>}
        <SiRegistra><button type="button" className="ui-btn ui-btn-primary" data-testid="tes-tercero-nuevo" onClick={() => setFicha('nuevo')}>+ Nuevo Tercero</button></SiRegistra>
      </div>
      <div className="ui-card mb-4 flex flex-wrap items-end gap-3 p-3">
        <div><label className="ui-field-label">Rol</label>
          <select className="ui-input min-w-40" value={rol} onChange={filtrar(setRol)}>
            <option value="">Todos los roles</option>
            {PAPELES.slice(0, 3).map(([clave, etiqueta]) => <option key={clave} value={clave}>{etiqueta}</option>)}
          </select></div>
        <div><label className="ui-field-label">Estado</label>
          <select className="ui-input min-w-40" value={estado} onChange={filtrar(setEstado)}>
            <option value="">Activos e inactivos</option>
            <option value="activos">Activos</option>
            <option value="inactivos">Inactivos</option>
          </select></div>
      </div>
      <div className="ui-table-wrap">
        <table className="ui-table">
          <thead><tr><Columna {...col} campo="nit_id">NIT / CC</Columna><Columna {...col} campo="razon_social">Razón Social</Columna><th>Roles</th><th>Comisión</th><th>Contacto</th><Columna {...col} campo="activo">Estado</Columna><th>Acciones</th></tr></thead>
          <tbody>
            {filas.length === 0 && <tr><td colSpan="7" className="ui-table-empty">Sin resultados</td></tr>}
            {filas.slice((actual - 1) * POR_PAGINA, actual * POR_PAGINA).map((t) => {
              const activo = t.activoTesoreria !== false;
              return (
                <tr key={t.id} data-testid="tes-tercero-fila">
                  <td className="ui-cell-muted">{t.nit_id || t.nitTesoreria || '—'}</td>
                  <td className="ui-cell-strong">{t.razon_social || '—'}</td>
                  <td>{PAPELES.filter(([clave]) => t[clave]).map(([, etiqueta]) => etiqueta).join(' · ') || '—'}</td>
                  <td>{t.esVendedor && t.comisionPct ? `${t.comisionPct}%` : '—'}</td>
                  <td className="ui-cell-muted">{[t.telefono, t.email].filter(Boolean).join(' · ') || '—'}</td>
                  <td><StatusBadge tone={activo ? 'ok' : 'off'}>{activo ? 'ACTIVO' : 'INACTIVO'}</StatusBadge></td>
                  <td>
                    <div className="flex gap-1">
                      <button type="button" className="ui-icon-btn" title="Extracto de cuenta" aria-label="Extracto de cuenta" onClick={() => onExtracto(t.id)}><span className="material-symbols-outlined">description</span></button>
                      <SiRegistra><button type="button" className="ui-icon-btn" title="Editar" aria-label="Editar" onClick={() => setFicha(t)}><span className="material-symbols-outlined">edit_square</span></button></SiRegistra>
                      <SiRegistra><button type="button" className={`ui-icon-btn ${activo ? 'text-brand-alert' : ''}`} title={activo ? 'Desactivar' : 'Activar'} aria-label={activo ? 'Desactivar' : 'Activar'} onClick={() => alternar(t)}><span className="material-symbols-outlined">power_settings_new</span></button></SiRegistra>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {paginas > 1 && (
        <div className="mt-3 flex items-center justify-center gap-3 text-sm">
          <button type="button" className="ui-btn ui-btn-secondary" disabled={actual <= 1} onClick={() => setPagina(actual - 1)}>« Anterior</button>
          <span className="text-text-muted">Página {actual} de {paginas}</span>
          <button type="button" className="ui-btn ui-btn-secondary" disabled={actual >= paginas} onClick={() => setPagina(actual + 1)}>Siguiente »</button>
        </div>
      )}
    </>
  );
};

export default Terceros;
