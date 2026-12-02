import { useMemo, useState } from 'react';
import Columna from './Columna';
import { ordenarFilas, siguienteOrden } from './orden';
import axios from 'axios';
import Dialog from '../ui/Dialog';
import StatusBadge from '../ui/StatusBadge';
import { dinero } from './formato';
import { matchesSearch, toTitleCase } from '../../utils/formatters';

const PAPELES = [['esCliente', 'Cliente'], ['esProveedor', 'Proveedor'], ['esVendedor', 'Vendedor'], ['esComunidad', 'Comunidad']];
const VACIO = { nit_id: '', razon_social: '', esCliente: false, esProveedor: true, esVendedor: false, esComunidad: false, comisionPct: '', telefono: '', email: '' };

const Tarjeta = ({ titulo, valor }) => (
  <div className="ui-card p-4"><p className="ui-label">{titulo}</p><p className="mt-1 text-xl font-semibold tabular-nums text-text-dark">{valor}</p></div>
);

// Crear un tercero desde tesorería, o corregirle la comisión y si sigue activo.
export const FichaTercero = ({ tercero, onClose, onSaved, inicial = {} }) => {
  const [form, setForm] = useState(tercero ? { esCliente: tercero.esCliente, esProveedor: tercero.esProveedor, esVendedor: tercero.esVendedor, esComunidad: tercero.esComunidad, comisionPct: tercero.comisionPct ?? '', activo: tercero.activoTesoreria !== false } : { ...VACIO, ...inicial });
  const [error, setError] = useState('');
  const campo = (clave) => ({ value: form[clave], onChange: (e) => setForm({ ...form, [clave]: e.target.value }) });
  const guardar = async () => {
    setError('');
    try {
      const { data } = tercero
        ? await axios.put(`/api/tesoreria/terceros/${tercero.id}`, form, { withCredentials: true })
        : await axios.post('/api/tesoreria/terceros', form, { withCredentials: true });
      onSaved(data);
    } catch (fallo) {
      setError(fallo.response?.data?.error || 'No se pudo guardar.');
    }
  };
  return (
    <Dialog onClose={onClose} title={tercero ? toTitleCase(tercero.razon_social) : 'Nuevo tercero'} subtitle={tercero ? 'El nombre, el NIT y el contacto se corrigen en Clientes.' : 'Cliente, proveedor, vendedor o comunidad.'} icon="group" size="md"
      footer={(
        <>
          {error && <p className="mr-auto text-sm font-semibold text-brand-alert" role="alert">{error}</p>}
          <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cancelar</button>
          <button type="button" className="ui-btn ui-btn-primary" data-testid="tes-tercero-guardar" onClick={guardar}>Guardar</button>
        </>
      )}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {!tercero && (
          <>
            <div><label className="ui-field-label">NIT o cédula</label><input className="ui-input" {...campo('nit_id')} /></div>
            <div><label className="ui-field-label">Razón social</label><input className="ui-input" data-testid="tes-tercero-nombre" {...campo('razon_social')} autoFocus /></div>
            <div><label className="ui-field-label">Teléfono</label><input className="ui-input" {...campo('telefono')} /></div>
            <div><label className="ui-field-label">Correo electrónico</label><input type="email" className="ui-input" {...campo('email')} /></div>
          </>
        )}
        <div className="md:col-span-2"><label className="ui-field-label">Papeles</label>
          <div className="flex flex-wrap gap-4">
            {PAPELES.map(([clave, etiqueta]) => (
              <label key={clave} className="flex items-center gap-2 text-sm text-text-dark">
                <input type="checkbox" checked={form[clave]} onChange={(e) => setForm({ ...form, [clave]: e.target.checked })} />{etiqueta}
              </label>
            ))}
          </div></div>
        <div><label className="ui-field-label">Comisión %</label><input type="number" min="0" max="100" step="0.1" className="ui-input" {...campo('comisionPct')} />
          <p className="mt-1 text-xs text-text-muted">Solo para vendedores.</p></div>
        {tercero && (
          <label className="flex items-center gap-2 self-center text-sm text-text-dark">
            <input type="checkbox" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.target.checked })} />
            Activo en tesorería
          </label>
        )}
      </div>
    </Dialog>
  );
};

const ORDEN_TERCEROS = {
  comisionPct: (t) => Number(t.comisionPct) || 0,
  activo: (t) => t.activoTesoreria !== false,
  porCobrar: (t) => Number(t.porCobrar) || 0,
  porPagar: (t) => Number(t.porPagar) || 0,
};

