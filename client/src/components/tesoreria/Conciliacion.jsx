import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import Dialog from '../ui/Dialog';
import { confirmDialog } from '../ui/ConfirmDialog';
import { dinero, fechaCorta } from './formato';
import { leerArchivoExtracto } from './extracto';
import { SiRegistra, SiAnula } from './permisos';

// Las ventanas de conciliación de Qoda, una por tarea: mismos títulos, textos y orden.
const base = '/api/tesoreria';
const pedir = (url) => axios.get(`${base}/${url}`, { withCredentials: true }).then((r) => r.data);
const enviarA = (url, cuerpo) => axios.post(`${base}/${url}`, cuerpo, { withCredentials: true }).then((r) => r.data);
const motivo = (fallo) => fallo.response?.data?.error || 'No se pudo completar.';
const TITULOS = { conciliar: 'Conciliar movimientos', tablero: 'Conciliación bancaria', hechas: 'Conciliaciones hechas', cargue: 'Control de cargue de extractos', cargar: 'Cargar extracto bancario', cargos: 'Imputar cargos bancarios' };
const corto = (texto) => (texto.length > 90 ? `${texto.slice(0, 90)}…` : texto);
const textoDocumento = (d) => `${d.tipo}${d.numero ? ` ${d.numero}` : ''} · ${d.tercero || '—'}${d.detalle ? ` — ${String(d.detalle).replace(/\s*\n\s*/g, ' / ')}` : ''}`;

const SelectorCuenta = ({ titulo = 'Cuenta', cuentas, valor, onChange, conNumero }) => (
  <div className="min-w-0 flex-1"><label className="ui-field-label">{titulo}</label>
    <select className="ui-input" value={valor} onChange={(e) => onChange(e.target.value)} data-testid="conc-cuenta">{cuentas.map((c) => <option key={c.codigo} value={c.codigo}>{c.nombre}{conNumero && c.numero ? ` · ${c.numero}` : ''}</option>)}</select>
  </div>
);
const Renglon = ({ titulo, valor, alerta }) => (
  <p className="flex items-baseline justify-between gap-3 border-b border-border-color py-1.5 text-sm"><span className="ui-label">{titulo}</span><span className={`tabular-nums ${alerta ? 'font-semibold text-brand-alert' : 'text-text-dark'}`}>{valor}</span></p>
);
const Nota = ({ children, alerta }) => <p className={`text-xs ${alerta ? 'font-semibold text-brand-alert' : 'text-text-muted'}`}>{children}</p>;
const Estado = ({ error, aviso }) => <p className={`mr-auto text-sm ${error ? 'font-semibold text-brand-alert' : 'text-text-muted'}`} role="status">{error || aviso}</p>;

const Lista = ({ titulo, marcador, filas, marcados, alternar, texto, buscar, busqueda }) => {
  const [q, setQ] = useState('');
  const visibles = filas.filter((f) => !q.trim() || busqueda(f, q.trim().toLowerCase()));
  return (
    <div className="min-w-0">
      <p className="mb-1 text-sm font-semibold text-text-dark">{titulo}</p>
      <input type="search" className="ui-input mb-2" placeholder={buscar} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="max-h-[42vh] overflow-y-auto rounded-lg border border-border-color" data-testid={marcador}>
        {visibles.map((f) => (
          <label key={f.id} className="flex cursor-pointer items-start gap-2 border-b border-border-color px-2.5 py-1.5 text-xs last:border-b-0">
            <input type="checkbox" className="mt-0.5" checked={marcados.has(f.id)} onChange={() => alternar(f.id)} />
            <span className="min-w-0 flex-1 leading-snug"><span className="block text-text-muted">{fechaCorta(f.fecha)}</span><span className="block">{corto(texto(f))}</span></span>
            <span className={`whitespace-nowrap font-semibold tabular-nums ${f.valor < 0 ? 'text-brand-alert' : ''}`}>{dinero(f.valor)}</span>
          </label>
        ))}
      </div>
    </div>
  );
};

