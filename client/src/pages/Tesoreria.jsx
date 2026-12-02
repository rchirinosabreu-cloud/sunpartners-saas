import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { ImportarQoda, CuentasNegativo } from '../components/tesoreria/Herramientas';
import PageHeader from '../components/ui/PageHeader';
import SearchInput from '../components/ui/SearchInput';
import StatusBadge from '../components/ui/StatusBadge';
import Dialog from '../components/ui/Dialog';
import { confirmDialog } from '../components/ui/ConfirmDialog';
import ExtractoTercero from '../components/tesoreria/ExtractoTercero';
import CajaMenor from '../components/tesoreria/CajaMenor';
import Informes from '../components/tesoreria/Informes';
import VerAnulados from '../components/tesoreria/VerAnulados';
import DetalleEvento from '../components/tesoreria/DetalleEvento';
import { NuevaOrden, AnularOrden } from '../components/tesoreria/OrdenTesoreria';
import Terceros from '../components/tesoreria/Terceros';
import ResumenFinanciero from '../components/tesoreria/ResumenFinanciero';
import Columna from '../components/tesoreria/Columna';
import { ordenarFilas, siguienteOrden } from '../components/tesoreria/orden';
import NuevoDocumento from '../components/tesoreria/NuevoDocumento';
import DetalleCxP from '../components/tesoreria/DetalleCxP';
import DetalleCxC from '../components/tesoreria/DetalleCxC';
import Cartera from '../components/tesoreria/Cartera';
import Bancos from '../components/tesoreria/Bancos';
import { dinero, fechaCorta, numeroDocumento, formularioDe, formatoSS } from '../components/tesoreria/formato';
import { matchesSearch } from '../utils/formatters';
import { SiRegistra, SiAnula, usePermisosTesoreria } from '../components/tesoreria/permisos';

// Las cuatro secciones de siempre; dentro de Tesorería, sus vistas.
const SECCIONES = [['eventos', 'Eventos'], ['tesoreria', 'Tesorería'], ['terceros', 'Terceros'], ['informes', 'Informes']];
const VISTAS_TESORERIA = [['documentos', 'Documentos'], ['cobrar', 'CxC Clientes'], ['pagar', 'Cuentas por Pagar'], ['bancos', 'Bancos'], ['caja', 'Caja menor'], ['cuentas', 'Plan de cuentas']];
const ES_DE_TESORERIA = VISTAS_TESORERIA.map(([clave]) => clave);
const PESTANAS = ['eventos', 'terceros', 'informes', ...ES_DE_TESORERIA];
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const POR_PAGINA = 15;
// Día en hora de Colombia, como texto AAAA-MM-DD.
const diaLocal = (valor) => (valor ? new Date(new Date(valor).getTime() - 5 * 3600000).toISOString().slice(0, 10) : '');
const api = (url) => axios.get(`/api/tesoreria/${url}`, { withCredentials: true }).then((r) => r.data);

const Tarjeta = ({ titulo, valor, nota, alerta }) => (
  <div className="ui-card p-4">
    <p className="ui-label">{titulo}</p>
    <p className={`mt-2 text-xl font-semibold tabular-nums ${alerta ? 'text-brand-alert' : 'text-text-dark'}`}>{valor}</p>
    {nota && <p className="mt-1 text-xs text-text-muted">{nota}</p>}
  </div>
);

const Paginas = ({ pagina, total, onChange }) => total > 1 && (
  <div className="mt-4 flex items-center justify-center gap-4 text-sm text-text-muted">
    <button type="button" className="ui-btn ui-btn-secondary" disabled={pagina <= 1} onClick={() => onChange(pagina - 1)}>Anterior</button>
    <span>Página {pagina} de {total}</span>
    <button type="button" className="ui-btn ui-btn-secondary" disabled={pagina >= total} onClick={() => onChange(pagina + 1)}>Siguiente</button>
  </div>
);

// "Editar fecha" de Qoda: cambia la fecha del documento y de sus asientos.
const EditarFecha = ({ doc, onClose, onSaved }) => {
  const [fecha, setFecha] = useState(String(doc.fecha).slice(0, 10));
  const [error, setError] = useState('');
  const guardar = async (e) => {
    e.preventDefault();
    try { await axios.post(`/api/tesoreria/documentos/${doc.id}/fecha`, { fecha }, { withCredentials: true }); onSaved(); } catch (fallo) { setError(fallo.response?.data?.error || 'Error al actualizar la fecha'); }
  };
  return (
    <Dialog onClose={onClose} title={`Editar fecha — ${doc.tipo} ${doc.numeroExterno || numeroDocumento(doc)}`} icon="calendar_month" size="sm"
      footer={<>{error && <p className="mr-auto text-sm font-semibold text-brand-alert" role="alert">{error}</p>}<button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cancelar</button><button type="submit" form="form-fecha" className="ui-btn ui-btn-primary" data-testid="tes-fecha-guardar">Guardar</button></>}>
      <form id="form-fecha" onSubmit={guardar}>
        <label className="ui-field-label" htmlFor="edit-fecha">Nueva fecha</label>
        <input id="edit-fecha" type="date" required className="ui-input" value={fecha} onChange={(e) => setFecha(e.target.value)} />
      </form>
    </Dialog>
  );
};