const Terceros = ({ terceros, busqueda, onExtracto, onChanged }) => {
  const [rol, setRol] = useState('');
  const [estado, setEstado] = useState('');
  const [ficha, setFicha] = useState(null);
  const [orden, setOrden] = useState({ campo: null, asc: true });
  const col = { orden, onOrdenar: (campo) => setOrden(siguienteOrden(orden, campo)) };
  const filtrados = useMemo(() => terceros.filter((t) => (!rol || t[rol])
    && (!estado || (estado === 'activos') === (t.activoTesoreria !== false))
    && (!busqueda || matchesSearch(`${t.razon_social} ${t.nit_id || ''} ${t.email || ''}`, busqueda))), [terceros, rol, estado, busqueda]);
  const filas = ordenarFilas(filtrados, orden, ORDEN_TERCEROS);
  const cuantos = (clave) => terceros.filter((t) => t[clave]).length;
  return (
    <>
      {ficha && <FichaTercero tercero={ficha === 'nuevo' ? null : ficha} onClose={() => setFicha(null)} onSaved={() => { setFicha(null); onChanged(); }} />}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tarjeta titulo="Total" valor={terceros.length} />
        <Tarjeta titulo="Clientes" valor={cuantos('esCliente')} />
        <Tarjeta titulo="Proveedores" valor={cuantos('esProveedor')} />
        <Tarjeta titulo="Vendedores" valor={cuantos('esVendedor')} />
        <Tarjeta titulo="Activos" valor={terceros.filter((t) => t.activoTesoreria !== false).length} />
      </div>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div><label className="ui-field-label">Rol</label>
          <select className="ui-input min-w-40" value={rol} onChange={(e) => setRol(e.target.value)}>
            <option value="">Todos los roles</option>
            {PAPELES.map(([clave, etiqueta]) => <option key={clave} value={clave}>{etiqueta}</option>)}
          </select></div>
        <div><label className="ui-field-label">Estado</label>
          <select className="ui-input min-w-40" value={estado} onChange={(e) => setEstado(e.target.value)}>
            <option value="">Activos e inactivos</option>
            <option value="activos">Activos</option>
            <option value="inactivos">Inactivos</option>
          </select></div>
        <button type="button" className="ui-btn ui-btn-primary ml-auto" data-testid="tes-tercero-nuevo" onClick={() => setFicha('nuevo')}><span className="material-symbols-outlined text-[18px]">add</span>Nuevo Tercero</button>
      </div>
      <div className="ui-table-wrap">
        <table className="ui-table">
          <thead><tr><Columna {...col} campo="nit_id">NIT / CC</Columna><Columna {...col} campo="razon_social">Razón Social</Columna><th>Roles</th><Columna {...col} campo="comisionPct" num>Comisión</Columna><th>Contacto</th><Columna {...col} campo="activo">Estado</Columna><Columna {...col} campo="porCobrar" num>Nos debe</Columna><Columna {...col} campo="porPagar" num>Le debemos</Columna><th></th></tr></thead>
          <tbody>
            {filas.length === 0 && <tr><td colSpan="9" className="ui-table-empty">No hay terceros con ese filtro.</td></tr>}
            {filas.slice(0, 300).map((t) => (
              <tr key={t.id}>
                <td className="ui-cell-muted">{t.nit_id || ''}</td>
                <td className="ui-cell-strong"><button type="button" className="text-left hover:underline" onClick={() => onExtracto(t.id)}>{toTitleCase(t.razon_social)}</button></td>
                <td>
                  <div className="flex flex-wrap gap-1.5">
                    {PAPELES.filter(([clave]) => t[clave]).map(([clave, etiqueta]) => <span key={clave} className="ui-badge ui-badge-info">{etiqueta}</span>)}
                  </div>
                </td>
                <td className="ui-cell-num">{t.comisionPct ? `${t.comisionPct} %` : ''}</td>
                <td className="ui-cell-muted">{[t.telefono, t.email].filter(Boolean).join(' · ')}</td>
                <td><StatusBadge tone={t.activoTesoreria !== false ? 'ok' : 'off'}>{t.activoTesoreria !== false ? 'ACTIVO' : 'INACTIVO'}</StatusBadge></td>
                <td className="ui-cell-num">{t.porCobrar ? dinero(t.porCobrar) : ''}</td>
                <td className="ui-cell-num">{t.porPagar ? dinero(t.porPagar) : ''}</td>
                <td className="ui-cell-num"><button type="button" className="ui-icon-btn" title="Papeles, comisión y estado" onClick={() => setFicha(t)}><span className="material-symbols-outlined">edit</span></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
};

export default Terceros;