// Marcar de los dos lados lo que corresponde al mismo hecho. Solo deja conciliar si los montos coinciden.
const Conciliar = ({ cuentas, inicial, onClose, onChanged }) => {
  const [codigo, setCodigo] = useState(inicial);
  const [rango, setRango] = useState({ desde: '', hasta: '' });
  const [datos, setDatos] = useState(null);
  const [movs, setMovs] = useState(new Set());
  const [docs, setDocs] = useState(new Set());
  const [estado, setEstado] = useState({});
  const cargar = useCallback(() => pedir(`conciliacion/${codigo}?desde=${rango.desde}&hasta=${rango.hasta}`).then((d) => { setDatos(d); setMovs(new Set()); setDocs(new Set()); }), [codigo, rango]);
  useEffect(() => { cargar(); }, [cargar]);
  const alternar = (conjunto, poner) => (id) => { const nuevo = new Set(conjunto); if (nuevo.has(id)) nuevo.delete(id); else nuevo.add(id); poner(nuevo); };
  const suma = (lista, marcados) => Math.round(lista.filter((x) => marcados.has(x.id)).reduce((s, x) => s + x.valor, 0) * 100) / 100;
  const totalMovs = datos ? suma(datos.movimientos, movs) : 0;
  const totalDocs = datos ? suma(datos.documentos, docs) : 0;
  const diferencia = Math.round((totalDocs - totalMovs) * 100) / 100;
  const listo = movs.size > 0 && docs.size > 0 && Math.abs(diferencia) <= 0.01;
  const conciliar = async () => {
    setEstado({});
    try { await enviarA(`conciliacion/${codigo}/conciliar`, { movimientos: [...movs], documentos: [...docs] }); setEstado({ aviso: `${movs.size} movimiento(s) conciliado(s)` }); await cargar(); onChanged?.(); } catch (fallo) { setEstado({ error: motivo(fallo) }); }
  };
  return (
    <Dialog onClose={onClose} title={TITULOS.conciliar} size="xl" footer={<><Estado {...estado} /><button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cancelar</button><SiRegistra><button type="button" className="ui-btn ui-btn-primary" disabled={!listo} onClick={conciliar} data-testid="conc-confirmar">{listo ? 'Conciliar' : 'Conciliar (los montos deben coincidir)'}</button></SiRegistra></>}>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <SelectorCuenta cuentas={cuentas} valor={codigo} onChange={setCodigo} />
        <div><label className="ui-field-label">Desde</label><input type="date" className="ui-input" value={rango.desde} onChange={(e) => setRango({ ...rango, desde: e.target.value })} /></div>
        <div><label className="ui-field-label">Hasta</label><input type="date" className="ui-input" value={rango.hasta} onChange={(e) => setRango({ ...rango, hasta: e.target.value })} /></div>
      </div>
      <div className="mb-3" data-testid="conc-marcador">
        <Renglon titulo={`Extracto: ${movs.size} movimiento(s)`} valor={dinero(totalMovs)} />
        <Renglon titulo={`Sistema: ${docs.size} documento(s)`} valor={dinero(totalDocs)} />
        <Renglon titulo="Diferencia" valor={dinero(diferencia)} alerta={Math.abs(diferencia) > 0.01} />
      </div>
      {!datos && <p className="ui-table-empty">Cargando…</p>}
      {datos && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <Lista titulo="Extracto del banco — sin conciliar" marcador="conc-extracto" buscar="Buscar en el extracto…" filas={datos.movimientos} marcados={movs} alternar={alternar(movs, setMovs)} texto={(m) => m.descripcion || ''} busqueda={(m, q) => String(m.descripcion || '').toLowerCase().includes(q) || String(m.valor).includes(q)} />
          <Lista titulo="Sistema — documentos sin conciliar" marcador="conc-documentos" buscar="Buscar tercero, detalle o tipo…" filas={datos.documentos} marcados={docs} alternar={alternar(docs, setDocs)} texto={textoDocumento} busqueda={(d, q) => textoDocumento(d).toLowerCase().includes(q)} />
        </div>
      )}
      <div className="mt-2"><Nota>Marca de ambos lados lo que corresponde al mismo hecho. Soporta varios movimientos contra un documento y al revés. Los montos deben coincidir: si no, la conciliación dejaría de cuadrar.</Nota></div>
    </Dialog>
  );
};

