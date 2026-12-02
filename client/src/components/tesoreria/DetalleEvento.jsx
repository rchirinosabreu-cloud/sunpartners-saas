import { useEffect, useState } from 'react';
import axios from 'axios';
import Dialog from '../ui/Dialog';
import StatusBadge from '../ui/StatusBadge';
import { dinero, fechaCorta, numeroDocumento } from './formato';
import { toTitleCase } from '../../utils/formatters';

const TONOS = { CONTRATADO: 'info', 'EN PRODUCCIÓN': 'warn', CERRADO: 'off' };
const dia = (valor) => (valor ? new Date(new Date(valor).getTime() - 5 * 3600000).toISOString().slice(0, 10) : '');

// Cada renglón del resumen abre los documentos que lo sustentan y deja registrar uno nuevo.
const Renglon = ({ nombre, valor, tipos, abierto, onAbrir, onNuevo, alerta }) => (
  <div className="flex items-center gap-2 border-b border-border-color py-2 text-sm last:border-b-0">
    {tipos
      ? <button type="button" className="text-left font-medium text-primary hover:underline" onClick={onAbrir} aria-expanded={abierto}>{nombre}</button>
      : <span className="text-text-dark">{nombre}</span>}
    <span className={`ml-auto tabular-nums ${alerta ? 'font-semibold text-brand-alert' : 'text-text-dark'}`}>{dinero(valor)}</span>
    {onNuevo ? <button type="button" className="ui-icon-btn" title="Registrar un documento" onClick={onNuevo}><span className="material-symbols-outlined">add</span></button> : <span className="w-8" />}
  </div>
);