const DetalleDocumento = ({ doc, cuentas, onClose, onChanged, onEditar }) => {
  const [motivo, setMotivo] = useState('');
  const [anulando, setAnulando] = useState(false);
  const [error, setError] = useState('');
  const nombre = (codigo) => cuentas.find((c) => c.codigo === codigo)?.nombre || '';
  const debitos = doc.lineas.reduce((s, l) => s + l.debito, 0);
  const creditos = doc.lineas.reduce((s, l) => s + l.credito, 0);

  const anular = async () => {
    setError('');
    try {
      await axios.post(`/api/tesoreria/documentos/${doc.id}/anular`, { motivo }, { withCredentials: true });
      onChanged();
    } catch (fallo) {
      setError(fallo.response?.data?.error || 'No se pudo anular.');
    }
  };
  const reactivar = async () => {
    if (!(await confirmDialog({ title: 'Reactivar documento', message: 'El documento vuelve a contar en todos los saldos.', confirmLabel: 'Reactivar' }))) return;
    await axios.post(`/api/tesoreria/documentos/${doc.id}/reactivar`, {}, { withCredentials: true });
    onChanged();
  };

  return (
    <Dialog
      onClose={onClose}
      title={`${numeroDocumento(doc)} · ${doc.nombreTipo}`}
      subtitle={[doc.numeroExterno ? `N.º ${doc.numeroExterno}` : null, fechaCorta(doc.fecha), doc.tercero ? doc.tercero.razon_social : null].filter(Boolean).join(' · ')}
      icon="receipt_long"
      footer={doc.anulado
        ? <SiAnula><button type="button" className="ui-btn ui-btn-secondary" onClick={reactivar}>Reactivar documento</button></SiAnula>
        : anulando
          ? (
            <>
              {error && <p className="mr-auto text-sm font-semibold text-brand-alert">{error}</p>}
              <input className="ui-input max-w-xs" placeholder="Motivo de la anulación" value={motivo} onChange={(e) => setMotivo(e.target.value)} autoFocus />
              <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setAnulando(false)}>Cancelar</button>
              <button type="button" className="ui-btn ui-btn-primary" onClick={anular}>Anular</button>
            </>
          )
          : (
            <>
              <SiAnula><button type="button" className="ui-btn ui-btn-secondary" onClick={() => setAnulando(true)}>Anular documento</button></SiAnula>
              <SiRegistra><button type="button" className="ui-btn ui-btn-primary" onClick={onEditar} data-testid="tes-editar">Editar</button></SiRegistra>
            </>
          )}
    >
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm md:grid-cols-4">
        <div><dt className="ui-label">Estado</dt><dd className="mt-1"><StatusBadge tone={doc.anulado ? 'bad' : 'ok'}>{doc.anulado ? 'ANULADO' : 'VIGENTE'}</StatusBadge></dd></div>
        <div><dt className="ui-label">Subtotal</dt><dd className="mt-1 tabular-nums">{dinero(doc.subtotal)}</dd></div>
        <div><dt className="ui-label">IVA</dt><dd className="mt-1 tabular-nums">{dinero(doc.iva)}</dd></div>
        <div><dt className="ui-label">Total</dt><dd className="mt-1 font-semibold tabular-nums">{dinero(doc.total)}</dd></div>
        {doc.quotation && <div className="col-span-2"><dt className="ui-label">Evento</dt><dd className="mt-1">{formatoSS(doc.quotation.consecutivo)} · {doc.quotation.nombre_evento}</dd></div>}
        {doc.tipoImputacion && <div><dt className="ui-label">Imputación</dt><dd className="mt-1 capitalize">{doc.tipoImputacion}</dd></div>}
        {doc.retencion > 0 && <div><dt className="ui-label">Retención</dt><dd className="mt-1 tabular-nums">{dinero(doc.retencion)}</dd></div>}
        {doc.detalle && <div className="col-span-2 md:col-span-4"><dt className="ui-label">Detalle</dt><dd className="mt-1">{doc.detalle}</dd></div>}
        {doc.anulado && doc.motivoAnulacion && <div className="col-span-2 md:col-span-4"><dt className="ui-label">Motivo de la anulación</dt><dd className="mt-1">{doc.motivoAnulacion}</dd></div>}
      </dl>
      <h4 className="ui-label mt-6 mb-2">Asientos</h4>
      <div className="ui-table-wrap">
        <table className="ui-table ui-table-dense">
          <thead><tr><th>Cuenta</th><th>Descripción</th><th className="ui-cell-num">Débito</th><th className="ui-cell-num">Crédito</th></tr></thead>
          <tbody>
            {doc.lineas.map((l, i) => (
              <tr key={i}>
                <td><span className="ui-cell-strong">{l.cuenta}</span> <span className="ui-cell-muted">{nombre(l.cuenta)}</span></td>
                <td>{l.descripcion}</td>
                <td className="ui-cell-num">{l.debito ? dinero(l.debito) : ''}</td>
                <td className="ui-cell-num">{l.credito ? dinero(l.credito) : ''}</td>
              </tr>
            ))}
            <tr><td colSpan="2" className="ui-cell-strong">Sumas iguales</td><td className="ui-cell-num ui-cell-strong">{dinero(debitos)}</td><td className="ui-cell-num ui-cell-strong">{dinero(creditos)}</td></tr>
          </tbody>
        </table>
      </div>
    </Dialog>
  );
};

const ESTADOS_EVENTO = { CONTRATADO: 'info', 'EN PRODUCCIÓN': 'warn', CERRADO: 'off' };

