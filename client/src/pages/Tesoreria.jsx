import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { ImportarQoda, CuentasNegativo } from '../components/tesoreria/Herramientas';
import PageHeader from '../components/ui/PageHeader';
import SearchInput from '../components/ui/SearchInput';
import StatusBadge from '../components/ui/StatusBadge';
import Dialog from '../components/ui/Dialog';
import { confirmDialog } from '../components/ui/ConfirmDialog';
import { AplicarBono, PagoEnLote } from '../components/tesoreria/AccionesTercero';
import Conciliacion from '../components/tesoreria/Conciliacion';
import CajaMenor from '../components/tesoreria/CajaMenor';
import Informes from '../components/tesoreria/Informes';
import DetalleEvento from '../components/tesoreria/DetalleEvento';
import { NuevaOrden, AnularOrden } from '../components/tesoreria/OrdenTesoreria';
import Terceros from '../components/tesoreria/Terceros';
import ResumenFinanciero from '../components/tesoreria/ResumenFinanciero';
import Columna from '../components/tesoreria/Columna';
import { ordenarFilas, siguienteOrden } from '../components/tesoreria/orden';
import NuevoDocumento from '../components/tesoreria/NuevoDocumento';
import DetalleCxP from '../components/tesoreria/DetalleCxP';
import { dinero, fechaCorta, numeroDocumento, formularioDe, formatoSS } from '../components/tesoreria/formato';
import { matchesSearch, toTitleCase } from '../utils/formatters';

// Las cuatro secciones de siempre; dentro de Tesorería, sus vistas.
const SECCIONES = [['eventos', 'Eventos'], ['tesoreria', 'Tesorería'], ['terceros', 'Terceros'], ['informes', 'Informes']];
const VISTAS_TESORERIA = [['documentos', 'Documentos'], ['cobrar', 'CxC Clientes'], ['pagar', 'Cuentas por Pagar'], ['bancos', 'Bancos'], ['caja', 'Caja menor'], ['cuentas', 'Plan de cuentas']];
const ES_DE_TESORERIA = VISTAS_TESORERIA.map(([clave]) => clave);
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
      subtitle={[doc.numeroExterno ? `N.º ${doc.numeroExterno}` : null, fechaCorta(doc.fecha), doc.tercero ? toTitleCase(doc.tercero.razon_social) : null].filter(Boolean).join(' · ')}
      icon="receipt_long"
      footer={doc.anulado
        ? <button type="button" className="ui-btn ui-btn-secondary" onClick={reactivar}>Reactivar documento</button>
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
              <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setAnulando(true)}>Anular documento</button>
              <button type="button" className="ui-btn ui-btn-primary" onClick={onEditar} data-testid="tes-editar">Editar</button>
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

