import { useEffect, useState } from 'react';
import axios from 'axios';
import Dialog from '../ui/Dialog';
import { Switch } from '../ui/switch';

// Las cuatro cajas de arriba de Qoda. Cada una abre su tabla de análisis.
const centavos = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plata = (valor) => `$ ${centavos.format(Number(valor) || 0)}`;

const Tabla = ({ filas }) => {
  const conPorcentaje = filas.some((f) => typeof f.p === 'number');
  return (
    <div className="ui-table-wrap">
      <table className="ui-table">
        <thead><tr><th>Concepto</th><th className="ui-cell-num">Valor</th>{conPorcentaje && <th className="ui-cell-num">%</th>}</tr></thead>
        <tbody>
          {filas.map((f) => (f.head
            ? <tr key={f.c}><td colSpan={conPorcentaje ? 3 : 2} className="ui-label">{f.c}</td></tr>
            : (
              <tr key={f.c} className={f.off ? 'opacity-40' : ''}>
                <td className={f.total ? 'ui-cell-strong' : ''}>{f.c}</td>
                <td className={`ui-cell-num ${f.total ? 'ui-cell-strong' : ''} ${f.v < 0 ? 'text-brand-alert' : ''}`}>{plata(f.v)}</td>
                {conPorcentaje && <td className="ui-cell-num">{typeof f.p === 'number' ? `${f.p}%` : ''}</td>}
              </tr>
            )))}
        </tbody>
      </table>
    </div>
  );
};

const filasCapital = (capital, incluir) => {
  const p = capital.partes; const c = incluir ? capital.con : capital.sin;
  return [
    { c: 'ACTIVO CORRIENTE', head: true },
    { c: 'Disponible (caja / bancos)', v: p.disponible },
    { c: 'CxC — clientes que deben', v: p.cxc },
    { c: 'Anticipos girados (1330)', v: p.anticipos },
    { c: 'Retenciones a favor (1355)', v: p.retFavor, off: !incluir },
    { c: 'IVA descontable (2410)', v: p.ivaDesc, off: !incluir },
    { c: 'Subtotal activo corriente', v: c.ac, total: true },
    { c: 'PASIVO CORRIENTE', head: true },
    { c: 'CxP — proveedores (2335)', v: p.cxp },
    { c: 'Anticipos de clientes', v: p.anticiposClientes },
    { c: 'Retención en la fuente (2365)', v: p.reteFte, off: !incluir },
    { c: 'IVA generado (2408)', v: p.ivaGen, off: !incluir },
    { c: 'Depósitos recibidos (2430)', v: p.depRec },
    { c: 'Obligaciones laborales (2505)', v: p.oblLab },
    { c: 'Subtotal pasivo corriente', v: c.pc, total: true },
    { c: 'CAPITAL DE TRABAJO NETO', v: c.ktn, total: true }
  ];
};

const ResumenFinanciero = ({ version }) => {
  const [datos, setDatos] = useState(null);
  const [abierta, setAbierta] = useState(null);
  const [incluir, setIncluir] = useState(false);
  useEffect(() => {
    let vigente = true;
    axios.get('/api/tesoreria/resumen-financiero', { withCredentials: true }).then(({ data }) => { if (vigente) setDatos(data); }).catch(() => {});
    return () => { vigente = false; };
  }, [version]);
  if (!datos) return null;
  const tarjetas = [
    { clave: 'flujo', icono: 'payments', nombre: 'Flujo de caja (operativo)', valor: datos.flujo.valor },
    { clave: 'capital', icono: 'autorenew', nombre: 'Capital de trabajo (neto)', valor: (incluir ? datos.capital.con : datos.capital.sin).ktn, pista: `${incluir ? 'Con' : 'Sin'} IVA/ReteFuente · Ver análisis ▸` },
    { clave: 'superavit', icono: 'trending_up', nombre: 'Distribución del superávit', valor: datos.superavit.valor },
    { clave: 'depositos', icono: 'shield', nombre: 'Depósitos (recibidos − girados)', valor: datos.depositos.valor }
  ];
  return (
    <>
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="tes-resumen-financiero">
        {tarjetas.map((t) => (
          <button key={t.clave} type="button" className="ui-card p-4 text-left transition-colors hover:border-primary" onClick={() => setAbierta(t.clave)} data-testid={`tes-fin-${t.clave}`}>
            <span className="material-symbols-outlined text-primary" aria-hidden="true">{t.icono}</span>
            <span className="ui-label mt-1 block">{t.nombre}</span>
            <span className={`mt-2 block text-xl font-semibold tabular-nums ${t.valor < 0 ? 'text-brand-alert' : 'text-text-dark'}`}>{plata(t.valor)}</span>
            <span className="mt-2 block text-xs font-semibold text-primary">{t.pista || 'Ver análisis ▸'}</span>
          </button>
        ))}
      </div>
      {abierta && abierta !== 'capital' && (
        <Dialog onClose={() => setAbierta(null)} title={datos[abierta].titulo} icon="query_stats" size="md">
          <Tabla filas={datos[abierta].filas} />
        </Dialog>
      )}
      {abierta === 'capital' && (
        <Dialog onClose={() => setAbierta(null)} title="Capital de trabajo (neto)" icon="query_stats" size="md">
          <label className="mb-4 flex items-center gap-3 text-sm font-semibold text-text-dark">
            <Switch checked={incluir} onCheckedChange={setIncluir} data-testid="tes-fin-incluir" />
            Incluir IVA y ReteFuente
          </label>
          <Tabla filas={filasCapital(datos.capital, incluir)} />
        </Dialog>
      )}
    </>
  );
};

export default ResumenFinanciero;
