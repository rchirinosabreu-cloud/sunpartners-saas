import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import Dialog from '../ui/Dialog';
import { confirmDialog } from '../ui/ConfirmDialog';
import { dinero, fechaCorta, hoyColombia } from './formato';
import { leerArchivoExtracto } from './extracto';
import { matchesSearch } from '../../utils/formatters';

const VISTAS = [['conciliar', 'Conciliar'], ['cargos', 'Cargos bancarios'], ['tablero', 'Tablero'], ['hechas', 'Conciliaciones hechas'], ['cargue', 'Control de cargue']];
const firmado = (valor) => `${valor < 0 ? '−' : ''}${dinero(Math.abs(valor))}`;

const Columna = ({ titulo, filas, marcados, alternar, texto, vacio }) => {
  const [busqueda, setBusqueda] = useState('');
  const visibles = filas.filter((f) => !busqueda || matchesSearch(`${texto(f)} ${Math.abs(f.valor)}`, busqueda));
  return (
    <div className="flex min-h-0 flex-col rounded-lg border border-border-color">
      <div className="flex items-center justify-between gap-3 border-b border-border-color p-3">
        <p className="text-sm font-semibold text-text-dark">{titulo} <span className="font-normal text-text-muted">({filas.length})</span></p>
        <input type="search" className="ui-input max-w-44" style={{ height: 34 }} placeholder="Buscar…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      </div>
      <ul className="max-h-[46vh] overflow-y-auto">
        {visibles.length === 0 && <li className="ui-table-empty text-sm">{vacio}</li>}
        {visibles.map((f) => (
          <li key={f.id}>
            <label className={`flex cursor-pointer items-center gap-3 border-b border-border-color/60 px-3 py-2 text-sm ${marcados.has(f.id) ? 'bg-background-light' : ''}`}>
              <input type="checkbox" checked={marcados.has(f.id)} onChange={() => alternar(f.id)} />
              <span className="w-20 shrink-0 text-text-muted">{fechaCorta(f.fecha)}</span>
              <span className="min-w-0 flex-1 truncate">{texto(f)}</span>
              <span className={`shrink-0 font-semibold tabular-nums ${f.valor < 0 ? 'text-brand-alert' : 'text-text-dark'}`}>{firmado(f.valor)}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
};

// A la fecha de corte: si el saldo del extracto y el del sistema coinciden, y qué explica la diferencia.
const Tablero = ({ url }) => {
  const [hasta, setHasta] = useState(hoyColombia());
  const [t, setT] = useState(null);
  useEffect(() => { setT(null); axios.get(`${url}/tablero?hasta=${hasta}`, { withCredentials: true }).then((r) => setT(r.data)); }, [url, hasta]);
  const fila = (nombre, valor, nota, fuerte) => (
    <tr className={fuerte ? 'bg-background-light' : ''}><td className={fuerte ? 'ui-cell-strong' : 'pl-8'}>{nombre}{nota && <span className="ml-2 text-xs font-normal text-text-muted">{nota}</span>}</td><td className={`ui-cell-num ${fuerte ? 'ui-cell-strong' : ''} ${valor < -0.5 ? 'text-brand-alert' : ''}`}>{valor === null || valor === undefined ? '—' : firmado(valor)}</td></tr>
  );
  return (
    <div data-testid="conc-tablero">
      <div className="mb-3 max-w-52"><label className="ui-field-label">Fecha de corte</label><input type="date" className="ui-input" value={hasta} onChange={(e) => setHasta(e.target.value)} /></div>
      {!t && <p className="ui-table-empty">Calculando…</p>}
      {t?.sinExtracto && <p className="ui-table-empty">Esta cuenta todavía no tiene extractos cargados.</p>}
      {t && !t.sinExtracto && (
        <>
          <div className="ui-table-wrap">
            <table className="ui-table ui-table-dense">
              <tbody>
                {fila('Saldo según el banco', t.saldoBanco, t.traeSaldo ? `extracto cargado hasta ${fechaCorta(t.extractoHasta)}` : 'este extracto no trae saldo', true)}
                {fila('Saldo según el sistema', t.saldoSistema, null, true)}
                {fila('Diferencia', t.diferencia, null, true)}
                {fila('Diferencia de apertura', t.diferenciaApertura, `antes del ${fechaCorta(t.desde)}, primer día con extracto`)}
                {fila('En el sistema y no en el banco', t.soloSistema.valor, `${t.soloSistema.cantidad} documento(s) sin conciliar`)}
                {fila('En el banco y no en el sistema', -t.soloBanco.valor, `${t.soloBanco.cantidad} movimiento(s) sin conciliar`)}
                {fila('Diferencia explicada', t.explicada, null, true)}
                {fila('Sin explicar', t.sinExplicar, null, true)}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-text-muted">{t.cuadra ? 'Conciliado: los dos saldos coinciden y no queda nada pendiente.' : 'El saldo del banco no se calcula: se lee del propio extracto. Cuando no queda nada pendiente de ningún lado y la apertura coincide, la diferencia es cero.'}</p>
        </>
      )}
    </div>
  );
};

// Cuatro por mil, IVA, comisiones y rendimientos: muchos renglones y poca plata. Se imputan por regla.
const Cargos = ({ url, enviar }) => {
  const [datos, setDatos] = useState(null);
  const [reglas, setReglas] = useState({});
  const [todos, setTodos] = useState(false);
  const cargar = useCallback(() => axios.get(`${url}/cargos`, { withCredentials: true }).then((r) => { setDatos(r.data); setReglas(Object.fromEntries(r.data.conceptos.filter((c) => c.sugerida).map((c) => [c.descripcion, c.sugerida]))); }), [url]);
  useEffect(() => { cargar(); }, [cargar]);
  if (!datos) return <p className="ui-table-empty">Agrupando los conceptos del extracto…</p>;
  const visibles = datos.conceptos.filter((c) => todos || c.sugerida);
  const elegidos = datos.conceptos.filter((c) => reglas[c.descripcion]);
  const cantidad = elegidos.reduce((s, c) => s + c.movimientos, 0);
  const imputar = () => enviar(() => axios.post(`${url}/cargos`, { reglas: elegidos.map((c) => ({ descripcion: c.descripcion, cuenta: reglas[c.descripcion] })) }, { withCredentials: true }), (r) => `Se imputaron ${r.movimientos} movimientos en ${r.comprobantes} comprobante(s).`).then(cargar);
  return (
    <div data-testid="conc-cargos">
      <p className="mb-3 text-sm text-text-muted">Cada concepto del extracto va a la cuenta que elijas. Se crea un comprobante por día y queda conciliado de una vez contra sus renglones.</p>
      <div className="ui-table-wrap">
        <table className="ui-table ui-table-dense">
          <thead><tr><th>Concepto en el extracto</th><th className="ui-cell-num">Movimientos</th><th className="ui-cell-num">Total</th><th>Cuenta</th></tr></thead>
          <tbody>
            {visibles.length === 0 && <tr><td colSpan="4" className="ui-table-empty">No hay cargos bancarios pendientes de imputar.</td></tr>}
            {visibles.map((c) => (
              <tr key={c.descripcion}>
                <td>{c.descripcion}</td><td className="ui-cell-num">{c.movimientos}</td><td className={`ui-cell-num ${c.total < 0 ? 'text-brand-alert' : ''}`}>{firmado(c.total)}</td>
                <td><select className="ui-input" style={{ height: 34 }} value={reglas[c.descripcion] || ''} onChange={(e) => setReglas({ ...reglas, [c.descripcion]: e.target.value })}>
                  <option value="">No imputar</option>
                  {datos.cuentas.map((cta) => <option key={cta.codigo} value={cta.codigo}>{cta.codigo} · {cta.nombre}</option>)}
                </select></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-text-muted"><input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} />Mostrar también los conceptos que no son cargos del banco</label>
        <button type="button" className="ui-btn ui-btn-primary ml-auto" disabled={!cantidad} onClick={imputar} data-testid="conc-imputar">Imputar {cantidad || ''} movimientos</button>
      </div>
    </div>
  );
};

const Conciliacion = ({ cuenta, onClose, onChanged, vistaInicial = 'conciliar' }) => {
  const [datos, setDatos] = useState(null);
  const [vista, setVista] = useState(vistaInicial);
  const [movs, setMovs] = useState(new Set());
  const [docs, setDocs] = useState(new Set());
  const [lectura, setLectura] = useState(null);
  const [aviso, setAviso] = useState('');
  const [error, setError] = useState('');
  const archivo = useRef(null);
  const url = `/api/tesoreria/conciliacion/${cuenta.codigo}`;
  const cargar = useCallback(() => axios.get(url, { withCredentials: true }).then((r) => setDatos(r.data)), [url]);
  useEffect(() => { cargar(); }, [cargar]);

  const alternar = (conjunto, setConjunto) => (id) => { const nuevo = new Set(conjunto); if (nuevo.has(id)) nuevo.delete(id); else nuevo.add(id); setConjunto(nuevo); };
  const totalMovs = datos ? datos.movimientos.filter((m) => movs.has(m.id)).reduce((s, m) => s + m.valor, 0) : 0;
  const totalDocs = datos ? datos.documentos.filter((d) => docs.has(d.id)).reduce((s, d) => s + d.valor, 0) : 0;
  const coincide = movs.size > 0 && docs.size > 0 && Math.abs(totalMovs - totalDocs) < 0.01;
  const enviar = async (fn, mensaje) => {
    setError(''); setAviso('');
    try { const r = await fn(); setAviso(typeof mensaje === 'function' ? mensaje(r.data) : mensaje); await cargar(); onChanged?.(); return true; } catch (fallo) { setError(fallo.response?.data?.error || 'No se pudo completar.'); return false; }
  };
  const elegirArchivo = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) setLectura({ nombre: file.name, ...(await leerArchivoExtracto(file)) });
  };
  const subir = () => enviar(() => axios.post(`${url}/extracto`, { movimientos: lectura.movimientos, cabecera: lectura.cabecera || null }, { withCredentials: true }), (r) => `Se cargaron ${r.nuevos} movimientos nuevos${r.repetidos ? ` y se saltaron ${r.repetidos} repetidos` : ''}.`).then((ok) => { if (ok) setLectura(null); });
  const conciliar = () => enviar(() => axios.post(`${url}/conciliar`, { movimientos: [...movs], documentos: [...docs] }, { withCredentials: true }), 'Conciliado.').then(() => { setMovs(new Set()); setDocs(new Set()); });
  const deshacer = async (id) => {
    if (await confirmDialog({ title: 'Deshacer conciliación', message: 'Los movimientos y los documentos vuelven a quedar pendientes.', confirmLabel: 'Deshacer' })) enviar(() => axios.post(`/api/tesoreria/conciliaciones/${id}/deshacer`, {}, { withCredentials: true }), 'Conciliación deshecha.');
  };
  const eliminarMes = async (mes) => {
    if (await confirmDialog({ title: `Eliminar el cargue de ${mes}`, message: 'Se borran los movimientos del extracto de ese mes para volver a cargarlo. Los documentos no se tocan.', confirmLabel: 'Eliminar mes', danger: true })) enviar(() => axios.post(`${url}/eliminar-mes`, { mes }, { withCredentials: true }), (r) => `Se eliminaron ${r.eliminados} movimientos.`);
  };

  return (
    <Dialog onClose={onClose} title={`Conciliación · ${cuenta.nombre}`} subtitle="El sistema no empareja por ti: tú marcas qué movimiento del banco corresponde a qué documento." icon="compare_arrows" size="xl"
      footer={vista === 'conciliar' && datos && (
        <>
          <p className={`mr-auto text-sm ${error ? 'font-semibold text-brand-alert' : 'text-text-muted'}`} role="status">
            {error || aviso || (movs.size || docs.size ? `Extracto ${firmado(totalMovs)} · documentos ${firmado(totalDocs)}${coincide ? '' : ' · los montos deben coincidir'}` : 'Marca a la izquierda y a la derecha.')}
          </p>
          <button type="button" className="ui-btn ui-btn-primary" disabled={!coincide} onClick={conciliar} data-testid="conc-confirmar">Conciliar</button>
        </>
      )}>
      {!datos && <p className="ui-table-empty">Cargando…</p>}
      {datos && (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {VISTAS.map(([clave, nombre]) => <button key={clave} type="button" className={`ui-btn ${vista === clave ? 'ui-btn-primary' : 'ui-btn-secondary'}`} onClick={() => setVista(clave)}>{nombre}</button>)}
            <input ref={archivo} type="file" accept=".xlsx,.csv,.txt,text/csv" className="hidden" onChange={elegirArchivo} data-testid="conc-archivo" />
            <button type="button" className="ui-btn ui-btn-secondary ml-auto" onClick={() => archivo.current?.click()}><span className="material-symbols-outlined text-[18px]">upload_file</span>Cargar extracto</button>
          </div>
          <div className="mb-4 grid grid-cols-3 gap-3 text-sm">
            <div className="ui-card p-3"><p className="ui-label">Saldo según extracto</p><p className="mt-1 font-semibold tabular-nums">{dinero(datos.saldoExtracto)}</p></div>
            <div className="ui-card p-3"><p className="ui-label">Saldo según el sistema</p><p className="mt-1 font-semibold tabular-nums">{dinero(datos.saldoLibros)}</p></div>
            <div className="ui-card p-3"><p className="ui-label">Diferencia</p><p className={`mt-1 font-semibold tabular-nums ${Math.abs(datos.saldoExtracto - datos.saldoLibros) > 0.5 ? 'text-brand-alert' : ''}`}>{dinero(datos.saldoExtracto - datos.saldoLibros)}</p></div>
          </div>

          {datos.cargosSinImputar > 0 && vista === 'conciliar' && (
            <button type="button" className="ui-card mb-4 flex w-full items-center gap-3 p-3 text-left text-sm" onClick={() => setVista('cargos')}>
              <span className="material-symbols-outlined text-brand-alert">rule</span>
              <span><b>{datos.cargosSinImputar} cargos del banco sin imputar.</b> Impútalos primero por regla y la lista de pendientes queda solo con lo que hay que emparejar a mano.</span>
            </button>
          )}

          {lectura && (
            <div className="ui-card mb-4 p-4">
              <p className="font-semibold text-text-dark">Verificación de {lectura.nombre}</p>
              {lectura.formato && <p className="mt-1 text-sm text-text-muted">Formato reconocido: {lectura.formato}.{lectura.cabecera?.saldoActual !== undefined ? ` Saldo anterior ${dinero(lectura.cabecera.saldoAnterior)}, saldo final ${dinero(lectura.cabecera.saldoActual)}. Al cargar se comprueba contra estas sumas del banco.` : ' Este archivo no trae las sumas del banco, así que no se puede comprobar que esté completo.'}</p>}
              {error && <p className="mt-1 text-sm font-semibold text-brand-alert">{error}</p>}
              <p className="mt-1 text-sm text-text-muted">{lectura.movimientos.length} movimientos leídos · entra {dinero(lectura.movimientos.filter((m) => m.valor > 0).reduce((s, m) => s + m.valor, 0))} · sale {dinero(-lectura.movimientos.filter((m) => m.valor < 0).reduce((s, m) => s + m.valor, 0))}</p>
              {lectura.errores.slice(0, 5).map((e) => <p key={e} className="mt-1 text-sm font-semibold text-brand-alert">{e}</p>)}
              <div className="mt-3 flex gap-2">
                <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setLectura(null)}>Descartar</button>
                <button type="button" className="ui-btn ui-btn-primary" disabled={!lectura.movimientos.length || lectura.errores.length > 0} onClick={subir} data-testid="conc-subir">Cargar {lectura.movimientos.length} movimientos</button>
              </div>
            </div>
          )}

          {vista === 'conciliar' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Columna titulo="Extracto sin conciliar" filas={datos.movimientos} marcados={movs} alternar={alternar(movs, setMovs)} texto={(m) => m.descripcion} vacio={datos.paso === 'cargar' ? 'Carga el extracto del banco para empezar.' : 'No queda nada pendiente del extracto.'} />
              <Columna titulo="Documentos del sistema" filas={datos.documentos} marcados={docs} alternar={alternar(docs, setDocs)} texto={(d) => `${d.documento} · ${(d.tercero || '') || d.detalle || ''}`} vacio="Todos los documentos de esta cuenta están conciliados." />
            </div>
          )}

          {vista === 'cargos' && <><Cargos url={url} enviar={enviar} />{(error || aviso) && <p className={`mt-3 text-sm ${error ? 'font-semibold text-brand-alert' : 'text-text-muted'}`} role="status">{error || aviso}</p>}</>}
          {vista === 'tablero' && <Tablero url={url} />}

          {vista === 'hechas' && (
            <div className="ui-table-wrap">
              <table className="ui-table ui-table-dense">
                <thead><tr><th>Hecha</th><th>Movimientos del extracto</th><th>Documentos</th><th className="ui-cell-num">Valor</th><th></th></tr></thead>
                <tbody>
                  {datos.hechas.length === 0 && <tr><td colSpan="5" className="ui-table-empty">Todavía no hay conciliaciones.</td></tr>}
                  {datos.hechas.map((c) => (
                    <tr key={c.id}>
                      <td className="whitespace-nowrap">{fechaCorta(c.fecha)}</td>
                      <td className="ui-cell-muted">{c.movimientos.map((m) => `${fechaCorta(m.fecha)} ${m.descripcion}`).join(' · ')}</td>
                      <td>{c.documentos.join(', ')}</td>
                      <td className="ui-cell-num ui-cell-strong">{firmado(c.valor)}</td>
                      <td className="ui-cell-num"><button type="button" className="ui-icon-btn" title="Deshacer" onClick={() => deshacer(c.id)}><span className="material-symbols-outlined">undo</span></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {vista === 'cargue' && (
            <div className="ui-table-wrap">
              <table className="ui-table ui-table-dense">
                <thead><tr><th>Mes</th><th className="ui-cell-num">Movimientos</th><th className="ui-cell-num">Conciliados</th><th className="ui-cell-num">Pendientes</th><th></th></tr></thead>
                <tbody>
                  {datos.meses.length === 0 && <tr><td colSpan="5" className="ui-table-empty">No hay extractos cargados para esta cuenta.</td></tr>}
                  {datos.meses.map((m) => (
                    <tr key={m.mes}>
                      <td className="ui-cell-strong">{m.mes}</td><td className="ui-cell-num">{m.movimientos}</td><td className="ui-cell-num">{m.conciliados}</td><td className="ui-cell-num">{m.movimientos - m.conciliados}</td>
                      <td className="ui-cell-num"><button type="button" className="ui-icon-btn ui-danger" title="Eliminar el cargue de este mes" onClick={() => eliminarMes(m.mes)}><span className="material-symbols-outlined">delete</span></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(error || aviso) && <p className={`p-3 text-sm ${error ? 'font-semibold text-brand-alert' : 'text-text-muted'}`}>{error || aviso}</p>}
            </div>
          )}
        </>
      )}
    </Dialog>
  );
};

export default Conciliacion;