const Cartera = ({ lado, datos: todos, onAbrir, depositos = [] }) => {
  const [cobro, setCobro] = useState('');
  const [filtrados, setFiltrados] = useState(null);
  const [orden, setOrden] = useState({ campo: null, asc: true });
  // La lista completa llega con la página; al filtrar por factura o remisión se pide solo esa parte.
  useEffect(() => {
    let vigente = true;
    if (cobro) api(`cartera/cobrar?cobro=${cobro}`).then((d) => { if (vigente) setFiltrados(d); });
    return () => { vigente = false; };
  }, [cobro, todos]);
  const datos = cobro ? filtrados : todos;
  if (!datos) return <p className="ui-table-empty">Cargando…</p>;
  const { favor, totales } = datos;
  const filas = ordenarFilas(datos.filas, orden);
  const col = { orden, onOrdenar: (campo) => setOrden(siguienteOrden(orden, campo)) };
  const cobrar = lado === 'cobrar';
  return (
    <>
      {cobrar && (
        <div className="mb-4 max-w-xs"><label className="ui-field-label">Tipo de cobro</label>
          <select className="ui-input" data-testid="tes-cartera-cobro" value={cobro} onChange={(e) => { setFiltrados(null); setCobro(e.target.value); }}>
            <option value="">Todos (factura + remisión)</option>
            <option value="F">Facturado (F)</option>
            <option value="R">Remisionado (R)</option>
          </select></div>
      )}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tarjeta titulo={cobrar ? 'Clientes con saldo' : 'Terceros con saldo'} valor={totales.terceros} />
        <Tarjeta titulo={cobrar ? 'Cartera 0–30 días' : 'CxP 0–30 días'} valor={dinero(totales.d30)} />
        <Tarjeta titulo={cobrar ? 'Cartera 31–60 días' : 'CxP 31–60 días'} valor={dinero(totales.d60)} />
        <Tarjeta titulo={cobrar ? 'Cartera 60+ días' : 'CxP 60+ días'} valor={dinero(totales.mas)} alerta={totales.mas > 0} />
        <Tarjeta titulo={cobrar ? 'Total cartera' : 'Total CxP'} valor={dinero(totales.total)} />
      </div>
      <div className="ui-table-wrap">
        <table className="ui-table">
          <thead><tr><Columna {...col} campo="nombre">{cobrar ? 'Cliente' : 'Tercero'}</Columna><Columna {...col} campo="nit">NIT / CC</Columna><Columna {...col} campo="d30" num>0–30 días</Columna><Columna {...col} campo="d60" num>31–60 días</Columna><Columna {...col} campo="mas" num>60+ días</Columna><Columna {...col} campo="total" num>{cobrar ? 'Total CxC' : 'Total CxP'}</Columna><th className="ui-cell-num">Acciones</th></tr></thead>
          <tbody>
            {filas.length === 0 && <tr><td colSpan="7" className="ui-table-empty">{cobrar ? 'No hay cartera pendiente de cobro.' : 'No hay cuentas por pagar pendientes.'}</td></tr>}
            {filas.map((f) => (
              <tr key={f.terceroId} className="cursor-pointer" onClick={() => onAbrir(f.terceroId)}>
                <td className="ui-cell-strong">{toTitleCase(f.nombre)}</td>
                <td className="ui-cell-muted">{f.nit || ''}</td>
                <td className="ui-cell-num">{f.d30 ? dinero(f.d30) : ''}</td>
                <td className="ui-cell-num">{f.d60 ? dinero(f.d60) : ''}</td>
                <td className="ui-cell-num">{f.mas ? <span className="font-semibold text-brand-alert">{dinero(f.mas)}</span> : ''}</td>
                <td className="ui-cell-num ui-cell-strong">{dinero(f.total)}</td>
                <td className="ui-cell-num"><button type="button" className="ui-icon-btn" title={cobrar ? 'Ver / Recaudar' : 'Ver / Pagar'} aria-label={cobrar ? 'Ver / Recaudar' : 'Ver / Pagar'}><span className="material-symbols-outlined">visibility</span></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!cobrar && depositos.length > 0 && (
        <>
          <h3 className="ui-section-title mt-8 mb-3">Depósitos de terceros (custodia y garantías)</h3>
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead><tr><th>Tercero</th><th className="ui-cell-num">En custodia</th><th className="ui-cell-num">Garantías</th><th className="ui-cell-num">Total le debes</th></tr></thead>
              <tbody>{depositos.map((d) => (
                <tr key={d.terceroId || 'sin'} className="cursor-pointer" onClick={() => d.terceroId && onAbrir(d.terceroId)}>
                  <td className="ui-cell-strong">{toTitleCase(d.nombre)}</td><td className="ui-cell-num">{d.custodia ? dinero(d.custodia) : ''}</td><td className="ui-cell-num">{d.garantias ? dinero(d.garantias) : ''}</td><td className="ui-cell-num ui-cell-strong">{dinero(d.total)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
      {favor.length > 0 && (
        <>
          <h3 className="ui-section-title mt-8 mb-3">{cobrar ? 'Saldos a favor (bonos por redimir)' : 'Pagado de más a proveedores'}</h3>
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead><tr><th>Tercero</th><th className="ui-cell-num">Saldo a favor</th></tr></thead>
              <tbody>{favor.map((f) => <tr key={f.terceroId}><td className="ui-cell-strong">{toTitleCase(f.nombre)}</td><td className="ui-cell-num">{dinero(f.saldo)}</td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
};

// Todo lo de un tercero: cuánto debe, cuánto se le debe y los documentos que lo explican.
const ExtractoTercero = ({ terceroId, cuentas, onClose, onDocumento, onChanged }) => {
  const [datos, setDatos] = useState(null);
  const [accion, setAccion] = useState(null);
  useEffect(() => { api(`terceros/${terceroId}/extracto`).then(setDatos).catch(() => setDatos({ tercero: {}, conceptos: [] })); }, [terceroId]);
  const saldo = (cuenta) => datos?.conceptos.find((c) => c.cuenta === cuenta)?.saldo || 0;
  const debe = saldo('1305');
  const leDebemos = saldo('2335');
  const reembolsable = saldo('1380');
  const base = { terceroId };
  return (
    <Dialog onClose={onClose} title={datos ? toTitleCase(datos.tercero.razon_social || 'Tercero') : 'Cargando…'} subtitle={datos?.tercero.nit_id || 'Extracto del tercero'} icon="person_search" size="xl"
      footer={datos && (
        <>
          {debe > 0 && leDebemos > 0 && <button type="button" className="ui-btn ui-btn-secondary mr-auto" onClick={() => onDocumento({ ...base, tipo: 'CC', total: String(Math.min(debe, leDebemos)) })}>Cruzar cuentas ({dinero(Math.min(debe, leDebemos))})</button>}
          {datos.cobrarPorEvento.some((e) => e.saldo < 0 && e.quotationId) && datos.cobrarPorEvento.some((e) => e.saldo > 0 && e.quotationId) && <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setAccion('bono')}>Aplicar bono</button>}
          {datos.pagarPorEvento.filter((e) => e.saldo > 0).length > 1 && <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setAccion('lote')}>Pago en lote</button>}
          {leDebemos > 0 && <button type="button" className="ui-btn ui-btn-secondary" onClick={() => onDocumento({ ...base, tipo: 'CE', total: String(leDebemos) })}>Registrar pago</button>}
          {reembolsable > 0 && <button type="button" className="ui-btn ui-btn-secondary" onClick={() => onDocumento({ ...base, tipo: 'CI', imputacion: 'reembolsable', total: String(reembolsable), detalle: 'Cobro reembolsable' })}>Registrar cobro reembolsable ({dinero(reembolsable)})</button>}
          {datos.cobrarPorEvento.filter((e) => e.saldo > 0).length > 1 && <button type="button" className="ui-btn ui-btn-secondary" data-testid="tes-recaudar-lote" onClick={() => setAccion('recaudo')}>Recaudar seleccionadas</button>}
          {debe > 0 && <button type="button" className="ui-btn ui-btn-primary" onClick={() => onDocumento({ ...base, tipo: 'CI', total: String(debe) })}>Registrar recaudo</button>}
        </>
      )}>
      {accion === 'bono' && <AplicarBono terceroId={terceroId} eventos={datos.cobrarPorEvento} onClose={() => setAccion(null)} onSaved={onChanged} />}
      {accion === 'lote' && <PagoEnLote terceroId={terceroId} eventos={datos.pagarPorEvento} cuentas={cuentas} onClose={() => setAccion(null)} onSaved={onChanged} />}
      {accion === 'recaudo' && <PagoEnLote recaudo terceroId={terceroId} eventos={datos.cobrarPorEvento} cuentas={cuentas} onClose={() => setAccion(null)} onSaved={onChanged} />}
      {!datos && <p className="ui-table-empty">Cargando…</p>}
      {datos && datos.conceptos.length === 0 && <p className="ui-table-empty">Este tercero todavía no tiene movimientos.</p>}
      {datos?.conceptos.map((c) => (
        <section key={c.cuenta} className="mb-6 last:mb-0">
          <div className="mb-2 flex items-baseline justify-between">
            <h4 className="ui-label">{c.nombre}</h4>
            <span className="text-base font-semibold tabular-nums">{dinero(c.saldo)}</span>
          </div>
          <div className="ui-table-wrap">
            <table className="ui-table ui-table-dense">
              <thead><tr><th>Fecha</th><th>Documento</th><th>Evento</th><th>Concepto</th><th className="ui-cell-num">Sube</th><th className="ui-cell-num">Baja</th><th className="ui-cell-num">Saldo</th></tr></thead>
              <tbody>
                {c.movimientos.map((m) => (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap">{fechaCorta(m.fecha)}</td>
                    <td className="ui-cell-strong whitespace-nowrap">{numeroDocumento(m.documento)}</td>
                    <td>{m.documento.quotation?.consecutivo ? formatoSS(m.documento.quotation.consecutivo) : ''}</td>
                    <td className="ui-cell-muted">{m.documento.detalle || m.descripcion}</td>
                    <td className="ui-cell-num">{m.sube ? dinero(m.sube) : ''}</td>
                    <td className="ui-cell-num">{m.baja ? dinero(m.baja) : ''}</td>
                    <td className="ui-cell-num ui-cell-strong">{dinero(m.saldo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </Dialog>
  );
};

const ESTADOS_EVENTO = { CONTRATADO: 'info', 'EN PRODUCCIÓN': 'warn', CERRADO: 'off' };

// Cerrar un evento es declarar que se revisó: dos puntos bloquean y tres se confirman a mano.
const CierreOrden = ({ eventoId, onClose, onChanged }) => {
  const [datos, setDatos] = useState(null);
  const [numero, setNumero] = useState('');
  const [confirmadas, setConfirmadas] = useState({});
  const [error, setError] = useState('');
  useEffect(() => { api(`eventos/${eventoId}/cierre`).then((d) => { setDatos(d); setNumero(d.evento.numeroFactura || ''); }); }, [eventoId]);
  const enviar = async (accion, cuerpo) => {
    setError('');
    try {
      await axios.post(`/api/tesoreria/eventos/${eventoId}/${accion}`, cuerpo, { withCredentials: true });
      onChanged();
    } catch (fallo) {
      setError(fallo.response?.data?.error || 'No se pudo completar.');
    }
  };
  const cerrado = datos?.evento.cerrado;
  return (
    <Dialog onClose={onClose} title={datos ? `${cerrado ? 'Evento cerrado' : 'Cerrar evento'} ${datos.evento.consecutivo}` : 'Cargando…'} subtitle={datos?.evento.nombre} icon="fact_check" size="md"
      footer={datos && (
        <>
          {error && <p className="mr-auto text-sm font-semibold text-brand-alert" role="alert">{error}</p>}
          <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cancelar</button>
          {cerrado
            ? <button type="button" className="ui-btn ui-btn-primary" onClick={() => enviar('reabrir', {})}>Reabrir evento</button>
            : <button type="button" className="ui-btn ui-btn-primary" data-testid="tes-cerrar" onClick={() => enviar('cerrar', { numeroFactura: numero, confirmaciones: confirmadas })}>Cerrar evento</button>}
        </>
      )}>
      {!datos && <p className="ui-table-empty">Revisando…</p>}
      <ul className="space-y-3">
        {datos?.puntos.filter((p) => p.aplica !== false).map((p) => (
          <li key={p.clave} className="flex items-start gap-3 rounded-lg border border-border-color p-3">
            <span className={`material-symbols-outlined ${p.ok ? 'text-primary' : 'text-brand-alert'}`}>{p.ok ? 'check_circle' : p.clase === 'bloqueante' ? 'block' : 'error'}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-text-dark">{p.nombre}{p.valor > 0 ? ` · ${dinero(p.valor)}` : ''}</p>
              {p.clave === 'numero' && !cerrado
                ? <input className="ui-input mt-2" placeholder="Número de la factura" value={numero} onChange={(e) => setNumero(e.target.value)} />
                : p.ok || p.clase === 'bloqueante' || cerrado
                  ? <p className="text-sm text-text-muted">{p.mensaje}</p>
                  : (
                    <label className="mt-1 flex items-center gap-2 text-sm text-text-dark">
                      <input type="checkbox" checked={confirmadas[p.clave] === true} onChange={(e) => setConfirmadas({ ...confirmadas, [p.clave]: e.target.checked })} />
                      {p.mensaje}
                    </label>
                  )}
            </div>
          </li>
        ))}
      </ul>
    </Dialog>
  );
};

const TIPOS_FILTRO = {
  FV: 'FV — Factura venta', CI: 'CI — Comprobante ingreso', FC: 'FC — Factura compra', CE: 'CE — Comprobante egreso', NC: 'NC — Nota crédito / Bono', RB: 'RB — Aplicación de bono',
  ADV: 'ADV — Anticipo', GAR: 'GAR — Garantía', DIV: 'DIV — Dividendo', CC: 'CC — Cruce de cuentas', TR: 'TR — Traslado entre cuentas', CG: 'CG — Comprobante general', OT: 'OT — Otro',
};

// Columnas de documentos cuyo valor no es un campo directo.
const DOC_ORDEN = {
  numero: (d) => d.numeroExterno || numeroDocumento(d),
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
                    <td>{String(o.evento || '').slice(0, 40)}</td><td>{toTitleCase(o.cliente || '')}</td>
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

const Eventos = ({ datos, busqueda, onDetalle, onNueva, onAnular }) => {
  const [estado, setEstado] = useState('');
  const [anio, setAnio] = useState('');
  const [mes, setMes] = useState('');
  const [pagina, setPagina] = useState(1);
  const [porAbrir, setPorAbrir] = useState(false);
  const [listado, setListado] = useState(false);
  const [orden, setOrden] = useState({ campo: 'consecutivo', asc: false });
  if (!datos) return <p className="ui-table-empty">Cargando…</p>;
  // Un evento entra a tesorería con su primer documento; los aprobados que aún no tienen ninguno se ven aparte.
  const filtradas = datos.filas.filter((f) => (estado === 'ANULADA' ? f.anulada : !f.anulada && (porAbrir ? !f.enTesoreria : f.enTesoreria)) && (!anio || diaLocal(f.fechaEvento).slice(0, 4) === anio) && (!mes || diaLocal(f.fechaEvento).slice(5, 7) === mes) && (!estado || estado === 'ANULADA' || f.estado === estado) && (!busqueda || matchesSearch(`${f.consecutivo} ${f.evento} ${f.cliente} ${f.vendedor}`, busqueda)));
  const filas = ordenarFilas(filtradas, orden);
  const ordenar = (campo) => { setOrden(siguienteOrden(orden, campo)); setPagina(1); };
  const anios = [...new Set(datos.filas.map((f) => diaLocal(f.fechaEvento).slice(0, 4)).filter(Boolean))].sort().reverse();
  const paginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA));
  const actual = Math.min(pagina, paginas);
  const t = datos.totales;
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
        <Tarjeta titulo="Eventos" valor={t.eventos} />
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
            {t.anuladas > 0 && <option value="ANULADA">Anuladas</option>}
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
        <button type="button" className="ui-btn ui-btn-secondary ml-auto self-end" onClick={onNueva} data-testid="tes-orden-nueva"><span className="material-symbols-outlined text-[18px]">add</span>Nueva Orden</button>
      </div>
      {t.porAbrir > 0 && (
        <label className="mb-4 flex items-center gap-2 text-sm text-text-muted">
          <input type="checkbox" checked={porAbrir} onChange={(e) => { setPorAbrir(e.target.checked); setPagina(1); }} />
          Ver los {t.porAbrir} aprobados que todavía no tienen documentos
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
                <td>{toTitleCase(f.cliente)}</td>
                <td><button type="button" className="text-left hover:underline" onClick={() => onDetalle(f.id)}>{f.evento}</button></td>
                <td>{f.anulada ? <StatusBadge tone="bad">ANULADA</StatusBadge> : <StatusBadge tone={ESTADOS_EVENTO[f.estado]}>{f.estado}</StatusBadge>}</td>
                <td className="whitespace-nowrap">{fechaCorta(f.fechaEvento)}</td>
                <td className="whitespace-nowrap ui-cell-muted">{fechaCorta(f.fechaSolicitud)}</td>
                <td>{f.tipoCobro}</td>
                <td className="ui-cell-muted">{toTitleCase(f.vendedor)}</td>
                <td className="ui-cell-num">
                  <div className="flex justify-end gap-1">
                    <button type="button" className="ui-icon-btn" title="Ver la orden" data-testid="tes-orden-ver" onClick={() => onDetalle(f.id)}><span className="material-symbols-outlined">visibility</span></button>
                    <button type="button" className="ui-icon-btn" title="Editar la orden" data-testid="tes-orden-editar" onClick={() => onDetalle(f.id, true)}><span className="material-symbols-outlined">edit_square</span></button>
                    <button type="button" className={`ui-icon-btn ${f.anulada ? '' : 'text-brand-alert'}`} title={f.anulada ? 'Reactivar la orden' : 'Anular la orden'} data-testid="tes-orden-anular" onClick={() => onAnular(f)}><span className="material-symbols-outlined">{f.anulada ? 'undo' : 'delete'}</span></button>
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

const Bancos = ({ cuentas, resumen, onNuevaCuenta, onChanged }) => {
  const [conciliando, setConciliando] = useState(null);
  const [negativos, setNegativos] = useState(false);
  const cajas = cuentas.filter((c) => (c.codigo === '1105' || c.codigo.startsWith('111')) && !c.esPadre && c.activa);
  const [elegida, setElegida] = useState(null);
  const [detalle, setDetalle] = useState(null);
  const codigo = elegida || cajas[0]?.codigo;
  useEffect(() => {
    if (!codigo) return;
    setDetalle(null);
    api(`cuentas/${codigo}/movimientos`).then(setDetalle).catch(() => setDetalle({ movimientos: [] }));
  }, [codigo, cuentas]);
  const total = cajas.filter((c) => !c.personal).reduce((s, c) => s + c.saldo, 0);
  const deTerceros = resumen ? Math.max(resumen.ivaPorPagar, 0) + resumen.custodia + resumen.garantias : 0;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_1fr]">
      <div className="ui-card p-2 self-start">
        {cajas.map((c) => (
          <button key={c.codigo} type="button" onClick={() => setElegida(c.codigo)} className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm ${c.codigo === codigo ? 'bg-background-light font-semibold' : ''}`}>
            <span className="min-w-0">
              <span className="block truncate text-text-dark">{c.nombre}</span>
              <span className="block text-xs font-normal text-text-muted">{c.codigo === '1105' ? 'Efectivo, no se concilia' : c.personal ? 'Cuenta personal' : c.numero || c.banco || 'Banco'}</span>
            </span>
            <span className={`tabular-nums ${c.saldo < 0 ? 'text-brand-alert' : 'text-text-dark'}`}>{dinero(c.saldo)}</span>
          </button>
        ))}
        <div className="mt-2 space-y-1 border-t border-border-color px-3 py-3 text-sm">
          <p className="flex justify-between"><span className="text-text-muted">Total en cuentas</span><b className="tabular-nums">{dinero(total)}</b></p>
          <p className="flex justify-between"><span className="text-text-muted">De terceros (IVA, custodia, garantías)</span><span className="tabular-nums">{dinero(deTerceros)}</span></p>
          <p className="flex justify-between"><span className="text-text-muted">Disponible libre</span><b className="tabular-nums">{dinero(total - deTerceros)}</b></p>
        </div>
        <button type="button" className="mx-3 mb-1 block text-left text-sm font-semibold text-text-dark underline" onClick={() => setNegativos(true)} data-testid="tes-ver-negativos">Ver cuentas en negativo</button>
        {negativos && <CuentasNegativo onClose={() => setNegativos(false)} />}
        <button type="button" className="ui-btn ui-btn-secondary m-2" onClick={onNuevaCuenta}><span className="material-symbols-outlined text-[18px]">add</span>Nueva cuenta</button>
      </div>
      <div className="self-start">
        {conciliando && <Conciliacion cuenta={conciliando} onClose={() => setConciliando(null)} onChanged={onChanged} />}
        {detalle?.cuenta && detalle.cuenta.codigo !== '1105' && !detalle.cuenta.personal && (
          <div className="ui-card mb-3 flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="font-semibold text-text-dark">{detalle.cuenta.nombre}</p>
              <p className="text-sm text-text-muted">Carga el extracto del banco y empareja cada movimiento con su documento.</p>
            </div>
            <button type="button" className="ui-btn ui-btn-primary" onClick={() => setConciliando(detalle.cuenta)} data-testid="tes-conciliar"><span className="material-symbols-outlined text-[18px]">compare_arrows</span>Conciliar</button>
          </div>
        )}
      <div className="ui-table-wrap">
        <table className="ui-table">
          <thead><tr><th>Fecha</th><th>Documento</th><th>Tercero / detalle</th><th className="ui-cell-num">Entra</th><th className="ui-cell-num">Sale</th><th className="ui-cell-num">Saldo</th></tr></thead>
          <tbody>
            {!detalle && <tr><td colSpan="6" className="ui-table-empty">Cargando movimientos…</td></tr>}
            {detalle && detalle.movimientos.length === 0 && <tr><td colSpan="6" className="ui-table-empty">Esta cuenta todavía no tiene movimientos.</td></tr>}
            {detalle?.movimientos.slice(0, 200).map((m) => (
              <tr key={m.id}>
                <td className="whitespace-nowrap">{fechaCorta(m.fecha)}</td>
                <td className="ui-cell-strong whitespace-nowrap">{numeroDocumento(m.documento)}</td>
                <td>{toTitleCase(m.documento.tercero?.razon_social || '') || m.documento.detalle || m.descripcion}</td>
                <td className="ui-cell-num">{m.entra ? dinero(m.entra) : ''}</td>
                <td className="ui-cell-num">{m.sale ? dinero(m.sale) : ''}</td>
                <td className="ui-cell-num ui-cell-strong">{dinero(m.saldo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </div>
    </div>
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
  const [pestana, setPestana] = useState('eventos');
  const [datos, setDatos] = useState({ documentos: [], cuentas: [], terceros: [], ordenes: [], tipos: {}, resumen: null, cobrar: null, pagar: null, eventos: null, depositos: [] });
  const [cargando, setCargando] = useState(true);
  const [filtros, setFiltros] = useState({ tipo: '', anio: '', mes: '', estado: '' });
  const [busqueda, setBusqueda] = useState('');
  const [pagina, setPagina] = useState(1);
  const [nuevo, setNuevo] = useState(null);
  const [extracto, setExtracto] = useState(null);
  const [cxp, setCxp] = useState(null);
  const [cierre, setCierre] = useState(null);
  const [ordenNueva, setOrdenNueva] = useState(false);
  const [editarOrden, setEditarOrden] = useState(false);
  const [ordenAnular, setOrdenAnular] = useState(null);
  const [detalle, setDetalle] = useState(null);
  const [abierto, setAbierto] = useState(null);
  const [fechaDe, setFechaDe] = useState(null);
  const [nuevaCuenta, setNuevaCuenta] = useState(false);
  const [importando, setImportando] = useState(false);
  const { user } = useAuth();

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
      && (!filtros.estado || (filtros.estado === 'anulado') === Boolean(d.anulado))
      && (!filtros.anio || String(d.fecha).slice(0, 4) === filtros.anio)
      && (!filtros.mes || String(d.fecha).slice(5, 7) === filtros.mes)
      && (!busqueda || matchesSearch(`${numeroDocumento(d)} ${d.numeroExterno || ''} ${d.tercero?.razon_social || ''} ${d.detalle || ''} ${d.quotation?.nombre_evento || ''} ${d.quotation?.consecutivo || ''}`, busqueda))),
  [datos.documentos, datos.tipos, filtros, busqueda]);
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
      {detalle && <DetalleEvento eventoId={detalle} editarAlAbrir={editarOrden} vendedores={datos.terceros.filter((t) => t.esVendedor)} onClose={() => setDetalle(null)} onChanged={cargar} onCierre={(id) => { setDetalle(null); setCierre(id); }} onDocumento={(inicial) => { setDetalle(null); setNuevo({ inicial }); }} onAbrirDocumento={(d) => { setDetalle(null); abrir(d); }} />}
      {cierre && <CierreOrden eventoId={cierre} onClose={() => setCierre(null)} onChanged={() => { setCierre(null); cargar(); }} />}
      {cxp && <DetalleCxP terceroId={cxp} cuentas={datos.cuentas} onClose={() => setCxp(null)} onChanged={() => { setCxp(null); cargar(); }} onDocumento={(inicial) => { setCxp(null); setNuevo({ clave: `cxp-${Date.now()}`, inicial }); }} />}
      {extracto && <ExtractoTercero terceroId={extracto} cuentas={datos.cuentas} onChanged={() => { setExtracto(null); cargar(); }} onClose={() => setExtracto(null)} onDocumento={(inicial) => { setExtracto(null); setNuevo({ inicial }); }} />}
      {fechaDe && <EditarFecha doc={fechaDe} onClose={() => setFechaDe(null)} onSaved={() => { setFechaDe(null); cargar(); }} />}
      {abierto && <DetalleDocumento doc={abierto} cuentas={datos.cuentas} onClose={() => setAbierto(null)} onChanged={() => { setAbierto(null); cargar(); }} onEditar={() => { setNuevo({ inicial: formularioDe(abierto), editarId: abierto.id }); setAbierto(null); }} />}
      {nuevo && <NuevoDocumento key={nuevo.clave || 'nuevo'} onClose={() => setNuevo(null)} onSaved={(doc, extra) => { cargar(); setNuevo(extra?.pagar && doc ? { clave: `pago-${doc.id}`, inicial: pagoDe(doc, datos.terceros) } : null); }} cuentas={datos.cuentas} terceros={datos.terceros} ordenes={datos.ordenes} inicial={nuevo.inicial} editarId={nuevo.editarId} />}
      {importando && <ImportarQoda onClose={() => setImportando(false)} onDone={cargar} />}
      {nuevaCuenta && <NuevaCuenta onClose={() => setNuevaCuenta(false)} onSaved={() => { setNuevaCuenta(false); cargar(); }} />}

      <div className="ui-page flex-1 overflow-auto">
        <PageHeader title="Tesorería" subtitle="Se registran documentos y el sistema calcula los saldos.">
          {['eventos', 'documentos', 'terceros'].includes(pestana) && <SearchInput value={busqueda} onChange={setBusqueda} placeholder="Buscar…" />}
          {user?.role === 'ADMIN' && <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setImportando(true)} data-testid="tes-importar"><span className="material-symbols-outlined text-[18px]">database_upload</span>Traer datos de Qoda</button>}
          <button type="button" className="ui-btn ui-btn-primary" onClick={() => setNuevo({})} data-testid="tes-nuevo">
            <span className="material-symbols-outlined text-[18px]">post_add</span>
            Nuevo documento
          </button>
        </PageHeader>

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
                  {Object.keys(datos.tipos).map((clave) => <option key={clave} value={clave}>{TIPOS_FILTRO[clave] || `${clave} — ${datos.tipos[clave]}`}</option>)}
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
              <div><label className="ui-field-label">Estado</label>
                <select className="ui-input" value={filtros.estado} onChange={(e) => setFiltros({ ...filtros, estado: e.target.value })} data-testid="tes-doc-estado">
                  <option value="">Todos</option>
                  <option value="vigente">Vigente</option>
                  <option value="anulado">Anulado</option>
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
                      <td className="ui-cell-strong whitespace-nowrap">{d.numeroExterno || numeroDocumento(d)}{d.numeroExterno && <span className="block text-xs font-normal text-text-muted">{numeroDocumento(d)}</span>}</td>
                      <td>{formatoSS(d.quotation ? d.quotation.consecutivo : d.ordenRef)}</td>
                      <td>{toTitleCase(d.tercero?.razon_social || '')}</td>
                      <td className="whitespace-nowrap">{fechaCorta(d.fecha)}</td>
                      <td className="ui-cell-num">{dinero(d.subtotal)}</td>
                      <td className="ui-cell-num">{dinero(d.iva)}</td>
                      <td className="ui-cell-num">{dinero(d.retencion)}</td>
                      <td className="ui-cell-num ui-cell-strong">{dinero(d.total)}</td>
                      <td><StatusBadge tone={d.anulado ? 'bad' : 'ok'}>{d.anulado ? 'ANULADO' : 'VIGENTE'}</StatusBadge></td>
                      <td className="ui-cell-num">
                        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                          <button type="button" className="ui-icon-btn" title="Ver asientos" data-testid="tes-doc-ver" onClick={() => abrir(d)}><span className="material-symbols-outlined">visibility</span></button>
                          {!d.anulado && d.tipo !== 'CG' && <button type="button" className="ui-icon-btn" title="Editar documento" data-testid="tes-doc-editar" onClick={() => api(`documentos/${d.id}`).then((completo) => setNuevo({ inicial: formularioDe(completo), editarId: d.id }))}><span className="material-symbols-outlined">edit_square</span></button>}
                          {!d.anulado && <button type="button" className="ui-icon-btn" title="Editar fecha" data-testid="tes-doc-fecha" onClick={() => setFechaDe(d)}><span className="material-symbols-outlined">calendar_month</span></button>}
                          <button type="button" className={`ui-icon-btn ${d.anulado ? '' : 'text-brand-alert'}`} title={d.anulado ? 'Reactivar' : 'Anular'} data-testid="tes-doc-anular" onClick={() => abrir(d)}><span className="material-symbols-outlined">{d.anulado ? 'undo' : 'delete'}</span></button>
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

        {pestana === 'eventos' && <Eventos datos={datos.eventos} busqueda={busqueda} onDetalle={(id, editar = false) => { setEditarOrden(editar); setDetalle(id); }} onNueva={() => setOrdenNueva(true)} onAnular={setOrdenAnular} />}
        {pestana === 'cobrar' && <Cartera lado="cobrar" datos={datos.cobrar} onAbrir={setExtracto} />}
        {pestana === 'pagar' && <Cartera lado="pagar" datos={datos.pagar} onAbrir={setCxp} depositos={datos.depositos} />}
        {pestana === 'bancos' && <Bancos cuentas={datos.cuentas} resumen={datos.resumen} onNuevaCuenta={() => setNuevaCuenta(true)} onChanged={cargar} />}

        {pestana === 'terceros' && (
          <Terceros terceros={datos.terceros} busqueda={busqueda} onExtracto={setExtracto} onChanged={cargar} />
        )}

        {pestana === 'caja' && <CajaMenor version={datos.documentos} onDocumento={(inicial) => setNuevo({ inicial })} />}
        {pestana === 'informes' && <Informes eventos={datos.eventos} />}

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