// Cerrar la orden, con los cinco puntos y las palabras de Qoda: dos bloquean y tres se declaran con una casilla.
const detallePunto = (p) => {
  if (p.clave === 'fv') return p.ok ? `${p.cantidad} FV · ${dinero(p.total)}` : 'no se ha generado la FV: la venta no está registrada';
  if (p.clave === 'numfv') return !p.cantidad ? 'sin FV' : p.sinNumero ? `${p.sinNumero} FV sin número registrado` : p.numeros.join(', ');
  if (p.clave === 'costos') return p.ok ? `${p.cantidad} FC · ${dinero(p.total)}` : 'ninguna FC registrada';
  const [hecho, uno, parcial] = p.clave === 'cxc' ? ['cobrada', 'recaudo(s)', 'recaudo(s) parcial(es)'] : ['pagada', 'egreso(s)', 'pago(s) parcial(es)'];
  if (p.ok) return p.movimientos ? `${hecho} · ${p.movimientos} ${uno}` : 'sin saldo';
  return `pendiente ${dinero(p.saldo)}${p.movimientos ? ` · ${p.movimientos} ${parcial}` : ''}`;
};
const CierreOrden = ({ eventoId, onClose, onChanged }) => {
  const [datos, setDatos] = useState(null);
  const [confirmadas, setConfirmadas] = useState({});
  const [error, setError] = useState('');
  useEffect(() => { api(`eventos/${eventoId}/cierre`).then(setDatos); }, [eventoId]);
  const enviar = async (accion, cuerpo) => {
    setError('');
    try {
      await axios.post(`/api/tesoreria/eventos/${eventoId}/${accion}`, cuerpo, { withCredentials: true });
      onChanged();
    } catch (fallo) {
      setError(fallo.response?.data?.error || 'No se pudo completar.');
    }
  };
  const cerrado = datos?.evento.cerrado; const ss = datos ? formatoSS(datos.evento.consecutivo) : '';
  const puntos = datos?.puntos || [];
  const bloqueado = puntos.some((p) => p.clase === 'bloqueante' && !p.ok);
  const porDeclarar = puntos.filter((p) => !p.ok && p.clase === 'declarable');
  const faltan = porDeclarar.filter((p) => confirmadas[p.clave] !== true).length;
  if (cerrado) return (
    <Dialog onClose={onClose} title={`Reabrir orden ${ss}`} icon="lock_open" size="sm"
      footer={<>{error && <p className="mr-auto text-sm font-semibold text-brand-alert" role="alert">{error}</p>}<button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cancelar</button><button type="button" className="ui-btn ui-btn-primary" data-testid="tes-reabrir" onClick={() => enviar('reabrir', {})}>Reabrir orden</button></>}>
      <p className="text-sm text-text-dark">¿Reabrir la orden {ss}?</p>
    </Dialog>
  );
  return (
    <Dialog onClose={onClose} title={datos ? `Cerrar orden ${ss}` : 'Cargando…'} icon="fact_check" size="md"
      footer={datos && (
        <>
          {error && <p className="mr-auto text-sm font-semibold text-brand-alert" role="alert">{error}</p>}
          <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cancelar</button>
          <button type="button" className="ui-btn ui-btn-primary" data-testid="tes-cerrar" disabled={bloqueado || faltan > 0} onClick={() => enviar('cerrar', { confirmaciones: confirmadas })}>Cerrar orden</button>
        </>
      )}>
      {!datos && <p className="ui-table-empty">Revisando…</p>}
      {datos && (
        <>
          <p className="mb-3 text-xs text-text-muted">Cerrar la orden declara que la venta y sus costos quedaron registrados. Revisá cada punto antes de confirmar.</p>
          <ul className="mb-3 overflow-hidden rounded-lg border border-border-color">
            {puntos.map((p) => (
              <li key={p.clave} className={`flex items-start gap-3 border-b border-border-color px-3 py-2 last:border-b-0 ${!p.ok && p.clase === 'bloqueante' ? 'bg-orange-50' : ''}`}>
                <span className={`w-4 flex-none font-bold ${p.ok ? 'text-primary' : 'text-brand-alert'}`}>{p.ok ? '✓' : p.clase === 'bloqueante' ? '✕' : '!'}</span>
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-text-dark">{p.nombre}</span><span className="block text-xs text-text-muted">{detallePunto(p)}</span></span>
              </li>
            ))}
          </ul>
          {porDeclarar.length > 0 && <p className="mb-1 text-xs text-text-muted">Para cerrar así, declará lo siguiente:</p>}
          {porDeclarar.map((p) => (
            <label key={p.clave} className="flex cursor-pointer items-start gap-2 py-1 text-sm text-text-dark">
              <input type="checkbox" className="mt-1" checked={confirmadas[p.clave] === true} onChange={(e) => setConfirmadas({ ...confirmadas, [p.clave]: e.target.checked })} />
              <span>{p.declaracion}</span>
            </label>
          ))}
          <p className={`mt-2 text-xs ${bloqueado ? 'font-semibold text-brand-alert' : 'text-text-muted'}`} data-testid="tes-cierre-aviso">{bloqueado ? 'No se puede cerrar: falta registrar lo marcado en rojo.' : faltan ? `Faltan ${faltan} declaración(es) por marcar.` : 'Todo listo para cerrar.'}</p>
        </>
      )}
    </Dialog>
  );
};

const TIPOS_FILTRO = {
  FV: 'FV — Factura venta', CI: 'CI — Comprobante ingreso', FC: 'FC — Factura compra', CE: 'CE — Comprobante egreso', NC: 'NC — Nota crédito / Bono', RB: 'RB — Aplicación de bono',
  ADV: 'ADV — Anticipo', GAR: 'GAR — Garantía', DIV: 'DIV — Dividendo', CC: 'CC — Cruce de cuentas', TR: 'TR — Traslado entre cuentas', CG: 'CG — Comprobante general', OT: 'OT — Otro',
};

// Columnas de documentos cuyo valor no es un campo directo.
const DOC_ORDEN = {
  numero: (d) => d.numeroExterno || d.consecutivoExterno || '',
  evento: (d) => Number(d.quotation?.consecutivo) || 0,
  tercero: (d) => d.tercero?.razon_social || '',
  fecha: (d) => String(d.fecha || ''),
  subtotal: (d) => Number(d.subtotal) || 0, iva: (d) => Number(d.iva) || 0, retencion: (d) => Number(d.retencion) || 0, total: (d) => Number(d.total) || 0,
};

// "Guardar y pagar": el comprobante de egreso nace con el tercero, el evento y el valor de la factura.
// En un reembolsable se le paga al proveedor, no a quien reembolsa.
const pagoDe = (doc, terceros) => {
  const reembolsable = doc.tipoImputacion === 'reembolsable' && doc.anticipoRef;
  const pagaA = reembolsable ? doc.anticipoRef : doc.terceroId || '';
  const nombre = (id) => terceros.find((t) => t.id === id)?.razon_social || '';
  const detalle = reembolsable
    ? `Pago a ${nombre(pagaA)}${doc.terceroId ? ` · reembolsable de ${nombre(doc.terceroId)}` : ''}${doc.detalle ? ` — ${doc.detalle}` : ''}`
    : `Pago de ${doc.numeroExterno ? `FC ${doc.numeroExterno}` : 'obligación'}${doc.detalle ? ` — ${doc.detalle}` : ''}`;
  return { tipo: 'CE', terceroId: pagaA, quotationId: reembolsable ? '' : doc.quotationId || '', total: String(doc.total || ''), imputacion: 'proveedor', detalle, vinculo: { pagaDocumentoId: doc.id, terceroId: pagaA } };
};

