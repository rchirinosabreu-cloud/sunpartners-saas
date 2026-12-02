import { useEffect, useState } from 'react';
import axios from 'axios';
import StatusBadge from '../ui/StatusBadge';
import CierreMes from './CierreMes';
import { informeSemanaCorreo } from './informeCorreo';
import { dinero, fechaCorta, formatoSS, hoyColombia } from './formato';

const api = (url) => axios.get(`/api/tesoreria/${url}`, { withCredentials: true }).then((r) => r.data);
const INFORMES = [['resultados', 'Estado de resultados'], ['salud', 'Salud contable'], ['rentabilidad', 'Rentabilidad por evento'], ['retiros', 'Retiros del dueño'], ['balance', 'Balance de prueba'], ['semana', 'CxP logísticos de la semana'], ['cierre', 'Cierre de mes']];
const cifra = (valor) => (Math.abs(valor) < 0.5 ? '—' : new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(Math.round(valor)));
const GRAVEDAD = { alta: 'bad', media: 'warn', baja: 'off' };

const Resultados = () => {
  const [vista, setVista] = useState('trimestral');
  const [anio, setAnio] = useState(new Date().getFullYear());
  const [datos, setDatos] = useState(null);
  useEffect(() => { api(`informes/resultados?vista=${vista}&anio=${anio}`).then(setDatos); }, [vista, anio]);
  const actual = new Date().getFullYear();
  const anios = datos?.anios?.length ? datos.anios : [actual];
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
        <div><label className="ui-field-label">Vista</label>
          <select className="ui-input" value={vista} onChange={(e) => setVista(e.target.value)}>
            <option value="mensual">Mensual</option><option value="trimestral">Trimestral</option><option value="fiscal">Q fiscal</option><option value="anual">Anual</option>
          </select></div>
        <div><label className="ui-field-label">Año</label>
          <select className="ui-input" value={anio} onChange={(e) => setAnio(Number(e.target.value))}>
            {(anios.includes(anio) ? anios : [anio, ...anios]).map((a) => <option key={a}>{a}</option>)}
          </select></div>
        <button type="button" className="ui-btn ui-btn-secondary ml-auto" onClick={() => window.print()}><span className="material-symbols-outlined text-[18px]">print</span>Imprimir / PDF</button>
      </div>
      <div className="ui-table-wrap">
        <table className="ui-table ui-table-dense">
          <thead><tr><th>Concepto</th>{datos?.periodos.map((p) => <th key={p} className="ui-cell-num">{p}</th>)}</tr></thead>
          <tbody>
            {!datos && <tr><td className="ui-table-empty">Calculando…</td></tr>}
            {datos?.filas.map((f) => (
              <tr key={f.concepto} className={f.tipo === 'total' ? 'bg-background-light' : ''}>
                <td className={f.tipo === 'total' ? 'ui-cell-strong' : f.tipo === 'porcentaje' ? 'ui-cell-muted italic' : 'pl-8'}>{f.concepto}</td>
                {f.valores.map((valor, i) => (
                  <td key={i} className={`ui-cell-num ${f.tipo === 'total' ? 'ui-cell-strong' : ''} ${f.tipo !== 'porcentaje' && valor < -0.5 ? 'text-brand-alert' : ''}`}>
                    {f.tipo === 'porcentaje' ? (valor === null ? '—' : `${String(valor).replace('.', ',')} %`) : cifra(valor)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-text-muted">Cifras en pesos (COP), sin símbolo. Ingresos (4135) netos de notas crédito, discriminados por TipoCobro de la SS (F = Factura con IVA, R = Remisión sin IVA). Saldos por fecha de asiento. Los Q fiscales inician el 1 de noviembre. Excluye documentos anulados.<br />
        <b>Retiros y dividendos anticipados (1345):</b> no son gasto y por eso no afectan el resultado del ejercicio — son distribución de utilidad al dueño y viven en el balance. Se muestran debajo, a título informativo, para comparar lo retirado contra lo generado en el periodo.</p>
    </>
  );
};

const LUZ = { rojo: 'bg-brand-alert', ambar: 'bg-accent/50', verde: 'bg-primary' };

// Salud contable como la de Qoda: semáforo, acciones urgentes y los casos de cada control.
const Salud = ({ onDocumento, onBancos }) => {
  const [datos, setDatos] = useState(null);
  const [control, setControl] = useState('');
  useEffect(() => { api('informes/salud').then(setDatos); }, []);
  if (!datos) return <p className="ui-table-empty">Revisando los asientos…</p>;
  const controles = datos.controles || [];
  const rojos = controles.filter((c) => c.color === 'rojo');
  const ambar = controles.filter((c) => c.color === 'ambar');
  const global = rojos.length ? 'rojo' : ambar.length ? 'ambar' : 'verde';
  const titulo = rojos.length ? `Hay ${rojos.length}${rojos.length === 1 ? ' control en rojo' : ' controles en rojo'}: alguna cifra que ves en pantalla puede estar mal.`
    : ambar.length ? `Las cifras son confiables, pero hay ${ambar.length}${ambar.length === 1 ? ' control en ámbar' : ' controles en ámbar'} que ensucian la base o anuncian un error.`
      : 'Todos los controles están en verde: la contabilidad está limpia.';
  const elegido = controles.find((c) => c.id === control);
  const casos = datos.hallazgos.filter((h) => !control || h.control === control);
  const verCasos = (id) => { setControl(id); document.getElementById('sc-tabla')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  return (
    <>
      <div className="mb-4 flex print:hidden"><button type="button" className="ui-btn ui-btn-secondary ml-auto" onClick={() => window.print()}>Imprimir / PDF</button></div>
      <div className={`ui-card mb-4 flex items-center gap-3 p-4 ${rojos.length ? 'border-brand-alert' : ''}`}>
        <span className={`h-3.5 w-3.5 flex-none rounded-full ${LUZ[global]}`} />
        <div>
          <p className="font-semibold text-text-dark">{titulo}</p>
          <p className="text-sm text-text-muted">{controles.length} controles sobre los asientos vigentes, calculados al abrir el informe. Revísalo a diario: un error de hoy se corrige fácil; uno de hace tres meses, no.</p>
        </div>
      </div>
      <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4" data-testid="tes-salud-controles">
        {controles.map((c) => (
          <button key={c.id} type="button" title={c.motivo} onClick={() => setControl(control === c.id ? '' : c.id)}
            className={`ui-card flex items-start gap-2.5 p-3 text-left ${control === c.id ? 'border-primary' : ''} ${c.color === 'verde' ? 'opacity-75' : ''}`}>
            <span className={`mt-1 h-3.5 w-3.5 flex-none rounded-full ${LUZ[c.color]}`} />
            <span>
              <span className="block text-sm font-semibold text-text-dark">{c.nombre}</span>
              <span className="block text-xs text-text-muted">{c.casos ? `${c.casos}${c.casos === 1 ? ' caso' : ' casos'} · gravedad ${c.gravedad}` : 'Sin casos'}</span>
            </span>
          </button>
        ))}
      </div>
      {[...rojos, ...ambar].length > 0 && (
        <section className="ui-card mb-4 p-4">
          <h3 className="mb-2 font-semibold text-text-dark">Acciones urgentes</h3>
          {[...rojos, ...ambar].map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border-color py-2 text-sm first:border-t-0">
              <p className="min-w-0 flex-1">{c.texto} <b className="block text-text-dark">{c.instruccion}</b></p>
              {c.ir === 'bancos' ? <button type="button" className="ui-btn ui-btn-primary" onClick={onBancos}>Ir a Bancos</button>
                : <button type="button" className="ui-btn ui-btn-primary" onClick={() => verCasos(c.id)}>Ver {c.casos === 1 ? 'el caso' : `los ${c.casos}`}</button>}
            </div>
          ))}
        </section>
      )}
      <div id="sc-tabla">
        <h3 className="mb-1.5 mt-4 font-semibold text-text-dark">{elegido ? <>{elegido.nombre} <button type="button" className="ml-2 text-xs font-semibold text-primary underline" onClick={() => setControl('')}>Ver todos los controles</button></> : 'Casos encontrados'}</h3>
        {elegido && <p className="mb-2 text-sm text-text-muted"><b>Por qué importa.</b> {elegido.motivo}</p>}
        {casos.length === 0 ? <p className="ui-table-empty">{elegido ? 'Este control no tiene casos.' : 'Sin casos. La integridad de los asientos está limpia.'}</p> : (
          <>
            <div className="ui-table-wrap">
              <table className="ui-table ui-table-dense">
                <thead><tr><th>Gravedad</th><th>Control</th><th>SS</th><th>Fecha</th><th>Detalle</th><th></th></tr></thead>
                <tbody>
                  {casos.slice(0, 200).map((h, i) => (
                    <tr key={i}>
                      <td><StatusBadge tone={GRAVEDAD[h.gravedad]}>{h.gravedad.toUpperCase()}</StatusBadge></td>
                      <td className="ui-cell-strong">{h.nombre}</td><td className="ui-cell-strong">{h.ss ? formatoSS(h.ss) : '—'}</td><td className="whitespace-nowrap">{h.fecha ? fechaCorta(h.fecha) : '—'}</td><td>{h.detalle}</td>
                      <td className="whitespace-nowrap">{h.documentoId && <button type="button" className="font-semibold text-primary" onClick={() => onDocumento({ id: h.documentoId })}>Ver asientos ›</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-text-muted">{casos.length}{casos.length === 1 ? ' caso' : ' casos'}{casos.length > 200 ? ' (se muestran los primeros 200)' : ''}.</p>
          </>
        )}
      </div>
    </>
  );
};

const pct = (n) => (n === null || n === undefined ? '—' : `${(Math.round(n * 10) / 10).toLocaleString('es-CO')} %`);
const Imprimir = () => <button type="button" className="ui-btn ui-btn-secondary ml-auto" onClick={() => window.print()}>Imprimir / PDF</button>;
const Filtro = ({ titulo, valor, onChange, opciones, todos }) => (
  <div><label className="ui-field-label">{titulo}</label>
    <select className="ui-input" value={valor} onChange={(e) => onChange(e.target.value)}>
      {todos && <option value="">{todos}</option>}
      {opciones.map(([v, etiqueta]) => <option key={v} value={v}>{etiqueta}</option>)}
    </select></div>
);
const useAnios = () => {
  const [anios, setAnios] = useState([]);
  useEffect(() => { api('informes/anios').then(setAnios).catch(() => setAnios([])); }, []);
  return anios.map((a) => [String(a), String(a)]);
};
const ESTADOS_RENT = { CONTRATADO: 'Contratado', 'EN PRODUCCIÓN': 'En producción', CERRADO: 'Cerrado' };
const MESES_RENT = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'].map((m, i) => [String(i + 1).padStart(2, '0'), m]);
const COLS_RENT = [['ss', 'SS'], ['evento', 'Evento'], ['cliente', 'Cliente'], ['estado', 'Estado'], ['ingreso', 'Ingreso'], ['costo', 'Costo'], ['util', 'Utilidad'], ['margen', 'Margen']];
const TEXTO_RENT = ['ss', 'evento', 'cliente', 'estado'];

// Rentabilidad por evento como en Qoda: eventos con venta en el periodo, por la fecha de su primera factura.
const Rentabilidad = ({ eventos }) => {
  const hoy = hoyColombia();
  const [estado, setEstado] = useState('');
  const [anio, setAnio] = useState(hoy.slice(0, 4));
  const [mes, setMes] = useState(hoy.slice(5, 7));
  const [orden, setOrden] = useState({ col: 'util', dir: 'desc' });
  const anios = useAnios();
  const filas = (eventos?.filas || []).filter((f) => !f.anulada).map((f) => {
    // La fecha del evento se guarda con hora: se lee en Colombia (UTC-5).
    const local = (v) => (v ? new Date(new Date(v).getTime() - 5 * 3600000).toISOString().slice(0, 10) : '');
    const fecha = f.primeraFactura ? String(f.primeraFactura).slice(0, 10) : local(f.fechaEvento) || local(f.fechaSolicitud);
    const util = Math.round((f.ingreso - f.costo) * 100) / 100;
    return { ss: formatoSS(f.consecutivo), evento: f.evento || '', cliente: f.cliente || '', estado: ESTADOS_RENT[f.estado] || f.estado || '', fecha, ingreso: f.ingreso, costo: f.costo, util, margen: f.ingreso > 0 ? (util / f.ingreso) * 100 : null, id: f.id };
  }).filter((f) => (!estado || f.estado === estado) && (!anio || f.fecha.slice(0, 4) === anio) && (!mes || f.fecha.slice(5, 7) === mes) && !(Math.abs(f.ingreso) < 0.5 && Math.abs(f.costo) < 0.5));
  const dir = orden.dir === 'asc' ? 1 : -1;
  filas.sort((a, b) => (TEXTO_RENT.includes(orden.col) ? dir * String(a[orden.col]).localeCompare(String(b[orden.col]), 'es') : dir * ((a[orden.col] ?? -Infinity) - (b[orden.col] ?? -Infinity))));
  const ordenar = (col) => setOrden(orden.col === col ? { col, dir: orden.dir === 'asc' ? 'desc' : 'asc' } : { col, dir: TEXTO_RENT.includes(col) ? 'asc' : 'desc' });
  const periodo = `${anio || 'todos los años'}${mes ? `-${mes}` : ''}${estado ? ` · ${estado}` : ''}`;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
        <Filtro titulo="Estado" valor={estado} onChange={setEstado} todos="Todos los estados" opciones={Object.values(ESTADOS_RENT).map((e) => [e, e])} />
        <Filtro titulo="Año" valor={anio} onChange={setAnio} todos="Todos los años" opciones={anios.some(([a]) => a === anio) || !anio ? anios : [[anio, anio], ...anios]} />
        <Filtro titulo="Mes" valor={mes} onChange={setMes} todos="Todos los meses" opciones={MESES_RENT} />
        <Imprimir />
      </div>
      {filas.length === 0 ? <p className="ui-table-empty" data-testid="tes-rent-vacio">Sin eventos con venta en {periodo}.</p> : (
        <>
          <div className="ui-table-wrap">
            <table className="ui-table ui-table-dense">
              <thead><tr>{COLS_RENT.map(([k, et]) => <th key={k} className={TEXTO_RENT.includes(k) ? '' : 'ui-cell-num'}><button type="button" className="uppercase tracking-wider" onClick={() => ordenar(k)}>{et}{orden.col === k ? (orden.dir === 'asc' ? ' ▲' : ' ▼') : ''}</button></th>)}</tr></thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.id}>
                    <td className="ui-cell-strong">{f.ss}</td><td>{f.evento.slice(0, 32)}</td><td>{f.cliente.slice(0, 24)}</td><td>{f.estado}</td>
                    <td className="ui-cell-num">{cifra(f.ingreso)}</td><td className="ui-cell-num">{cifra(f.costo)}</td><td className={`ui-cell-num ${f.util < -0.5 ? 'text-brand-alert' : ''}`}>{cifra(f.util)}</td><td className="ui-cell-num">{pct(f.margen)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-text-muted">Eventos con venta en {periodo} ({filas.length}). Clic en un encabezado para ordenar (AZ / ZA). Costo directo de servicio (6135) por evento.</p>
        </>
      )}
    </>
  );
};

// Retiros del dueño como en Qoda: por tipo, por beneficiario y cada movimiento.
const Retiros = () => {
  const [datos, setDatos] = useState(null);
  const [anio, setAnio] = useState(hoyColombia().slice(0, 4));
  const [cerrados, setCerrados] = useState({});
  const [abiertos, setAbiertos] = useState({});
  useEffect(() => { api('informes/retiros').then(setDatos); }, []);
  if (!datos) return <p className="ui-table-empty">Calculando…</p>;
  const anios = (datos.anios || []).map((a) => [String(a), String(a)]);
  const movs = datos.movimientos.filter((m) => !anio || m.fecha.slice(0, 4) === anio);
  const suma = (lista) => lista.reduce((s, m) => s + m.valor, 0);
  const tipos = [...new Set(movs.map((m) => m.tipo))].sort();
  const revisar = movs.filter((m) => m.revisar);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
        <Filtro titulo="Año" valor={anio} onChange={setAnio} todos="Todos los años" opciones={anios.some(([a]) => a === anio) || !anio ? anios : [[anio, anio], ...anios]} />
        <Imprimir />
      </div>
      {movs.length === 0 ? <p className="ui-table-empty">{datos.movimientos.length === 0 ? 'No hay retiros registrados.' : `No hay retiros en ${anio}.`}</p> : (
        <>
          <div className="ui-table-wrap">
            <table className="ui-table ui-table-dense" data-testid="tes-retiros">
              <thead><tr><th>Concepto</th><th>Fuente</th><th className="ui-cell-num">Mov.</th><th className="ui-cell-num">Valor</th></tr></thead>
              <tbody>
                {tipos.flatMap((tipo) => {
                  const delTipo = movs.filter((m) => m.tipo === tipo);
                  const grupos = [...new Set(delTipo.map((m) => m.beneficiario || m.fuente))].map((g) => ({ g, items: delTipo.filter((m) => (m.beneficiario || m.fuente) === g).sort((a, b) => a.fecha.localeCompare(b.fecha)) })).sort((a, b) => suma(b.items) - suma(a.items));
                  return [
                    <tr key={tipo} className="cursor-pointer bg-background-light" onClick={() => setCerrados({ ...cerrados, [tipo]: !cerrados[tipo] })}>
                      <td className="ui-cell-strong">{cerrados[tipo] ? '▸' : '▾'} {tipo}</td><td></td><td className="ui-cell-num ui-cell-strong">{delTipo.length}</td><td className="ui-cell-num ui-cell-strong">{cifra(suma(delTipo))}</td>
                    </tr>,
                    ...(cerrados[tipo] ? [] : grupos.flatMap(({ g, items }) => {
                      const llave = `${tipo}|${g}`;
                      return [
                        <tr key={llave} className="cursor-pointer" onClick={() => setAbiertos({ ...abiertos, [llave]: !abiertos[llave] })}>
                          <td className="pl-7 font-semibold">{abiertos[llave] ? '▾' : '▸'} {g}</td><td></td><td className="ui-cell-num">{items.length}</td><td className="ui-cell-num">{cifra(suma(items))}</td>
                        </tr>,
                        ...(abiertos[llave] ? items.map((m, i) => (
                          <tr key={`${llave}-${i}`}>
                            <td className="pl-11">{m.fecha}{m.revisar && <span className="ml-1"><StatusBadge tone="bad">REVISAR</StatusBadge></span>}{m.detalle && <span className="block text-xs text-text-muted">{m.detalle}</span>}</td>
                            <td className="ui-cell-muted">{m.fuente}</td><td></td><td className={`ui-cell-num ${m.valor < 0 ? 'text-brand-alert' : ''}`}>{cifra(m.valor)}</td>
                          </tr>
                        )) : [])
                      ];
                    }))
                  ];
                })}
                <tr className="bg-background-light"><td className="ui-cell-strong">TOTAL RETIRADO</td><td></td><td className="ui-cell-num ui-cell-strong">{movs.length}</td><td className="ui-cell-num ui-cell-strong">{cifra(suma(movs))}</td></tr>
              </tbody>
            </table>
          </div>
          {revisar.length > 0 && <p className="mt-3 rounded-lg border border-brand-alert bg-brand-alert/10 p-3 text-sm font-semibold">{revisar.length} movimiento(s) marcados <b>revisar</b>: valor negativo o FC con una imputación distinta de <i>dividendo</i> tocando la cuenta 1345.</p>}
          <p className="mt-3 text-xs text-text-muted">Movimientos netos de la cuenta <b>1345 Dividendos anticipados</b> — los documentos editados se netean, así que un mismo retiro aparece UNA vez por su valor final. Hacé clic en un grupo para ver el detalle.<br />
            <b>Depósito en cuenta personal:</b> un recaudo cayó en una cuenta del dueño y la regla de dividendo lo dispuso automáticamente — no hay beneficiario porque el dinero ya quedó en su bolsillo. <b>Giro a tercero contra dividendo:</b> la empresa pagó una obligación personal del dueño. Los retiros <b>no son gasto</b>: no afectan el resultado del ejercicio.</p>
        </>
      )}
    </>
  );
};

// Balance de prueba a la fecha de corte del año elegido.
const Balance = () => {
  const [anio, setAnio] = useState(hoyColombia().slice(0, 4));
  const [datos, setDatos] = useState(null);
  useEffect(() => { api(`informes/balance?anio=${anio}`).then(setDatos); }, [anio]);
  if (!datos) return <p className="ui-table-empty">Calculando…</p>;
  const cuadra = Math.abs(datos.diferencia) < 0.01;
  const anios = (datos.anios || []).map((a) => [String(a), String(a)]);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
        <Filtro titulo="Año" valor={anio} onChange={setAnio} opciones={anios.some(([a]) => a === anio) ? anios : [[anio, anio], ...anios]} />
        <Imprimir />
      </div>
      <p className={`mb-4 rounded-lg border p-3 text-sm font-semibold ${cuadra ? 'border-primary bg-background-light text-text-dark' : 'border-brand-alert bg-brand-alert/10 text-brand-alert'}`} data-testid="tes-balance-banner">
        {cuadra ? '✓ La contabilidad CUADRA' : `✗ DESCUADRE de ${cifra(datos.diferencia)} — hay al menos un asiento corrupto`}{'  ·  '}Débitos {cifra(datos.debitos)}{'  =  '}Créditos {cifra(datos.creditos)}
      </p>
      <div className="ui-table-wrap">
        <table className="ui-table ui-table-dense">
          <thead><tr><th>Cuenta</th><th className="ui-cell-num">Débitos</th><th className="ui-cell-num">Créditos</th><th className="ui-cell-num">Saldo</th></tr></thead>
          <tbody>
            {datos.filas.map((f) => <tr key={f.codigo}><td>{f.codigo} · {f.nombre}</td><td className="ui-cell-num">{cifra(f.debito)}</td><td className="ui-cell-num">{cifra(f.credito)}</td><td className={`ui-cell-num ${f.saldo < -0.5 ? 'text-brand-alert' : ''}`}>{cifra(f.saldo)}</td></tr>)}
            <tr className="bg-background-light"><td className="ui-cell-strong">Totales</td><td className="ui-cell-num ui-cell-strong">{cifra(datos.debitos)}</td><td className="ui-cell-num ui-cell-strong">{cifra(datos.creditos)}</td><td className="ui-cell-num ui-cell-strong">{cifra(datos.diferencia)}</td></tr>
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-text-muted">Saldos acumulados al {datos.corte}. Excluye documentos anulados.</p>
    </>
  );
};

const sumarDias = (texto, dias) => new Date(new Date(`${texto}T00:00:00Z`).getTime() + dias * 86400000).toISOString().slice(0, 10);

const Semana = () => {
  const [lunes, setLunes] = useState('');
  const [datos, setDatos] = useState(null);
  const [aviso, setAviso] = useState('');
  useEffect(() => { api(`informes/cxp-semana${lunes ? `?lunes=${lunes}` : ''}`).then(setDatos); }, [lunes]);
  if (!datos) return <p className="ui-table-empty">Calculando…</p>;
  const lista = (eventos) => eventos.map((e) => `${e.consecutivo} ${e.evento}`).join(' · ');
  // El informe sale listo para pegar en un correo o adjuntarlo, sin depender de la plataforma.
  const copiar = async () => {
    const { html, texto } = informeSemanaCorreo(datos);
    try {
      if (window.ClipboardItem) await navigator.clipboard.write([new window.ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([texto], { type: 'text/plain' }) })]);
      else await navigator.clipboard.writeText(texto);
      setAviso('Copiado. Pégalo en el correo.');
    } catch {
      setAviso('No se pudo copiar. Usa Descargar.');
    }
    setTimeout(() => setAviso(''), 4000);
  };
  const descargar = () => {
    const { html } = informeSemanaCorreo(datos);
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    enlace.download = `por-pagar-semana-${datos.lunes}.html`;
    enlace.click();
    URL.revokeObjectURL(enlace.href);
  };
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setLunes(sumarDias(datos.lunes, -7))}>Semana anterior</button>
        <p className="text-sm font-semibold text-text-dark">Del {fechaCorta(datos.lunes)} al {fechaCorta(datos.domingo)}</p>
        <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setLunes(sumarDias(datos.lunes, 7))}>Semana siguiente</button>
        {aviso && <span className="ml-auto text-sm text-text-muted" role="status">{aviso}</span>}
        <button type="button" className={`ui-btn ui-btn-secondary ${aviso ? '' : 'ml-auto'}`} onClick={copiar} data-testid="tes-semana-copiar"><span className="material-symbols-outlined text-[18px]">mail</span>Copiar para correo</button>
        <button type="button" className="ui-btn ui-btn-secondary" onClick={descargar} data-testid="tes-semana-descargar"><span className="material-symbols-outlined text-[18px]">download</span>Descargar</button>
        <button type="button" className="ui-btn ui-btn-secondary" onClick={() => window.print()}><span className="material-symbols-outlined text-[18px]">print</span>Imprimir / PDF</button>
      </div>
      {datos.sinCerrar.length > 0 && <div className="ui-card mb-3 p-3 text-sm"><StatusBadge tone="bad">ALTA</StatusBadge> <b className="ml-2">Eventos sin cerrar:</b> <span className="text-text-muted">{lista(datos.sinCerrar)}</span></div>}
      {datos.sinCostos.length > 0 && <div className="ui-card mb-3 p-3 text-sm"><StatusBadge tone="warn">MEDIA</StatusBadge> <b className="ml-2">Eventos sin un solo costo:</b> <span className="text-text-muted">{lista(datos.sinCostos)}</span></div>}
      {datos.bloques.length === 0 && <p className="ui-table-empty">No hay cargos causados en esta semana.</p>}
      {datos.bloques.map((b) => (
        <section key={b.terceroId} className="mb-5">
          <div className="mb-2 flex items-baseline justify-between">
            <h4 className="font-semibold text-text-dark">{b.nombre}{b.arrastre > 0 && <span className="ml-2 text-xs font-normal text-text-muted">Arrastra {dinero(b.arrastre)} de semanas anteriores</span>}</h4>
            <span className="font-semibold tabular-nums">{dinero(b.saldo)}</span>
          </div>
          <div className="ui-table-wrap">
            <table className="ui-table ui-table-dense">
              <thead><tr><th>Evento</th><th>Documento</th><th>Detalle</th><th className="ui-cell-num">Causado</th><th className="ui-cell-num">Pagado</th><th className="ui-cell-num">Saldo</th></tr></thead>
              <tbody>{b.cargos.map((c) => (
                <tr key={c.documentoId}>
                  <td className="ui-cell-strong">{c.ss}</td><td>{c.documento}</td><td className="ui-cell-muted">{c.evento || c.detalle}</td>
                  <td className="ui-cell-num">{dinero(c.causado)}</td><td className="ui-cell-num">{c.pagado ? dinero(c.pagado) : ''}</td>
                  <td className={`ui-cell-num ui-cell-strong ${c.pagado > 0 && c.saldo > 0 ? 'text-brand-alert' : ''}`}>{dinero(c.saldo)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      ))}
      {datos.bloques.length > 0 && <p className="text-right text-base font-semibold">Total por pagar de la semana: {dinero(datos.total)}</p>}
      <p className="mt-3 text-xs text-text-muted">Entra todo costo de un evento de la semana, sin importar cuándo llegó la factura, más el mantenimiento de la semana (GM). Un saldo parcial es un cálculo por antigüedad: verifícalo contra el soporte del pago.</p>
    </>
  );
};

const Informes = ({ eventos, onDocumento, onBancos }) => {
  const [informe, setInforme] = useState('resultados');
  return (
    <>
      <div className="mb-3 print:hidden"><h2 className="text-lg font-semibold text-text-dark">Informes financieros</h2><p className="text-xs text-text-muted">Reportes contables tradicionales, calculados en vivo desde los asientos.</p></div>
      <div className="mb-5 flex flex-wrap gap-2 print:hidden">
        {INFORMES.map(([clave, etiqueta]) => (
          <button key={clave} type="button" onClick={() => setInforme(clave)} data-testid={`tes-inf-${clave}`} className={`ui-btn ${informe === clave ? 'ui-btn-primary' : 'ui-btn-secondary'}`}>{etiqueta}</button>
        ))}
      </div>
      {informe === 'resultados' && <Resultados />}
      {informe === 'salud' && <Salud onDocumento={onDocumento} onBancos={onBancos} />}
      {informe === 'rentabilidad' && <Rentabilidad eventos={eventos} />}
      {informe === 'retiros' && <Retiros />}
      {informe === 'balance' && <Balance />}
      {informe === 'semana' && <Semana />}
      {informe === 'cierre' && <CierreMes />}
    </>
  );
};

export default Informes;
