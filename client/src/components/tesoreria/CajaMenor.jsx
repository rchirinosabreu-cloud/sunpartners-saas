import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import StatusBadge from '../ui/StatusBadge';
import Dialog from '../ui/Dialog';
import { dinero, fechaCorta } from './formato';
import { toTitleCase } from '../../utils/formatters';

const VISTAS = [['ciclo', 'Ciclo en curso'], ['solicitudes', 'Solicitudes de reembolso'], ['historial', 'Historial y hallazgos']];

const Tarjeta = ({ titulo, valor, nota, alerta }) => (
  <div className="ui-card p-4">
    <p className="ui-label">{titulo}</p>
    <p className={`mt-2 text-xl font-semibold tabular-nums ${alerta ? 'text-brand-alert' : 'text-text-dark'}`}>{valor}</p>
    {nota && <p className="mt-1 text-xs text-text-muted">{nota}</p>}
  </div>
);

const Aclarar = ({ hallazgo, onClose, onSaved }) => {
  const [texto, setTexto] = useState(hallazgo.aclaracion || '');
  const [error, setError] = useState('');
  const guardar = async () => {
    try {
      await axios.post('/api/tesoreria/caja-menor/aclaraciones', { clave: hallazgo.clave, texto }, { withCredentials: true });
      onSaved();
    } catch (fallo) {
      setError(fallo.response?.data?.error || 'No se pudo guardar.');
    }
  };
  return (
    <Dialog onClose={onClose} title={`Aclarar: ${hallazgo.tipo}`} subtitle="Aclarar deja constancia; no corrige el dato." icon="rate_review" size="md" footer={(
      <>
        {error && <p className="mr-auto text-sm font-semibold text-brand-alert">{error}</p>}
        <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="ui-btn ui-btn-primary" onClick={guardar}>Guardar aclaración</button>
      </>
    )}>
      <p className="mb-3 text-sm text-text-muted">{hallazgo.documento} · {hallazgo.detalle}</p>
      <textarea className="ui-input" style={{ height: 120, padding: 12 }} placeholder="Qué pasó y quién lo autorizó" value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus />
    </Dialog>
  );
};