// A la fecha de corte: los dos saldos, la diferencia y qué la explica.
const Tablero = ({ cuentas, inicial, onClose }) => {
  const [codigo, setCodigo] = useState(inicial);
  const [hasta, setHasta] = useState('');
  const [t, setT] = useState(null);
  useEffect(() => { let vigente = true; pedir(`conciliacion/${codigo}/tablero?hasta=${hasta}`).then((d) => { if (!vigente) return; setT(d); if (!hasta) setHasta(d.hasta); }); return () => { vigente = false; }; }, [codigo, hasta]);
  const sinExplicar = t && t.diferencia !== null && t.diferencia !== undefined ? Math.round((t.diferencia - t.explicada) * 100) / 100 : 0;
  return (
    <Dialog onClose={onClose} title={TITULOS.tablero} size="lg">
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <SelectorCuenta cuentas={cuentas} valor={codigo} onChange={setCodigo} />
        <div><label className="ui-field-label">Fecha de corte</label><input type="date" className="ui-input" value={hasta} onChange={(e) => setHasta(e.target.value)} data-testid="conc-corte" /></div>
      </div>
      <div data-testid="conc-tablero">
        {!t && <p className="ui-table-empty">Calculando…</p>}
        {t && (t.sinExtracto || t.saldoBanco === null) && <Nota>No hay extracto cargado para esta cuenta hasta esa fecha. Cárgalo primero con &quot;Cargar extracto&quot;.</Nota>}
        {t && !t.sinExtracto && t.saldoBanco !== null && (
          <>
            <Renglon titulo="Saldo según el extracto bancario" valor={dinero(t.saldoBanco)} />
            <Renglon titulo="Saldo según el sistema" valor={dinero(t.saldoSistema)} />
            <Renglon titulo="Diferencia" valor={dinero(t.diferencia)} alerta={Math.abs(t.diferencia) > 0.01} />
            <div className="mb-1 mt-0.5"><Nota>Explicada por las partidas sin conciliar:</Nota></div>
            <Renglon titulo={`(±) Diferencia de apertura al ${fechaCorta(t.desde)} (sistema ${dinero(t.aperturaSistema)} vs banco ${dinero(t.aperturaBanco)})`} valor={dinero(t.diferenciaApertura)} alerta={Math.abs(t.diferenciaApertura) > 0.01} />
            <Renglon titulo={`(+) En el sistema y no en el banco — ${t.soloSistema.cantidad} documento(s)`} valor={dinero(t.soloSistema.valor)} />
            <Renglon titulo={`(−) En el banco y no en el sistema — ${t.soloBanco.cantidad} movimiento(s)`} valor={dinero(t.soloBanco.valor)} />
            <Renglon titulo="= Total explicado" valor={dinero(t.explicada)} />
            <Nota alerta={Math.abs(sinExplicar) > 0.01}>{Math.abs(sinExplicar) <= 0.01 ? '✓ La conciliación cierra: lo explicado iguala la diferencia al peso.' : `✕ Quedan ${dinero(sinExplicar)} sin explicar. Revisa si algún enlace tiene montos distintos entre el documento y el movimiento, o si la apertura no coincide.`}</Nota>
          </>
        )}
      </div>
    </Dialog>
  );
};