// "Ver listado" de Qoda: órdenes de meses vencidos que siguen abiertas y qué le falta a cada una.
const OrdenesSinCerrar = ({ onClose, onAbrir }) => {
  const [filas, setFilas] = useState(null);
  useEffect(() => { api('eventos/sin-cerrar').then(setFilas).catch(() => setFilas([])); }, []);
  return (
    <Dialog onClose={onClose} title="Órdenes sin cerrar — meses anteriores" icon="event_busy" size="lg">
      {!filas ? <p className="ui-table-empty">Cargando…</p> : (
        <>
          <p className="mb-3 text-sm text-text-muted">{filas.length ? 'Órdenes de meses ya vencidos que siguen abiertas. Haz clic en la SS para revisarla y cerrarla.' : 'No hay órdenes pendientes de cierre de meses anteriores.'}</p>
          {filas.length > 0 && (
            <div className="ui-table-wrap max-h-[440px] overflow-auto" data-testid="tes-sin-cerrar-tabla">
              <table className="ui-table">
                <thead><tr><th>Año</th><th>Mes</th><th>SS</th><th>Evento</th><th>Cliente</th><th>Falta</th></tr></thead>
                <tbody>{filas.map((o) => { const dia = diaLocal(o.fechaEvento); return (
                  <tr key={o.id}>
                    <td>{dia.slice(0, 4)}</td><td>{MESES[Number(dia.slice(5, 7)) - 1] || ''}</td>
                    <td><button type="button" className="font-semibold underline" onClick={() => onAbrir(o.id)}>{formatoSS(o.consecutivo)}</button></td>
                    <td>{String(o.evento || '').slice(0, 40)}</td><td>{(o.cliente || '')}</td>
                    <td className={`text-xs ${o.bloqueado ? 'text-brand-alert' : 'text-text-muted'}`}>{o.falta.length ? o.falta.join(' · ') : 'solo declarar el cierre'}</td>
                  </tr>
                ); })}</tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Dialog>
  );
};

const Eventos = ({ datos, busqueda, verAnulados, onDetalle, onNueva, onAnular }) => {
  const [estado, setEstado] = useState('');
  const [anio, setAnio] = useState('');
  const [mes, setMes] = useState('');
  const [pagina, setPagina] = useState(1);
  const [porAbrir, setPorAbrir] = useState(false);
  const [listado, setListado] = useState(false);
  const [orden, setOrden] = useState({ campo: 'consecutivo', asc: false });
  if (!datos) return <p className="ui-table-empty">Cargando…</p>;
  // Una cotización aprobada con su número ya es una orden; las aprobadas que aún no tienen número se ven aparte.
  const filtradas = datos.filas.filter((f) => (f.anulada ? verAnulados && !porAbrir : porAbrir ? !f.enTesoreria : f.enTesoreria) && (!anio || diaLocal(f.fechaEvento).slice(0, 4) === anio) && (!mes || diaLocal(f.fechaEvento).slice(5, 7) === mes) && (!estado || f.estado === estado) && (!busqueda || matchesSearch(`${f.consecutivo} ${formatoSS(f.consecutivo)} ${f.evento} ${f.cliente}`, busqueda)));
  const filas = ordenarFilas(filtradas, orden);
  const ordenar = (campo) => { setOrden(siguienteOrden(orden, campo)); setPagina(1); };
  const anios = [...new Set(datos.filas.map((f) => diaLocal(f.fechaEvento).slice(0, 4)).filter(Boolean))].sort().reverse();
  const paginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA));
  const actual = Math.min(pagina, paginas);
  // Las tarjetas miran el negocio entero; con un filtro o una búsqueda, solo los documentos de las órdenes que se ven.
  const hayFiltro = Boolean(estado || anio || mes || busqueda);
  const deLaLista = (campo) => filtradas.reduce((s, f) => s + (f.propio?.[campo] || 0), 0);
  const t = hayFiltro ? { ...datos.totales, ingreso: deLaLista('ingreso'), costo: deLaLista('costo'), resultado: deLaLista('ingreso') - deLaLista('costo') - deLaLista('gastos'), garantias: deLaLista('garantias') } : datos.totales;
  return (
    <>
      {listado && <OrdenesSinCerrar onClose={() => setListado(false)} onAbrir={(id) => { setListado(false); onDetalle(id); }} />}
      {datos.sinCerrar > 0 && (
        <div className="ui-card mb-4 flex items-center gap-3 p-4">
          <span className="text-xl font-semibold text-brand-alert tabular-nums">{datos.sinCerrar}</span>
          <div>
            <p className="text-sm font-semibold text-text-dark">órdenes sin cerrar de meses anteriores</p>
            <p className="text-xs text-text-muted">en {datos.sinCerrarMeses} mes(es) · el cierre de mes exige revisarlas</p>
          </div>
          <button type="button" className="ml-auto text-sm font-semibold text-text-dark underline" data-testid="tes-sin-cerrar" onClick={() => setListado(true)}>Ver listado</button>
        </div>
      )}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tarjeta titulo="Eventos" valor={filas.length} />
        <Tarjeta titulo="Ingresos" valor={dinero(t.ingreso)} />
        <Tarjeta titulo="Costos" valor={dinero(t.costo)} />
        <Tarjeta titulo="Resultado operativo" valor={dinero(t.resultado)} alerta={t.resultado < 0} />
        <Tarjeta titulo="Garantías vigentes" valor={dinero(t.garantias)} />
      </div>
      <div className="mb-4 flex flex-wrap gap-3">
        <div><label className="ui-field-label">Estado</label>
          <select className="ui-input min-w-44" value={estado} onChange={(e) => { setEstado(e.target.value); setPagina(1); }}>
            <option value="">Todos los estados</option>
            <option value="CONTRATADO">Contratado</option>
            <option value="EN PRODUCCIÓN">En producción</option>
            <option value="CERRADO">Cerrado</option>
          </select></div>
        <div><label className="ui-field-label">Año</label>
          <select className="ui-input" value={anio} onChange={(e) => { setAnio(e.target.value); setPagina(1); }}>
            <option value="">Todos los años</option>
            {anios.map((a) => <option key={a}>{a}</option>)}
          </select></div>
        <div><label className="ui-field-label">Mes</label>
          <select className="ui-input" value={mes} onChange={(e) => { setMes(e.target.value); setPagina(1); }}>
            <option value="">Todos los meses</option>
            {MESES.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}
          </select></div>
        <SiRegistra><button type="button" className="ui-btn ui-btn-secondary ml-auto self-end" onClick={onNueva} data-testid="tes-orden-nueva"><span className="material-symbols-outlined text-[18px]">add</span>Nueva Orden</button></SiRegistra>
      </div>
      {t.porAbrir > 0 && (
        <label className="mb-4 flex items-center gap-2 text-sm text-text-muted">
          <input type="checkbox" checked={porAbrir} onChange={(e) => { setPorAbrir(e.target.checked); setPagina(1); }} />
          Ver los {t.porAbrir} aprobados que todavía no tienen número de orden
        </label>
      )}
      <div className="ui-table-wrap">
        <table className="ui-table ui-table-dense">
          <thead><tr>
            <Columna orden={orden} onOrdenar={ordenar} campo="consecutivo">SS</Columna><Columna orden={orden} onOrdenar={ordenar} campo="cliente">Cliente</Columna><Columna orden={orden} onOrdenar={ordenar} campo="evento">Evento</Columna><Columna orden={orden} onOrdenar={ordenar} campo="estado">Estado</Columna>
            <Columna orden={orden} onOrdenar={ordenar} campo="fechaEvento">Fecha evento</Columna><Columna orden={orden} onOrdenar={ordenar} campo="fechaSolicitud">Solicitado</Columna><Columna orden={orden} onOrdenar={ordenar} campo="tipoCobro">Cobro</Columna><Columna orden={orden} onOrdenar={ordenar} campo="vendedor">Vendedor</Columna>
            <th className="ui-cell-num">Acciones</th>
          </tr></thead>
          <tbody>
            {filas.length === 0 && <tr><td colSpan="9" className="ui-table-empty">Aquí aparecen las cotizaciones aprobadas y las que ya tienen documentos.</td></tr>}
            {filas.slice((actual - 1) * POR_PAGINA, actual * POR_PAGINA).map((f) => (
              <tr key={f.id}>
                <td className="ui-cell-strong"><button type="button" className="hover:underline" data-testid="tes-evento" onClick={() => onDetalle(f.id)}>{formatoSS(f.consecutivo)}</button></td>
                <td>{f.cliente}</td>
                <td><button type="button" className="text-left hover:underline" onClick={() => onDetalle(f.id)}>{f.evento}</button></td>
                <td><StatusBadge tone={ESTADOS_EVENTO[f.estado]}>{f.estado}</StatusBadge>{f.sinDocumentos && !f.anulada && f.estado !== 'CERRADO' && <span className="ml-1 whitespace-nowrap text-xs text-text-muted" data-testid="tes-sin-documentos">sin documentos</span>}</td>
                <td className="whitespace-nowrap">{fechaCorta(f.fechaEvento)}</td>
                <td className="whitespace-nowrap ui-cell-muted">{fechaCorta(f.fechaSolicitud)}</td>
                <td>{f.tipoCobro}</td>
                <td className="ui-cell-muted">{f.vendedor || '—'}</td>
                <td className="ui-cell-num">
                  <div className="flex justify-end gap-1">
                    <button type="button" className="ui-icon-btn" title="Ver la orden" data-testid="tes-orden-ver" onClick={() => onDetalle(f.id)}><span className="material-symbols-outlined">visibility</span></button>
                    <SiRegistra><button type="button" className="ui-icon-btn" title="Editar la orden" data-testid="tes-orden-editar" onClick={() => onDetalle(f.id, true)}><span className="material-symbols-outlined">edit_square</span></button></SiRegistra>
                    <SiAnula><button type="button" className={`ui-icon-btn ${f.anulada ? '' : 'text-brand-alert'}`} title={f.anulada ? 'Reactivar la orden' : 'Anular la orden'} data-testid="tes-orden-anular" onClick={() => onAnular(f)}><span className="material-symbols-outlined">{f.anulada ? 'undo' : 'delete'}</span></button></SiAnula>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Paginas pagina={actual} total={paginas} onChange={setPagina} />
    </>
  );
};

const NuevaCuenta = ({ onClose, onSaved }) => {
  const [form, setForm] = useState({ nombre: '', banco: '', numero: '', personal: false });
  const [error, setError] = useState('');
  const guardar = async (event) => {
    event.preventDefault();
    try {
      await axios.post('/api/tesoreria/cuentas', form, { withCredentials: true });
      onSaved();
    } catch (fallo) {
      setError(fallo.response?.data?.error || 'No se pudo crear la cuenta.');
    }
  };
  return (
    <Dialog onClose={onClose} title="Nueva cuenta de banco" icon="account_balance" size="md" footer={(
      <>
        {error && <p className="mr-auto text-sm font-semibold text-brand-alert">{error}</p>}
        <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cancelar</button>
        <button type="submit" form="form-cuenta" className="ui-btn ui-btn-primary">Crear cuenta</button>
      </>
    )}>
      <form id="form-cuenta" onSubmit={guardar} className="grid grid-cols-2 gap-4">
        <div className="col-span-2"><label className="ui-field-label">Nombre</label><input required className="ui-input" placeholder="Ej: Bancolombia corriente" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} /></div>
        <div><label className="ui-field-label">Banco</label><input className="ui-input" value={form.banco} onChange={(e) => setForm({ ...form, banco: e.target.value })} /></div>
        <div><label className="ui-field-label">Número</label><input className="ui-input" value={form.numero} onChange={(e) => setForm({ ...form, numero: e.target.value })} /></div>
        <label className="col-span-2 flex items-center gap-2 text-sm text-text-dark">
          <input type="checkbox" checked={form.personal} onChange={(e) => setForm({ ...form, personal: e.target.checked })} />
          Es una cuenta personal del dueño (lo que entra se registra como retiro)
        </label>
      </form>
    </Dialog>
  );
};

const Tesoreria = () => {
  // Un aviso de la campana llega con ?seccion=… y abre esa vista, también si ya se estaba en Tesorería.
  const [parametros] = useSearchParams();
  const pedida = PESTANAS.includes(parametros.get('seccion')) ? parametros.get('seccion') : null;
  const [pestana, setPestana] = useState(pedida || 'eventos');
  const [atendida, setAtendida] = useState(pedida);
  if (pedida !== atendida) { setAtendida(pedida); if (pedida) setPestana(pedida); }
  const [datos, setDatos] = useState({ documentos: [], cuentas: [], terceros: [], ordenes: [], tipos: {}, resumen: null, cobrar: null, pagar: null, eventos: null, depositos: [] });
  const [cargando, setCargando] = useState(true);
  const [filtros, setFiltros] = useState({ tipo: '', anio: '', mes: '', estado: '' });
  const [busqueda, setBusqueda] = useState('');
  const [pagina, setPagina] = useState(1);
  const [nuevo, setNuevo] = useState(null);
  const [extracto, setExtracto] = useState(null);
  const [cxp, setCxp] = useState(null);
  const [cxc, setCxc] = useState(null);
  const [cierre, setCierre] = useState(null);
  const [ordenNueva, setOrdenNueva] = useState(false);
  const [editarOrden, setEditarOrden] = useState(false);
  const [ordenAnular, setOrdenAnular] = useState(null);
  const [detalle, setDetalle] = useState(null);
  const [abierto, setAbierto] = useState(null);
  const [fechaDe, setFechaDe] = useState(null);
  const [nuevaCuenta, setNuevaCuenta] = useState(false);
  const [importando, setImportando] = useState(false);
  const [verAnulados, setVerAnulados] = useState(false);
  const { user } = useAuth();
  const { soloConsulta } = usePermisosTesoreria();

  const cargar = useCallback(async () => {
    const [documentos, cuentas, terceros, ordenes, tipos, resumen, cobrar, pagar, eventos, depositos] = await Promise.all([
      api('documentos?anulados=si'), api('cuentas'), api('terceros'), api('ordenes'), api('tipos'), api('resumen'), api('cartera/cobrar'), api('cartera/pagar'), api('eventos'), api('depositos')
    ]);
    setDatos({ documentos, cuentas, terceros, ordenes, tipos: tipos.tipos, resumen, cobrar, pagar, eventos, depositos });
    setCargando(false);
  }, []);
  useEffect(() => { cargar().catch(() => setCargando(false)); }, [cargar]);

  // La lista viene sin asientos para que cargue rápido; se piden al abrir el documento.
  const abrir = (d) => api(`documentos/${d.id}`).then((completo) => setAbierto({ ...completo, nombreTipo: datos.tipos[completo.tipo] || completo.tipo }));

  const documentos = useMemo(() => datos.documentos
    .map((d) => ({ ...d, nombreTipo: datos.tipos[d.tipo] || d.tipo }))
    .filter((d) => (!filtros.tipo || d.tipo === filtros.tipo)
      && (filtros.estado ? (filtros.estado === 'anulado') === Boolean(d.anulado) : verAnulados || !d.anulado)
      && (!filtros.anio || String(d.fecha).slice(0, 4) === filtros.anio)
      && (!filtros.mes || String(d.fecha).slice(5, 7) === filtros.mes)
      && (!busqueda || matchesSearch(`${numeroDocumento(d)} ${d.numeroExterno || ''} ${d.consecutivoExterno || ''} ${d.tercero?.razon_social || ''} ${d.detalle || ''} ${d.quotation?.nombre_evento || ''} ${d.quotation?.consecutivo || ''}`, busqueda))),
  [datos.documentos, datos.tipos, filtros, busqueda, verAnulados]);
  const anios = useMemo(() => [...new Set(datos.documentos.map((d) => String(d.fecha).slice(0, 4)))].sort().reverse(), [datos.documentos]);
  const paginas = Math.max(1, Math.ceil(documentos.length / POR_PAGINA));
  const paginaReal = Math.min(pagina, paginas);
  const [ordenDocs, setOrdenDocs] = useState({ campo: null, asc: true });
  const colDoc = { orden: ordenDocs, onOrdenar: (campo) => { setOrdenDocs(siguienteOrden(ordenDocs, campo)); setPagina(1); } };
  const visibles = ordenarFilas(documentos, ordenDocs, DOC_ORDEN).slice((paginaReal - 1) * POR_PAGINA, paginaReal * POR_PAGINA);

  return (
    <main className="flex-1 flex flex-col h-full bg-background-light overflow-hidden font-body">
      {ordenNueva && <NuevaOrden terceros={datos.terceros} onClose={() => setOrdenNueva(false)} onSaved={(creada) => { setOrdenNueva(false); cargar(); setEditarOrden(false); setDetalle(creada.evento.id); }} />}
      {ordenAnular && <AnularOrden orden={ordenAnular} onClose={() => setOrdenAnular(null)} onDone={() => { setOrdenAnular(null); cargar(); }} />}
      {detalle && <DetalleEvento eventoId={detalle} editarAlAbrir={editarOrden} verAnulados={verAnulados} vendedores={datos.terceros.filter((t) => t.esVendedor)} onClose={() => setDetalle(null)} onChanged={cargar} onCierre={(id) => { setDetalle(null); setCierre(id); }} onDocumento={(inicial) => { setDetalle(null); setNuevo({ inicial }); }} onAbrirDocumento={(d) => { setDetalle(null); abrir(d); }} onEditarDocumento={(d) => { setDetalle(null); api(`documentos/${d.id}`).then((completo) => setNuevo({ inicial: formularioDe(completo), editarId: completo.id })); }} />}
      {cierre && <CierreOrden eventoId={cierre} onClose={() => setCierre(null)} onChanged={() => { setCierre(null); cargar(); }} />}
      {cxc && <DetalleCxC terceroId={cxc} onClose={() => setCxc(null)} onChanged={() => { setCxc(null); cargar(); }} onDocumento={(inicial) => { setCxc(null); setNuevo({ clave: `cxc-${Date.now()}`, inicial }); }} />}
      {cxp && <DetalleCxP terceroId={cxp} cuentas={datos.cuentas} onClose={() => setCxp(null)} onChanged={() => { setCxp(null); cargar(); }} onDocumento={(inicial) => { setCxp(null); setNuevo({ clave: `cxp-${Date.now()}`, inicial }); }} />}
      {extracto && <ExtractoTercero terceroId={extracto} onClose={() => setExtracto(null)} />}
      {fechaDe && <EditarFecha doc={fechaDe} onClose={() => setFechaDe(null)} onSaved={() => { setFechaDe(null); cargar(); }} />}
      {abierto && <DetalleDocumento doc={abierto} cuentas={datos.cuentas} onClose={() => setAbierto(null)} onChanged={() => { setAbierto(null); cargar(); }} onEditar={() => { setNuevo({ inicial: formularioDe(abierto), editarId: abierto.id }); setAbierto(null); }} />}
      {nuevo && <NuevoDocumento key={nuevo.clave || 'nuevo'} onClose={() => setNuevo(null)} onSaved={(doc, extra) => { cargar(); setNuevo(extra?.pagar && doc ? { clave: `pago-${doc.id}`, inicial: pagoDe(doc, datos.terceros) } : null); }} cuentas={datos.cuentas} terceros={datos.terceros} ordenes={datos.ordenes} inicial={nuevo.inicial} editarId={nuevo.editarId} />}
      {importando && <ImportarQoda onClose={() => setImportando(false)} onDone={cargar} />}
      {nuevaCuenta && <NuevaCuenta onClose={() => setNuevaCuenta(false)} onSaved={() => { setNuevaCuenta(false); cargar(); }} />}

      <div className="ui-page flex-1 overflow-auto">
        <PageHeader title="Tesorería" subtitle="Se registran documentos y el sistema calcula los saldos.">
          {['eventos', 'documentos', 'terceros'].includes(pestana) && <SearchInput value={busqueda} onChange={setBusqueda} placeholder="Buscar…" />}
          {['eventos', 'documentos'].includes(pestana) && <VerAnulados activo={verAnulados} onChange={setVerAnulados} />}
          {user?.role === 'ADMIN' && <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setImportando(true)} data-testid="tes-importar"><span className="material-symbols-outlined text-[18px]">database_upload</span>Traer datos de Qoda</button>}
          <SiRegistra>
            <button type="button" className="ui-btn ui-btn-primary" onClick={() => setNuevo({})} data-testid="tes-nuevo">
              <span className="material-symbols-outlined text-[18px]">post_add</span>
              Nuevo documento
            </button>
          </SiRegistra>
        </PageHeader>
        {soloConsulta && <p className="mb-4 rounded-lg border border-border-color bg-surface px-3 py-2 text-sm text-text-muted" data-testid="tes-solo-consulta">Tienes Tesorería en modo consulta: puedes ver todo, pero no registrar ni anular. Un administrador lo cambia en Equipo.</p>}

        <nav className="mb-5 flex flex-wrap gap-1 border-b border-border-color" aria-label="Secciones de tesorería">
          {SECCIONES.map(([clave, etiqueta]) => {
            const activa = clave === 'tesoreria' ? ES_DE_TESORERIA.includes(pestana) : pestana === clave;
            return (
              <button key={clave} type="button" onClick={() => setPestana(clave === 'tesoreria' ? 'documentos' : clave)} data-testid={clave === 'tesoreria' ? 'tes-sec-tesoreria' : `tes-tab-${clave}`}
                className={`-mb-px border-b-2 px-5 py-2.5 text-base font-semibold ${activa ? 'border-primary text-primary' : 'border-transparent text-text-muted hover:text-text-dark'}`}>
                {etiqueta}
              </button>
            );
          })}
        </nav>
        {ES_DE_TESORERIA.includes(pestana) && (
          <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Vistas de tesorería">
            {VISTAS_TESORERIA.map(([clave, etiqueta]) => (
              <button key={clave} type="button" role="tab" aria-selected={pestana === clave} onClick={() => setPestana(clave)} data-testid={`tes-tab-${clave}`}
                className={`ui-btn ${pestana === clave ? 'ui-btn-primary' : 'ui-btn-secondary'}`}>{etiqueta}</button>
            ))}
          </div>
        )}

        {pestana === 'documentos' && (
          <>
            <ResumenFinanciero version={datos.documentos.length} />
            <div className="mb-4 flex flex-wrap items-end gap-3">
              <div><label className="ui-field-label">Tipo</label>
                <select className="ui-input min-w-44" value={filtros.tipo} onChange={(e) => setFiltros({ ...filtros, tipo: e.target.value })}>
                  <option value="">Todos los tipos</option>
                  {[...Object.keys(TIPOS_FILTRO).filter((c) => datos.tipos[c]), ...Object.keys(datos.tipos).filter((c) => !TIPOS_FILTRO[c])].map((clave) => <option key={clave} value={clave}>{TIPOS_FILTRO[clave] || `${clave} — ${datos.tipos[clave]}`}</option>)}
                </select></div>
              <div><label className="ui-field-label">Estado</label>
                <select className="ui-input" value={filtros.estado} onChange={(e) => setFiltros({ ...filtros, estado: e.target.value })} data-testid="tes-doc-estado">
                  <option value="">Todos</option>
                  <option value="vigente">Vigente</option>
                  <option value="anulado">Anulado</option>
                </select></div>
              <div><label className="ui-field-label">Año</label>
                <select className="ui-input" value={filtros.anio} onChange={(e) => setFiltros({ ...filtros, anio: e.target.value })}>
                  <option value="">Todos los años</option>
                  {anios.map((a) => <option key={a}>{a}</option>)}
                </select></div>
              <div><label className="ui-field-label">Mes</label>
                <select className="ui-input" value={filtros.mes} onChange={(e) => setFiltros({ ...filtros, mes: e.target.value })}>
                  <option value="">Todos los meses</option>
                  {MESES.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}
                </select></div>
            </div>
            <div className="ui-table-wrap">
              <table className="ui-table">
                <thead><tr><Columna {...colDoc} campo="tipo">Tipo</Columna><Columna {...colDoc} campo="numero">Número</Columna><Columna {...colDoc} campo="evento">SS</Columna><Columna {...colDoc} campo="tercero">Tercero</Columna><Columna {...colDoc} campo="fecha">Fecha</Columna><Columna {...colDoc} campo="subtotal" num>Subtotal</Columna><Columna {...colDoc} campo="iva" num>IVA</Columna><Columna {...colDoc} campo="retencion" num>Retención</Columna><Columna {...colDoc} campo="total" num>Total</Columna><Columna {...colDoc} campo="anulado">Estado</Columna><th className="ui-cell-num">Acciones</th></tr></thead>
                <tbody>
                  {cargando && <tr><td colSpan="11" className="ui-table-empty">Cargando documentos…</td></tr>}
                  {!cargando && visibles.length === 0 && <tr><td colSpan="11" className="ui-table-empty">Todavía no hay documentos. Empieza con "Nuevo documento".</td></tr>}
                  {visibles.map((d) => (
                    <tr key={d.id} className="cursor-pointer" onClick={() => abrir(d)}>
                      <td><span className="ui-badge ui-badge-info" title={d.nombreTipo}>{d.tipo === 'FV' && d.iva === 0 && d.quotation ? 'R' : d.tipo}</span></td>
                      <td className="ui-cell-strong whitespace-nowrap">{d.numeroExterno || d.consecutivoExterno || '—'}</td>
                      <td>{formatoSS(d.quotation ? d.quotation.consecutivo : d.ordenRef)}</td>
                      <td>{(d.tercero?.razon_social || '')}</td>
                      <td className="whitespace-nowrap">{fechaCorta(d.fecha)}</td>
                      <td className="ui-cell-num">{dinero(d.subtotal)}</td>
                      <td className="ui-cell-num">{dinero(d.iva)}</td>
                      <td className="ui-cell-num">{dinero(d.retencion)}</td>
                      <td className="ui-cell-num ui-cell-strong">{dinero(d.total)}</td>
                      <td><StatusBadge tone={d.anulado ? 'bad' : 'ok'}>{d.anulado ? 'ANULADO' : 'VIGENTE'}</StatusBadge></td>
                      <td className="ui-cell-num">
                        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                          <button type="button" className="ui-icon-btn" title="Ver asientos" data-testid="tes-doc-ver" onClick={() => abrir(d)}><span className="material-symbols-outlined">visibility</span></button>
                          {!d.anulado && d.tipo !== 'CG' && <SiRegistra><button type="button" className="ui-icon-btn" title="Editar documento" data-testid="tes-doc-editar" onClick={() => api(`documentos/${d.id}`).then((completo) => setNuevo({ inicial: formularioDe(completo), editarId: d.id }))}><span className="material-symbols-outlined">edit_square</span></button></SiRegistra>}
                          {!d.anulado && <SiRegistra><button type="button" className="ui-icon-btn" title="Editar fecha" data-testid="tes-doc-fecha" onClick={() => setFechaDe(d)}><span className="material-symbols-outlined">calendar_month</span></button></SiRegistra>}
                          <SiAnula><button type="button" className={`ui-icon-btn ${d.anulado ? '' : 'text-brand-alert'}`} title={d.anulado ? 'Reactivar' : 'Anular'} data-testid="tes-doc-anular" onClick={() => abrir(d)}><span className="material-symbols-outlined">{d.anulado ? 'undo' : 'delete'}</span></button></SiAnula>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Paginas pagina={paginaReal} total={paginas} onChange={setPagina} />
          </>
        )}

        {pestana === 'eventos' && <Eventos datos={datos.eventos} busqueda={busqueda} verAnulados={verAnulados} onDetalle={(id, editar = false) => { setEditarOrden(editar); setDetalle(id); }} onNueva={() => setOrdenNueva(true)} onAnular={setOrdenAnular} />}
        {pestana === 'cobrar' && <Cartera lado="cobrar" datos={datos.cobrar} onAbrir={setCxc} />}
        {pestana === 'pagar' && <Cartera lado="pagar" datos={datos.pagar} onAbrir={setCxp} onExtracto={setExtracto} onDocumento={(inicial) => setNuevo({ clave: `dep-${Date.now()}`, inicial })} depositos={datos.depositos} />}
        {pestana === 'bancos' && <Bancos version={datos.documentos} onNuevaCuenta={() => setNuevaCuenta(true)} onChanged={cargar} />}

        {pestana === 'terceros' && (
          <Terceros terceros={datos.terceros} busqueda={busqueda} onExtracto={setExtracto} onChanged={cargar} />
        )}

        {pestana === 'caja' && <CajaMenor version={datos.documentos} onDocumento={(inicial) => setNuevo({ inicial })} />}
        {pestana === 'informes' && <Informes eventos={datos.eventos} onDocumento={abrir} onEvento={setDetalle} onBancos={() => setPestana('bancos')} onIr={(destino) => setPestana({ bancos: 'bancos', cajamenor: 'caja', cxc: 'cobrar', cxp: 'pagar' }[destino])} />}

        {pestana === 'cuentas' && (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead><tr><th>Código</th><th>Cuenta</th><th>Naturaleza</th><th className="ui-cell-num">Débitos</th><th className="ui-cell-num">Créditos</th><th className="ui-cell-num">Saldo</th></tr></thead>
              <tbody>
                {datos.cuentas.map((c) => (
                  <tr key={c.codigo}>
                    <td className="ui-cell-strong">{c.codigo}</td>
                    <td>{c.nombre}</td>
                    <td className="ui-cell-muted">{c.naturaleza === 'DEBITO' ? 'Débito' : 'Crédito'}</td>
                    <td className="ui-cell-num">{c.debito ? dinero(c.debito) : ''}</td>
                    <td className="ui-cell-num">{c.credito ? dinero(c.credito) : ''}</td>
                    <td className="ui-cell-num ui-cell-strong">{dinero(c.saldo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
};

export default Tesoreria;