const CajaMenor = ({ onDocumento, version }) => {
  const [vista, setVista] = useState('ciclo');
  const [datos, setDatos] = useState(null);
  const [aclarando, setAclarando] = useState(null);
  const [error, setError] = useState('');
  const cargar = useCallback(() => axios.get('/api/tesoreria/caja-menor', { withCredentials: true }).then((r) => setDatos(r.data)), []);
  useEffect(() => { cargar(); }, [cargar, version]);

  if (!datos) return <p className="ui-table-empty">Cargando…</p>;
  if (!datos.configurada) return <p className="ui-table-empty">Todavía no hay una cuenta configurada como fondo de caja menor.</p>;

  const pedir = async () => {
    setError('');
    try {
      await axios.post('/api/tesoreria/caja-menor/solicitudes', {}, { withCredentials: true });
      await cargar();
      setVista('solicitudes');
    } catch (fallo) {
      setError(fallo.response?.data?.error || 'No se pudo preparar la solicitud.');
    }
  };

  return (
    <>
      {aclarando && <Aclarar hallazgo={aclarando} onClose={() => setAclarando(null)} onSaved={() => { setAclarando(null); cargar(); }} />}
      <div className="mb-5 flex flex-wrap gap-2 print:hidden">
        {VISTAS.map(([clave, nombre]) => (
          <button key={clave} type="button" data-testid={`cm-${clave}`} onClick={() => setVista(clave)} className={`ui-btn ${vista === clave ? 'ui-btn-primary' : 'ui-btn-secondary'}`}>
            {nombre}{clave === 'historial' && datos.sinAclarar > 0 ? ` (${datos.sinAclarar})` : ''}
          </button>
        ))}
      </div>

      {datos.avisos.map((aviso) => (
        <div key={aviso} className="ui-card mb-3 flex items-center gap-3 border-brand-alert p-3 text-sm text-text-dark">
          <span className="material-symbols-outlined text-brand-alert">notification_important</span>{aviso}
        </div>
      ))}
      {datos.sinAclarar > 0 && vista !== 'historial' && (
        <div className="ui-card mb-3 flex items-center gap-3 p-3 text-sm text-text-dark">
          <span className="material-symbols-outlined text-brand-alert">report</span>
          {datos.sinAclarar} hallazgos sin aclarar.
          <button type="button" className="font-semibold text-primary hover:underline" onClick={() => setVista('historial')}>Verlos</button>
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tarjeta titulo="Fondo autorizado" valor={dinero(datos.fondoAutorizado)} nota={datos.cuenta.nombre} />
        <Tarjeta titulo="En la billetera" valor={dinero(datos.billetera)} alerta={datos.billetera < 0} />
        <Tarjeta titulo="Pendiente de reembolso" valor={dinero(datos.pendienteReembolso)} nota={datos.solicitado ? `${dinero(datos.solicitado)} ya solicitados` : null} />
        <Tarjeta titulo="Anticipos por legalizar" valor={dinero(datos.anticiposValor)} nota={datos.anticipos.length ? `${datos.anticipos.length} anticipo(s)` : null} />
        <Tarjeta titulo="Diferencia del fondo" valor={dinero(datos.diferencia)} alerta={Math.abs(datos.diferencia) > 0.5} nota="Billetera, pendiente y anticipos, menos el fondo" />
      </div>
      {datos.componentes.length > 0 && (
        <div className="ui-card mb-5 p-4" data-testid="cm-diferencia">
          <p className="ui-label mb-2">Qué explica la diferencia</p>
          {datos.componentes.map((c) => (
            <div key={`${c.nombre}-${c.clave}`} className="flex justify-between border-b border-border-color py-1.5 text-sm last:border-b-0">
              <span className="text-text-dark">{c.nombre}</span><span className="tabular-nums text-text-dark">{dinero(c.monto)}</span>
            </div>
          ))}
        </div>
      )}

      {vista === 'ciclo' && (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h3 className="ui-section-title">Qué se va a reembolsar</h3>
            <div className="flex items-center gap-3">
              {error && <p className="text-sm font-semibold text-brand-alert">{error}</p>}
              <button type="button" className="ui-btn ui-btn-secondary" onClick={() => onDocumento({ tipo: 'CE', cuentaCaja: datos.cuenta.codigo })}>Registrar gasto</button>
              <button type="button" className="ui-btn ui-btn-primary" data-testid="cm-pedir" disabled={datos.ciclo.length === 0} onClick={pedir}>Preparar solicitud de reembolso</button>
            </div>
          </div>
          {datos.porTipo?.some((t) => t.tipo) && (
            <div className="mb-2 flex flex-wrap gap-2">
              {datos.porTipo.map((t) => <span key={t.tipo || 'sin'} className="ui-badge ui-badge-off">{t.nombre} · {dinero(t.valor)}</span>)}
            </div>
          )}
          {datos.porBeneficiario.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-2">
              {datos.porBeneficiario.map((b) => <span key={b.nombre} className="ui-badge ui-badge-off">{toTitleCase(b.nombre)} · {dinero(b.valor)}</span>)}
            </div>
          )}
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead><tr><th>Fecha</th><th>Documento</th><th>Beneficiario</th><th>Detalle</th><th className="ui-cell-num">Valor</th></tr></thead>
              <tbody>
                {datos.ciclo.length === 0 && <tr><td colSpan="5" className="ui-table-empty">No hay gastos nuevos desde el último corte.</td></tr>}
                {datos.ciclo.map((m) => (
                  <tr key={m.docId}>
                    <td className="whitespace-nowrap">{fechaCorta(m.fecha)}</td><td className="ui-cell-strong">{m.documento}</td><td>{toTitleCase(m.tercero || '')}</td><td className="ui-cell-muted">{m.detalle}</td>
                    <td className={`ui-cell-num ${m.tipo === 'CE' && m.valor > datos.politica.topeGastoIndividual ? 'font-semibold text-brand-alert' : ''}`}>{dinero(m.valor)}</td>
                  </tr>
                ))}
                {datos.ciclo.length > 0 && <tr><td colSpan="4" className="ui-cell-strong">Total del ciclo</td><td className="ui-cell-num ui-cell-strong">{dinero(datos.gastadoCiclo)}</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-text-muted">Tope por gasto: {dinero(datos.politica.topeGastoIndividual)}. Se repone cada {datos.politica.reposicionDias} días o al ejecutar el {Math.round(datos.politica.reposicionPctEjecutado * 100)} % del fondo.</p>
        </>
      )}

      {vista === 'solicitudes' && (
        <div className="space-y-4">
          {datos.solicitudes.length === 0 && <p className="ui-table-empty">Todavía no se ha pedido ningún reembolso.</p>}
          {datos.solicitudes.map((s) => (
            <section key={s.id} className="ui-card p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-text-dark">Solicitud {s.numero} · {dinero(s.total)}</p>
                  <p className="text-xs text-text-muted">Gastos del {fechaCorta(s.desde)} al {fechaCorta(s.hasta)} · pedida el {fechaCorta(s.creada)}{s.reposicion ? ` · repuesta con ${s.reposicion.documento} el ${fechaCorta(s.reposicion.fecha)}` : ''}</p>
                </div>
                <div className="flex items-center gap-2 print:hidden">
                  <StatusBadge tone={s.estado === 'REEMBOLSADA' ? 'ok' : 'warn'}>{s.estado}</StatusBadge>
                  <button type="button" className="ui-btn ui-btn-secondary" onClick={() => window.print()}>Imprimir</button>
                  {s.estado === 'PENDIENTE' && <button type="button" className="ui-btn ui-btn-primary" onClick={() => onDocumento({ tipo: 'TR', cuentaDestino: datos.cuenta.codigo, total: String(s.total), detalle: `Reposición de caja menor, solicitud ${s.numero}` })}>Registrar reposición</button>}
                </div>
              </div>
              <div className="ui-table-wrap">
                <table className="ui-table ui-table-dense">
                  <thead><tr><th>Fecha</th><th>Documento</th><th>Beneficiario</th><th>Detalle</th><th className="ui-cell-num">Valor</th></tr></thead>
                  <tbody>{(s.gastos || []).map((g) => <tr key={g.docId}><td>{fechaCorta(g.fecha)}</td><td className="ui-cell-strong">{g.documento}</td><td>{toTitleCase(g.tercero || '')}</td><td className="ui-cell-muted">{g.detalle}</td><td className="ui-cell-num">{dinero(g.valor)}</td></tr>)}</tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}

      {vista === 'historial' && (
        <>
          <h3 className="ui-section-title mb-3">Hallazgos</h3>
          <div className="ui-table-wrap mb-8">
            <table className="ui-table">
              <thead><tr><th>Hallazgo</th><th>Documento</th><th>Fecha</th><th>Detalle</th><th className="ui-cell-num">Monto</th><th>Aclaración</th><th></th></tr></thead>
              <tbody>
                {datos.hallazgos.length === 0 && <tr><td colSpan="7" className="ui-table-empty">Sin hallazgos. El fondo se ha manejado según la política.</td></tr>}
                {datos.hallazgos.map((h) => (
                  <tr key={h.clave}>
                    <td className="ui-cell-strong">{h.tipo}</td><td>{h.documento}</td><td className="whitespace-nowrap">{fechaCorta(h.fecha)}</td><td className="ui-cell-muted">{h.detalle}</td>
                    <td className="ui-cell-num">{h.monto === null ? '' : dinero(h.monto)}</td>
                    <td>{h.aclaracion || <StatusBadge tone="warn">SIN ACLARAR</StatusBadge>}</td>
                    <td className="ui-cell-num"><button type="button" className="ui-icon-btn" title="Aclarar" onClick={() => setAclarando(h)}><span className="material-symbols-outlined">rate_review</span></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="ui-section-title mb-3">Reembolsos</h3>
          <div className="ui-table-wrap mb-8">
            <table className="ui-table ui-table-dense">
              <thead><tr><th>N.º</th><th>Traslado</th><th>Fecha</th><th>Origen</th><th className="ui-cell-num">Egresos</th><th className="ui-cell-num">Cubierto</th><th className="ui-cell-num">Trasladado</th><th className="ui-cell-num">Diferencia</th><th>Oportunidad</th></tr></thead>
              <tbody>
                {datos.reembolsos.length === 0 && <tr><td colSpan="9" className="ui-table-empty">Todavía no se ha repuesto el fondo.</td></tr>}
                {datos.reembolsos.map((r) => (
                  <tr key={r.numero}>
                    <td className="ui-cell-strong">{r.numero}</td><td>{r.documento}</td><td className="whitespace-nowrap">{fechaCorta(r.fecha)}</td>
                    <td className="ui-cell-muted">{r.origen === 'solicitud' ? `Solicitud ${r.solicitud}` : 'Sin solicitud'}</td>
                    <td className="ui-cell-num">{r.egresos}</td><td className="ui-cell-num">{dinero(r.cubierto)}</td><td className="ui-cell-num">{dinero(r.monto)}</td>
                    <td className="ui-cell-num">{r.diferencia === null ? '' : dinero(r.diferencia)}</td>
                    <td>{r.diasTarde === null ? '' : r.diasTarde > 0 ? <StatusBadge tone="warn">{`${r.diasTarde} DÍAS TARDE`}</StatusBadge> : <StatusBadge tone="ok">A TIEMPO</StatusBadge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="ui-section-title mb-3">Movimientos del fondo</h3>
          <div className="ui-table-wrap">
            <table className="ui-table ui-table-dense">
              <thead><tr><th>Fecha</th><th>Documento</th><th>Tercero / detalle</th><th className="ui-cell-num">Entra</th><th className="ui-cell-num">Sale</th></tr></thead>
              <tbody>
                {datos.movimientos.length === 0 && <tr><td colSpan="5" className="ui-table-empty">El fondo no tiene movimientos desde su constitución.</td></tr>}
                {datos.movimientos.map((m) => <tr key={m.docId}><td>{fechaCorta(m.fecha)}</td><td className="ui-cell-strong">{m.documento}</td><td>{toTitleCase(m.tercero || '') || m.detalle}</td><td className="ui-cell-num">{m.neto > 0 ? dinero(m.neto) : ''}</td><td className="ui-cell-num">{m.neto < 0 ? dinero(-m.neto) : ''}</td></tr>)}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
};

export default CajaMenor;
