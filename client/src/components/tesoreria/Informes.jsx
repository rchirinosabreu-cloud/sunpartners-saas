import { useEffect, useState } from 'react';
import axios from 'axios';
import StatusBadge from '../ui/StatusBadge';
import CierreMes from './CierreMes';
import { informeSemanaCorreo } from './informeCorreo';
import { dinero, fechaCorta, formatoSS } from './formato';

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

const Th = ({ campo, children, num, orden, setOrden }) => (
  <th className={num ? 'ui-cell-num' : ''}><button type="button" className="uppercase tracking-wider" onClick={() => setOrden({ campo, asc: orden.campo === campo ? !orden.asc : true })}>{children}{orden.campo === campo ? (orden.asc ? ' ↑' : ' ↓') : ''}</button></th>
);

const Rentabilidad = ({ eventos }) => {
  const [orden, setOrden] = useState({ campo: 'margen', asc: true });
  const filas = (eventos?.filas || []).filter((f) => f.ingreso || f.costo)
    .map((f) => ({ ...f, margen: f.ingreso ? Math.round((f.resultado / f.ingreso) * 1000) / 10 : null }))
    .sort((a, b) => ((a[orden.campo] ?? -Infinity) > (b[orden.campo] ?? -Infinity) ? 1 : -1) * (orden.asc ? 1 : -1));
  const th = { orden, setOrden };
  return (
    <>
      <div className="ui-table-wrap">
        <table className="ui-table">
          <thead><tr><Th {...th} campo="consecutivo">N.º</Th><Th {...th} campo="evento">Evento</Th><Th {...th} campo="cliente">Cliente</Th><Th {...th} campo="estado">Estado</Th><Th {...th} campo="ingreso" num>Ingreso</Th><Th {...th} campo="costo" num>Costo</Th><Th {...th} campo="resultado" num>Utilidad</Th><Th {...th} campo="margen" num>Margen</Th></tr></thead>
          <tbody>
            {filas.length === 0 && <tr><td colSpan="8" className="ui-table-empty">Todavía no hay eventos con ingresos o costos registrados.</td></tr>}
            {filas.map((f) => (
              <tr key={f.id}>
                <td className="ui-cell-strong">{formatoSS(f.consecutivo)}</td><td>{f.evento}</td><td>{f.cliente}</td><td className="ui-cell-muted">{f.estado}</td>
                <td className="ui-cell-num">{dinero(f.ingreso)}</td><td className="ui-cell-num">{dinero(f.costo)}</td><td className="ui-cell-num ui-cell-strong">{dinero(f.resultado)}</td>
                <td className={`ui-cell-num ${f.margen === null || f.margen < 0 || f.margen >= 100 ? 'font-semibold text-brand-alert' : ''}`}>{f.margen === null ? 'Sin venta' : `${String(f.margen).replace('.', ',')} %`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-text-muted">El margen es de contribución: ingreso menos costo directo del evento. Un margen del 100 % casi siempre son costos sin registrar; uno negativo, falta facturar o hay costos en el evento equivocado.</p>
    </>
  );
};

const Retiros = () => {
  const [datos, setDatos] = useState(null);
  const [abierto, setAbierto] = useState(null);
  useEffect(() => { api('informes/retiros').then(setDatos); }, []);
  if (!datos) return <p className="ui-table-empty">Calculando…</p>;
  return (
    <div className="ui-table-wrap">
      <table className="ui-table">
        <thead><tr><th>Tipo</th><th>Beneficiario</th><th className="ui-cell-num">Movimientos</th><th className="ui-cell-num">Total</th></tr></thead>
        <tbody>
          {datos.grupos.length === 0 && <tr><td colSpan="4" className="ui-table-empty">No hay retiros registrados.</td></tr>}
          {datos.grupos.flatMap((g) => {
            const llave = `${g.tipo}|${g.beneficiario}`;
            return [
              <tr key={llave} className="cursor-pointer" onClick={() => setAbierto(abierto === llave ? null : llave)}>
                <td className="ui-cell-muted">{g.tipo}</td><td className="ui-cell-strong">{g.beneficiario}</td><td className="ui-cell-num">{g.movimientos.length}</td><td className="ui-cell-num ui-cell-strong">{dinero(g.total)}</td>
              </tr>,
              ...(abierto === llave ? g.movimientos.map((m, i) => (
                <tr key={`${llave}-${i}`} className="bg-background-light">
                  <td className="pl-8">{fechaCorta(m.fecha)}</td>
                  <td>{m.documento.tipo}-{String(m.documento.numero).padStart(4, '0')} <span className="ui-cell-muted">{m.detalle || ''}</span></td>
                  <td className="ui-cell-num">{m.revisar && <StatusBadge tone="warn">REVISAR</StatusBadge>}</td>
                  <td className="ui-cell-num">{dinero(m.valor)}</td>
                </tr>
              )) : [])
            ];
          })}
          {datos.grupos.length > 0 && <tr><td colSpan="3" className="ui-cell-strong">Total retirado</td><td className="ui-cell-num ui-cell-strong">{dinero(datos.total)}</td></tr>}
        </tbody>
      </table>
    </div>
  );
};

const Balance = () => {
  const [datos, setDatos] = useState(null);
  useEffect(() => { api('informes/balance').then(setDatos); }, []);
  if (!datos) return <p className="ui-table-empty">Calculando…</p>;
  const cuadra = Math.abs(datos.diferencia) < 0.01;
  return (
    <>
      <div className={`ui-card mb-4 flex items-center gap-3 p-4 ${cuadra ? '' : 'border-brand-alert'}`}>
        <span className={`material-symbols-outlined ${cuadra ? 'text-primary' : 'text-brand-alert'}`}>{cuadra ? 'verified' : 'error'}</span>
        <p className="font-semibold text-text-dark">Diferencia global: {dinero(datos.diferencia)}{cuadra ? '' : '. Hay un asiento descuadrado: revisa Salud contable.'}</p>
      </div>
      <div className="ui-table-wrap">
        <table className="ui-table ui-table-dense">
          <thead><tr><th>Código</th><th>Cuenta</th><th className="ui-cell-num">Débitos</th><th className="ui-cell-num">Créditos</th><th className="ui-cell-num">Saldo</th></tr></thead>
          <tbody>
            {datos.filas.map((f) => <tr key={f.codigo}><td className="ui-cell-strong">{f.codigo}</td><td>{f.nombre}</td><td className="ui-cell-num">{dinero(f.debito)}</td><td className="ui-cell-num">{dinero(f.credito)}</td><td className="ui-cell-num ui-cell-strong">{dinero(f.saldo)}</td></tr>)}
            <tr><td colSpan="2" className="ui-cell-strong">Sumas</td><td className="ui-cell-num ui-cell-strong">{dinero(datos.debitos)}</td><td className="ui-cell-num ui-cell-strong">{dinero(datos.creditos)}</td><td></td></tr>
          </tbody>
        </table>
      </div>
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