const Documentos = ({ filas, onAbrirDocumento }) => (
  <div className="ui-table-wrap my-2">
    <table className="ui-table ui-table-dense">
      <thead><tr><th>Documento</th><th>Fecha</th><th>Tercero</th><th>Detalle</th><th className="ui-cell-num">Subtotal</th><th className="ui-cell-num">Total</th><th>Estado</th></tr></thead>
      <tbody>
        {filas.length === 0 && <tr><td colSpan="7" className="ui-table-empty">Todavía no hay documentos aquí.</td></tr>}
        {filas.map((d) => (
          <tr key={d.id}>
            <td className="ui-cell-strong"><button type="button" className="hover:underline" onClick={() => onAbrirDocumento(d)}>{d.numeroExterno ? `${d.tipo} ${d.numeroExterno}` : numeroDocumento(d)}</button></td>
            <td className="whitespace-nowrap">{fechaCorta(d.fecha)}</td>
            <td>{toTitleCase(d.tercero)}</td>
            <td className="ui-cell-muted">{d.detalle || d.imputacion || ''}</td>
            <td className="ui-cell-num">{dinero(d.subtotal)}</td>
            <td className="ui-cell-num">{dinero(d.total)}</td>
            <td><StatusBadge tone={d.anulado ? 'bad' : 'ok'}>{d.anulado ? 'ANULADO' : 'VIGENTE'}</StatusBadge></td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const DetalleEvento = ({ eventoId, vendedores, onClose, onChanged, onDocumento, onAbrirDocumento, onCierre, editarAlAbrir = false }) => {
  const [datos, setDatos] = useState(null);
  const [seccion, setSeccion] = useState('');
  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState({});
  const [error, setError] = useState('');
  useEffect(() => {
    axios.get(`/api/tesoreria/eventos/${eventoId}`, { withCredentials: true }).then((r) => {
      setDatos(r.data);
      // Abierto desde el lápiz de la lista: entra directo a corregir.
      if (editarAlAbrir) {
        const ev = r.data.evento;
        setForm({ vendedorId: ev.vendedorId || '', fechaEvento: dia(ev.fechaEvento), fechaSolicitud: dia(ev.fechaSolicitud), tipoCobro: ev.tipoCobro });
        setEditando(true);
      }
    });
  }, [eventoId, editarAlAbrir]);

  const e = datos?.evento; const r = datos?.resumen;
  const editar = () => { setForm({ vendedorId: e.vendedorId || '', fechaEvento: dia(e.fechaEvento), fechaSolicitud: dia(e.fechaSolicitud), tipoCobro: e.tipoCobro }); setError(''); setEditando(true); };
  const guardar = async () => {
    setError('');
    try {
      const respuesta = await axios.put(`/api/tesoreria/eventos/${eventoId}`, form, { withCredentials: true });
      setDatos(respuesta.data); setEditando(false); onChanged();
    } catch (fallo) {
      setError(fallo.response?.data?.error || 'No se pudo guardar.');
    }
  };
  const de = (tipos, filtro = () => true) => datos.documentos.filter((d) => tipos.includes(d.tipo) && filtro(d));
  const nuevo = (tipo, extra = {}) => onDocumento({ tipo, quotationId: e.id, ...extra });
  const abrir = (clave) => setSeccion(seccion === clave ? '' : clave);
  const SECCIONES = datos ? {
    facturado: de(['FV']), notas: de(['NC', 'RB']), cartera: de(['FV', 'CI']), costos: de(['FC'], (d) => !d.anulado),
    garantias: [...de(['GAR']), ...datos.garantias], cruces: datos.cruces
  } : {};

  return (
    <Dialog onClose={onClose} title={e ? `Evento ${e.consecutivo ?? ''}` : 'Cargando…'} subtitle={e?.nombre} icon="event_note" size="xl"
      footer={e && (
        <>
          {error && <p className="mr-auto text-sm font-semibold text-brand-alert" role="alert">{error}</p>}
          {editando
            ? (
              <>
                <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setEditando(false)}>Cancelar</button>
                <button type="button" className="ui-btn ui-btn-primary" data-testid="tes-evento-guardar" onClick={guardar}>Guardar</button>
              </>
            )
            : (
              <>
                <button type="button" className="ui-btn ui-btn-secondary" data-testid="tes-evento-editar" onClick={editar}>Editar</button>
                <button type="button" className="ui-btn ui-btn-primary" onClick={() => onCierre(e.id)}>{e.cerrado ? 'Ver cierre o reabrir' : 'Cerrar evento'}</button>
              </>
            )}
        </>
      )}>
      {!datos && <p className="ui-table-empty">Cargando…</p>}
      {datos && !editando && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm md:grid-cols-4">
          <div className="col-span-2"><dt className="ui-label">Cliente</dt><dd className="mt-1">{toTitleCase(e.cliente)}</dd></div>
          <div><dt className="ui-label">Vendedor</dt><dd className="mt-1">{e.vendedor ? `${toTitleCase(e.vendedor)}${e.comisionPct ? ` · ${e.comisionPct} %` : ''}` : '—'}</dd></div>
          <div><dt className="ui-label">Estado</dt><dd className="mt-1"><StatusBadge tone={TONOS[e.estado]}>{e.estado}</StatusBadge></dd></div>
          <div><dt className="ui-label">Tipo de cobro</dt><dd className="mt-1">{e.tipoCobro === 'F' ? 'F · Factura + IVA' : 'R · Remisión'}</dd></div>
          <div><dt className="ui-label">Fecha del evento</dt><dd className="mt-1">{fechaCorta(e.fechaEvento)}</dd></div>
          <div><dt className="ui-label">Fecha de solicitud</dt><dd className="mt-1">{fechaCorta(e.fechaSolicitud)}</dd></div>
          <div><dt className="ui-label">Factura</dt><dd className="mt-1">{e.numeroFactura || '—'}</dd></div>
        </dl>
      )}
      {datos && editando && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div><label className="ui-field-label">Vendedor</label>
            <select className="ui-input" value={form.vendedorId} onChange={(ev) => setForm({ ...form, vendedorId: ev.target.value })}>
              <option value="">Sin vendedor</option>
              {vendedores.map((v) => <option key={v.id} value={v.id}>{toTitleCase(v.razon_social)}</option>)}
            </select></div>
          <div><label className="ui-field-label">Tipo de cobro</label>
            <select className="ui-input" value={form.tipoCobro} onChange={(ev) => setForm({ ...form, tipoCobro: ev.target.value })}>
              <option value="F">F · Factura + IVA (19 %)</option>
              <option value="R">R · Remisión sin IVA</option>
            </select></div>
          <div><label className="ui-field-label">Fecha del evento</label>
            <input type="date" className="ui-input" value={form.fechaEvento} onChange={(ev) => setForm({ ...form, fechaEvento: ev.target.value })} />
            <p className="mt-1 text-xs text-text-muted">Define el mes en que cuentan sus resultados. No cambia la fecha de la cotización ({fechaCorta(e.fechaCotizacion)}).</p></div>
          <div><label className="ui-field-label">Fecha de solicitud</label>
            <input type="date" className="ui-input" value={form.fechaSolicitud} onChange={(ev) => setForm({ ...form, fechaSolicitud: ev.target.value })} /></div>
        </div>
      )}
      {datos && !editando && (
        <>
          <h4 className="ui-label mt-6 mb-1">Resumen financiero</h4>
          <Renglon nombre="Valor facturado" valor={r.facturado} tipos abierto={seccion === 'facturado'} onAbrir={() => abrir('facturado')} onNuevo={() => nuevo('FV', { terceroId: e.clienteId, subtotal: r.facturado ? '' : String(e.cotizado || '') })} />
          {seccion === 'facturado' && <Documentos filas={SECCIONES.facturado} onAbrirDocumento={onAbrirDocumento} />}
          <Renglon nombre="Notas crédito y bonos" valor={r.notasCredito ? -r.notasCredito : 0} tipos abierto={seccion === 'notas'} onAbrir={() => abrir('notas')} onNuevo={() => nuevo('NC', { terceroId: e.clienteId })} />
          {seccion === 'notas' && <Documentos filas={SECCIONES.notas} onAbrirDocumento={onAbrirDocumento} />}
          <Renglon nombre="Cartera pendiente (por cobrar)" valor={r.cartera} tipos abierto={seccion === 'cartera'} onAbrir={() => abrir('cartera')} onNuevo={() => nuevo('CI', { terceroId: e.clienteId, total: r.cartera > 0 ? String(r.cartera) : '' })} />
          {seccion === 'cartera' && <Documentos filas={SECCIONES.cartera} onAbrirDocumento={onAbrirDocumento} />}
          <Renglon nombre="Costos de proyecto" valor={r.costos} tipos abierto={seccion === 'costos'} onAbrir={() => abrir('costos')} onNuevo={() => nuevo('FC')} />
          {seccion === 'costos' && <Documentos filas={SECCIONES.costos} onAbrirDocumento={onAbrirDocumento} />}
          <Renglon nombre="Garantías (depósitos)" valor={r.garantias} tipos abierto={seccion === 'garantias'} onAbrir={() => abrir('garantias')} onNuevo={() => nuevo('GAR', { terceroId: e.clienteId })} />
          {seccion === 'garantias' && <Documentos filas={SECCIONES.garantias} onAbrirDocumento={onAbrirDocumento} />}
          <Renglon nombre="Por pagar a proveedores" valor={r.porPagar} alerta={r.porPagar > 0} />
          {datos.cruces.length > 0 && <Renglon nombre="Cruces de cuentas" valor={r.cruces} tipos abierto={seccion === 'cruces'} onAbrir={() => abrir('cruces')} />}
          {seccion === 'cruces' && <Documentos filas={SECCIONES.cruces} onAbrirDocumento={onAbrirDocumento} />}
          <Renglon nombre="Resultado operativo" valor={r.resultado} alerta={r.resultado < 0} />
          {r.comision > 0 && <Renglon nombre="Comisión de ventas" valor={r.comision} />}
          {r.inversion > 0 && (
            <>
              <Renglon nombre="Inversión (activos)" valor={-r.inversion} />
              <Renglon nombre="Resultado después de inversión" valor={r.despuesDeInversion} alerta={r.despuesDeInversion < 0} />
            </>
          )}
        </>
      )}
    </Dialog>
  );
};

export default DetalleEvento;