const Hechas = ({ onClose, onChanged }) => {
  const [lista, setLista] = useState(null);
  const [estado, setEstado] = useState({});
  const cargar = useCallback(() => pedir('conciliaciones').then(setLista), []);
  useEffect(() => { cargar(); }, [cargar]);
  const deshacer = async (g) => {
    if (!(await confirmDialog({ title: 'Deshacer conciliación', message: `¿Deshacer esta conciliación? Los ${g.movimientos} movimiento(s) vuelven a quedar pendientes.`, confirmLabel: 'Deshacer' }))) return;
    try { await enviarA(`conciliaciones/${g.id}/deshacer`, {}); setEstado({ aviso: 'Conciliación deshecha' }); await cargar(); onChanged?.(); } catch (fallo) { setEstado({ error: motivo(fallo) }); }
  };
  return (
    <Dialog onClose={onClose} title={TITULOS.hechas} size="lg" footer={(estado.error || estado.aviso) && <Estado {...estado} />}>
      {!lista && <p className="ui-table-empty">Cargando…</p>}
      {lista && <div className="mb-3"><Nota>{lista.length ? 'Cada grupo es una conciliación hecha en un mismo acto. Deshacerla borra sus enlaces y devuelve los movimientos a pendiente; los documentos no se tocan.' : 'Todavía no hay conciliaciones manuales registradas. Los cargos bancarios imputados por regla no aparecen aquí: se revierten anulando su comprobante CG.'}</Nota></div>}
      {lista?.length > 0 && (
        <div className="max-h-[50vh] overflow-y-auto rounded-lg border border-border-color" data-testid="conc-hechas">
          {lista.map((g) => (
            <div key={g.id} className="flex items-center gap-3 border-b border-border-color px-3 py-2 text-sm last:border-b-0">
              <span className="flex-1">{fechaCorta(g.fecha)} · {g.movimientos} movimiento(s) ↔ {g.documentos} documento(s)</span>
              <span className="font-semibold tabular-nums">{dinero(g.valor)}</span>
              <SiAnula><button type="button" className="ui-btn ui-btn-secondary" onClick={() => deshacer(g)}>Deshacer</button></SiAnula>
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
};

const ControlCargue = ({ onClose, onChanged }) => {
  const [filas, setFilas] = useState(null);
  const [estado, setEstado] = useState({});
  const cargar = useCallback(() => pedir('conciliaciones/cargue').then(setFilas), []);
  useEffect(() => { cargar(); }, [cargar]);
  const eliminar = async (f) => {
    setEstado({});
    if (f.conciliados) { setEstado({ error: `Este mes tiene ${f.conciliados} movimiento(s) conciliado(s). Deshacé la conciliación antes de eliminarlo.` }); return; }
    if (!(await confirmDialog({ title: 'Eliminar mes', message: `¿Eliminar los ${f.movimientos} movimientos de ${f.nombre} en ${f.mes}? Después podés volver a cargar el archivo.`, confirmLabel: 'Eliminar mes', danger: true }))) return;
    try { const r = await enviarA(`conciliacion/${f.cuenta}/eliminar-mes`, { mes: f.mes }); setEstado({ aviso: `${r.eliminados} movimientos eliminados` }); await cargar(); onChanged?.(); } catch (fallo) { setEstado({ error: motivo(fallo) }); }
  };
  return (
    <Dialog onClose={onClose} title={TITULOS.cargue} size="xl" footer={(estado.error || estado.aviso) && <Estado {...estado} />}>
      <div className="mb-3"><Nota>Qué hay cargado por cuenta y mes. Si un mes entró dos veces, eliminá el mes completo y volvé a cargarlo: el cargue verifica el archivo antes de escribir.</Nota></div>
      {!filas && <p className="ui-table-empty">Cargando…</p>}
      {filas?.length === 0 && <Nota>No hay extractos cargados.</Nota>}
      {filas?.length > 0 && (
        <div className="ui-table-wrap" data-testid="conc-cargue">
          <table className="ui-table ui-table-dense">
            <thead><tr><th>Cuenta</th><th>Mes</th><th className="ui-cell-num">Movs</th><th className="ui-cell-num">Conciliados</th><th className="ui-cell-num">Neto</th><th>Archivo</th><th></th></tr></thead>
            <tbody>{filas.map((f) => (
              <tr key={`${f.cuenta}|${f.mes}`}>
                <td>{f.nombre}</td><td>{f.mes}</td><td className="ui-cell-num">{f.movimientos}</td><td className="ui-cell-num">{f.conciliados}</td><td className="ui-cell-num">{dinero(f.neto)}</td>
                <td className="text-right text-xs">{f.archivos.join(', ')}{f.veces >= 2 && <span className="block font-semibold text-brand-alert">parece cargado {f.veces} veces</span>}</td>
                <td className="ui-cell-num"><SiAnula><button type="button" className="ui-btn ui-btn-secondary" title={`Borra los ${f.movimientos} movimientos de este mes para volver a cargarlo`} onClick={() => eliminar(f)}>Eliminar mes</button></SiAnula></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Dialog>
  );
};

// El archivo se lee sin alterarlo y se comprueba contra las sumas del propio banco antes de escribir.
const CargarExtracto = ({ cuentas, inicial, onClose, onChanged }) => {
  const [codigo, setCodigo] = useState(inicial);
  const [lectura, setLectura] = useState(null);
  const [estado, setEstado] = useState({});
  const elegir = async (event) => {
    const file = event.target.files?.[0];
    setEstado({}); setLectura(null);
    if (!file) return;
    try { setLectura({ nombre: file.name, ...(await leerArchivoExtracto(file)) }); } catch (fallo) { setEstado({ error: `No se pudo leer el archivo: ${fallo.message}` }); }
  };
  const valido = lectura && lectura.movimientos.length > 0 && lectura.errores.length === 0;
  const cargar = async () => {
    setEstado({});
    try {
      const r = await enviarA(`conciliacion/${codigo}/extracto`, { movimientos: lectura.movimientos, cabecera: lectura.cabecera || null, archivo: lectura.nombre });
      setEstado({ aviso: r.nuevos ? `${r.nuevos} movimientos cargados${r.repetidos ? ` · ${r.repetidos} ya estaban cargados y se omiten` : ''}` : 'Los movimientos de este archivo ya están cargados: no hay nada nuevo que hacer.' });
      setLectura(null); onChanged?.();
    } catch (fallo) { setEstado({ error: motivo(fallo) }); }
  };
  return (
    <Dialog onClose={onClose} title={TITULOS.cargar} size="lg" footer={<><Estado {...estado} /><button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cancelar</button><SiRegistra><button type="button" className="ui-btn ui-btn-primary" disabled={!valido} onClick={cargar} data-testid="conc-subir">Cargar</button></SiRegistra></>}>
      <div className="mb-3"><Nota>El archivo se copia literal: no se clasifica ni se empareja con documentos. Antes de escribir nada se comprueban las sumas de control del propio extracto; si alguna falla, el archivo se rechaza completo.</Nota></div>
      <div className="space-y-3">
        <SelectorCuenta titulo="Cuenta bancaria *" cuentas={cuentas} valor={codigo} onChange={setCodigo} conNumero />
        <div><label className="ui-field-label">Archivo del banco (.xlsx o .csv) *</label><input type="file" accept=".xlsx,.csv,.txt" className="ui-input" onChange={elegir} data-testid="conc-archivo" /></div>
      </div>
      {lectura && (
        <div className="mt-3" data-testid="conc-verificacion">
          <Renglon titulo="Formato detectado:" valor={lectura.formato || '—'} />
          <Renglon titulo="Cuenta del archivo:" valor={lectura.cabecera?.cuenta || '—'} />
          <Renglon titulo="Movimientos leídos:" valor={String(lectura.movimientos.length)} />
          {lectura.cabecera?.saldoActual !== undefined && <Renglon titulo="Saldo final del extracto:" valor={dinero(lectura.cabecera.saldoActual)} />}
          {lectura.errores.slice(0, 5).map((e) => <Nota key={e} alerta>✕ {e}</Nota>)}
          <div className="mt-2"><Nota alerta={!valido}>{valido ? `Listo para cargar ${lectura.movimientos.length} movimiento(s). Los que ya estén cargados se omiten.` : 'El archivo NO pasa las verificaciones y no se puede cargar. Una suma que no cuadra significa que se están perdiendo movimientos en la lectura.'}</Nota></div>
        </div>
      )}
    </Dialog>
  );
};

// Cuatro por mil, IVA, comisiones y rendimientos: cada concepto va a la cuenta que la persona elija.
const ImputarCargos = ({ cuentas, inicial, onClose, onChanged }) => {
  const [codigo, setCodigo] = useState(inicial);
  const [datos, setDatos] = useState(null);
  const [reglas, setReglas] = useState({});
  const [todos, setTodos] = useState(false);
  const [estado, setEstado] = useState({});
  const cargar = useCallback(() => pedir(`conciliacion/${codigo}/cargos`).then((d) => { setDatos(d); setReglas(Object.fromEntries(d.conceptos.filter((c) => c.sugerida).map((c) => [c.descripcion, c.sugerida]))); }), [codigo]);
  useEffect(() => { setDatos(null); cargar(); }, [cargar]);
  const visibles = datos ? datos.conceptos.filter((c) => todos || c.sugerida) : [];
  const elegidos = datos ? datos.conceptos.filter((c) => reglas[c.descripcion]) : [];
  const cantidad = elegidos.reduce((s, c) => s + c.movimientos, 0);
  const dias = new Set(elegidos.flatMap((c) => c.dias || [])).size;
  const imputar = async () => {
    setEstado({});
    if (!cantidad) { setEstado({ error: 'No asignaste ningún concepto' }); return; }
    try { const r = await enviarA(`conciliacion/${codigo}/cargos`, { reglas: elegidos.map((c) => ({ descripcion: c.descripcion, cuenta: reglas[c.descripcion] })) }); setEstado({ aviso: `${r.movimientos} movimiento(s) imputados en ${r.comprobantes} comprobante(s) CG` }); await cargar(); onChanged?.(); } catch (fallo) { setEstado({ error: motivo(fallo) }); }
  };
  return (
    <Dialog onClose={onClose} title={TITULOS.cargos} size="lg" footer={<><Estado {...estado} /><button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cancelar</button><SiRegistra><button type="button" className="ui-btn ui-btn-primary" onClick={imputar} data-testid="conc-imputar">Imputar</button></SiRegistra></>}>
      <SelectorCuenta titulo="Cuenta bancaria" cuentas={cuentas} valor={codigo} onChange={setCodigo} />
      <div className="my-3"><Nota>Cada concepto se imputa a la cuenta que elijas. No hay inferencia: es un mapeo literal, y el signo del movimiento decide si va al débito o al crédito. Deja la cuenta en blanco para no tocar ese concepto.</Nota></div>
      {!datos && <p className="ui-table-empty">Agrupando los conceptos del extracto…</p>}
      {datos && (
        <div className="max-h-[42vh] overflow-y-auto rounded-lg border border-border-color" data-testid="conc-cargos">
          {visibles.map((c) => (
            <div key={c.descripcion} className="flex items-center gap-3 border-b border-border-color px-3 py-1.5 text-xs last:border-b-0">
              <span className="min-w-0 flex-1 truncate">{c.descripcion}</span><span className="whitespace-nowrap text-text-muted">{c.movimientos} mov</span><span className="w-28 text-right font-semibold tabular-nums">{dinero(c.total)}</span>
              <select className="ui-input max-w-56" style={{ height: 32 }} value={reglas[c.descripcion] || ''} onChange={(e) => { const nuevas = { ...reglas }; if (e.target.value) nuevas[c.descripcion] = e.target.value; else delete nuevas[c.descripcion]; setReglas(nuevas); }}>
                <option value="">— no imputar —</option>
                {datos.cuentas.map((cta) => <option key={cta.codigo} value={cta.codigo}>{cta.codigo} {cta.nombre}</option>)}
              </select>
            </div>
          ))}
        </div>
      )}
      <label className="mt-3 flex items-center gap-2 text-xs text-text-muted"><input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} />Mostrar también los conceptos que no son cargos bancarios</label>
      <div className="mt-2"><Nota>{cantidad ? `${cantidad} movimiento(s) se imputarán en ${dias} comprobante(s) CG, uno por día` : 'Ningún concepto asignado.'}</Nota></div>
    </Dialog>
  );
};

const VENTANAS = { conciliar: Conciliar, tablero: Tablero, hechas: Hechas, cargue: ControlCargue, cargar: CargarExtracto, cargos: ImputarCargos };

const Conciliacion = ({ cuenta, cuentas, vistaInicial = 'conciliar', onClose, onChanged }) => {
  const Ventana = VENTANAS[vistaInicial] || Conciliar;
  const lista = cuentas?.length ? cuentas : [cuenta];
  return <Ventana cuentas={lista} inicial={lista.some((c) => c.codigo === cuenta.codigo) ? cuenta.codigo : lista[0].codigo} onClose={onClose} onChanged={onChanged} />;
};

export default Conciliacion;
