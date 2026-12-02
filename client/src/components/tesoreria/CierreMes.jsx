import { useEffect, useState } from 'react';
import axios from 'axios';
import StatusBadge from '../ui/StatusBadge';
import { dinero, fechaCorta, hoyColombia } from './formato';
import { toTitleCase } from '../../utils/formatters';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const cifra = (valor) => (Math.abs(valor) < 0.5 ? '—' : new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(Math.round(valor)));
const pct = (v) => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')} %`);
// Los meses que se pueden consultar: del anterior al actual hacia atrás, dos años.
const mesesDisponibles = () => {
  const [anio, mes] = hoyColombia().split('-').map(Number);
  return Array.from({ length: 24 }, (_, i) => { const f = new Date(Date.UTC(anio, mes - 2 - i, 1)); return `${f.getUTCFullYear()}-${String(f.getUTCMonth() + 1).padStart(2, '0')}`; });
};
const enMeses = (n) => String(n).replace('.', ',');
const nombreMes = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('es-CO', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const Indicador = ({ titulo, valor, nota, alerta }) => (
  <div className="ui-card p-4">
    <p className="ui-label">{titulo}</p>
    <p className={`mt-2 text-xl font-semibold tabular-nums ${alerta ? 'text-brand-alert' : 'text-text-dark'}`}>{valor}</p>
    {nota && <p className="mt-1 text-xs text-text-muted">{nota}</p>}
  </div>
);
const Aging = ({ titulo, datos }) => (
  <div>
    <h3 className="mb-2 font-semibold text-text-dark">{titulo} <span className="font-normal text-text-muted">· {dinero(datos.total)} · {datos.terceros} tercero(s)</span></h3>
    <div className="ui-table-wrap">
      <table className="ui-table ui-table-dense">
        <thead><tr><th>Tercero</th><th className="ui-cell-num">0 a 30</th><th className="ui-cell-num">31 a 60</th><th className="ui-cell-num">Más de 60</th><th className="ui-cell-num">Total</th></tr></thead>
        <tbody>
          {datos.filas.length === 0 && <tr><td colSpan="5" className="ui-table-empty">Sin saldos al corte.</td></tr>}
          {datos.filas.map((f) => <tr key={f.terceroId}><td>{toTitleCase(f.nombre)}</td><td className="ui-cell-num">{cifra(f.d30)}</td><td className="ui-cell-num">{cifra(f.d60)}</td><td className={`ui-cell-num ${f.mas > 0 ? 'text-brand-alert' : ''}`}>{cifra(f.mas)}</td><td className="ui-cell-num ui-cell-strong">{cifra(f.total)}</td></tr>)}
          {datos.filas.length > 0 && <tr className="bg-background-light"><td className="ui-cell-strong">Total</td><td className="ui-cell-num ui-cell-strong">{cifra(datos.d30)}</td><td className="ui-cell-num ui-cell-strong">{cifra(datos.d60)}</td><td className="ui-cell-num ui-cell-strong">{cifra(datos.mas)}</td><td className="ui-cell-num ui-cell-strong">{cifra(datos.total)}</td></tr>}
        </tbody>
      </table>
    </div>
  </div>
);

const CierreMes = () => {
  const meses = mesesDisponibles();
  const [mes, setMes] = useState(meses[0]);
  const [d, setD] = useState(null);
  useEffect(() => { setD(null); axios.get(`/api/tesoreria/informes/cierre-mes?mes=${mes}`, { withCredentials: true }).then((r) => setD(r.data)); }, [mes]);
  const i = d?.indicadores;
  return (
    <div data-testid="tes-cierre-mes">
      <div className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
        <div><label className="ui-field-label">Mes</label>
          <select className="ui-input" value={mes} onChange={(e) => setMes(e.target.value)}>
            {meses.map((m) => <option key={m} value={m}>{MESES[Number(m.slice(5)) - 1]} {m.slice(0, 4)}</option>)}
          </select></div>
        <button type="button" className="ui-btn ui-btn-secondary ml-auto" onClick={() => window.print()}><span className="material-symbols-outlined text-[18px]">print</span>Imprimir / PDF</button>
      </div>
      {!d && <p className="ui-table-empty">Armando el cierre…</p>}
      {d && (
        <div className="space-y-6">
          <div className={`ui-card flex items-center gap-3 p-4 ${d.listo ? '' : 'border-brand-alert'}`}>
            <span className={`material-symbols-outlined text-3xl ${d.listo ? 'text-text-dark' : 'text-brand-alert'}`}>{d.listo ? 'verified' : 'pending_actions'}</span>
            <div>
              <p className="font-semibold text-text-dark">Cierre de {d.nombre}</p>
              <p className="text-sm text-text-muted">{d.listo ? `Todas las condiciones se cumplen al ${fechaCorta(d.corte)}.` : `Faltan ${d.condiciones.filter((c) => !c.ok).length} condición(es) para dar el mes por cerrado. Las cifras de abajo pueden moverse hasta resolverlas.`}</p>
            </div>
          </div>

          <div className="ui-table-wrap">
            <table className="ui-table ui-table-dense">
              <thead><tr><th>Condición de cierre</th><th>Estado</th><th>Detalle</th></tr></thead>
              <tbody>
                {d.condiciones.map((c) => <tr key={c.clave}><td className="ui-cell-strong">{c.titulo}</td><td><StatusBadge tone={c.ok ? 'ok' : 'bad'}>{c.ok ? 'CUMPLE' : 'FALTA'}</StatusBadge></td><td className="ui-cell-muted">{c.detalle}</td></tr>)}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Indicador titulo="Ventas del mes" valor={dinero(i.ventas)} nota={`Mes anterior ${dinero(i.ventasAnterior)} · año fiscal ${dinero(i.ventasFiscal)}`} />
            <Indicador titulo="Margen bruto" valor={pct(i.margenBruto)} nota={`Utilidad bruta ${dinero(i.utilidadBruta)}`} />
            <Indicador titulo="Resultado del mes" valor={dinero(i.resultado)} alerta={i.resultado < 0} nota={`Año fiscal ${dinero(i.resultadoFiscal)}`} />
            <Indicador
              titulo="Autonomía de caja"
              valor={i.autonomia === null ? '—' : `${enMeses(i.autonomia)} meses`}
              alerta={i.autonomia !== null && (i.autonomia < 0 || (i.autonomiaRequerida !== null && i.autonomia < i.autonomiaRequerida))}
              nota={i.salidaFija === null
                ? `Disponible ${dinero(i.disponible)}. Aún no hay tres meses completos para aprender la salida fija.`
                : `${i.autonomiaRequerida !== null ? `De ${enMeses(i.autonomiaRequerida)} meses requeridos. ` : ''}Disponible ${dinero(i.disponible)} entre una salida fija de ${dinero(i.salidaFija)} al mes`}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 font-semibold text-text-dark">Disponible al corte</h3>
              <div className="ui-table-wrap">
                <table className="ui-table ui-table-dense">
                  <tbody>
                    <tr><td>Caja y bancos del negocio</td><td className="ui-cell-num">{cifra(d.disponible.caja)}</td></tr>
                    <tr><td className="pl-8">(−) Depósitos de terceros en custodia</td><td className="ui-cell-num">{cifra(d.disponible.custodia)}</td></tr>
                    <tr><td className="pl-8">(−) Garantías recibidas</td><td className="ui-cell-num">{cifra(d.disponible.garantias)}</td></tr>
                    <tr><td className="pl-8">(−) Cuentas por pagar</td><td className="ui-cell-num">{cifra(d.disponible.porPagar)}</td></tr>
                    <tr className="bg-background-light"><td className="ui-cell-strong">= Disponible</td><td className={`ui-cell-num ui-cell-strong ${d.disponible.disponible < 0 ? 'text-brand-alert' : ''}`}>{cifra(d.disponible.disponible)}</td></tr>
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-text-muted">
                Dentro del disponible hay impuesto recaudado que no ha salido de estas cuentas: IVA {dinero(d.disponible.impuestos.iva)} y retención {dinero(d.disponible.impuestos.retencion)}.
                {i.autonomiaSiApartaImpuesto !== null && ` Si se aparta, la autonomía queda en ${enMeses(i.autonomiaSiApartaImpuesto)} meses.`} Apartarlo o no es decisión de gerencia.
              </p>
            </div>
            <div>
              <h3 className="mb-2 font-semibold text-text-dark">Conciliación bancaria al corte</h3>
              <div className="ui-table-wrap">
                <table className="ui-table ui-table-dense">
                  <thead><tr><th>Banco</th><th>Extracto hasta</th><th className="ui-cell-num">Sin conciliar</th><th>Estado</th></tr></thead>
                  <tbody>
                    {d.conciliacion.length === 0 && <tr><td colSpan="4" className="ui-table-empty">No hay bancos de la empresa.</td></tr>}
                    {d.conciliacion.map((b) => <tr key={b.codigo}><td className="ui-cell-strong">{b.nombre}</td><td>{b.extractoHasta ? fechaCorta(b.extractoHasta) : 'Sin extracto'}</td><td className="ui-cell-num">{b.movimientosPendientes + b.documentosPendientes}</td><td><StatusBadge tone={b.alDia ? 'ok' : 'warn'}>{b.alDia ? 'AL DÍA' : b.rupturas ? 'EXTRACTO INCOMPLETO' : 'PENDIENTE'}</StatusBadge></td></tr>)}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {d.autonomia && d.autonomia.fijos.length > 0 && (
            <div data-testid="cierre-salida-fija">
              <h3 className="mb-1 font-semibold text-text-dark">Salida fija aprendida</h3>
              <p className="mb-2 text-sm text-text-muted">
                Nadie la digita: sale de los gastos de administración que se repiten casi todos los meses, más lo girado al dueño desde las cuentas del negocio.
                {d.autonomia.salidaFija !== null && ` Promedio de ${d.autonomia.mesesUsados.map(nombreMes).join(', ')}: ${dinero(d.autonomia.salidaFija)} al mes.`}
                {d.autonomia.diasCartera !== null && ` La cartera rota en ${Math.round(d.autonomia.diasCartera)} días.`}
              </p>
              {d.autonomia.mesesIncompletos.length > 0 && (
                <p className="mb-2 text-sm text-brand-alert">
                  No entran al promedio por incompletos: {d.autonomia.mesesIncompletos.map((m) => `${nombreMes(m.mes)} (falta ${m.faltan.map((f) => toTitleCase(f.tercero || 'sin tercero')).join(', ')})`).join(' · ')}.
                </p>
              )}
              <div className="ui-table-wrap">
                <table className="ui-table ui-table-dense">
                  <thead><tr><th>Gasto fijo</th><th>Cuenta</th><th>Desde</th><th>Meses presentes</th><th>Meses sin registrar</th><th className="ui-cell-num">Valor típico al mes</th></tr></thead>
                  <tbody>
                    {d.autonomia.fijos.map((f) => (
                      <tr key={`${f.tercero}-${f.cuenta}`}>
                        <td className="ui-cell-strong">{toTitleCase(f.tercero || 'Sin tercero')}</td><td>{f.cuenta}</td>
                        <td className="whitespace-nowrap">{nombreMes(f.desde)}{f.hasta ? ` a ${nombreMes(f.hasta)} (terminó)` : ''}</td>
                        <td>{f.presentes}</td><td className="ui-cell-muted">{f.faltantes.length ? f.faltantes.map(nombreMes).join(', ') : 'Ninguno'}</td>
                        <td className="ui-cell-num">{dinero(f.tipico)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div>
            <h3 className="mb-2 font-semibold text-text-dark">Estado de resultados</h3>
            <div className="ui-table-wrap">
              <table className="ui-table ui-table-dense">
                <thead><tr><th>Concepto</th>{d.resultados.periodos.map((p) => <th key={p} className="ui-cell-num capitalize">{p}</th>)}</tr></thead>
                <tbody>
                  {d.resultados.filas.map((f) => (
                    <tr key={f.concepto} className={f.tipo === 'total' ? 'bg-background-light' : ''}>
                      <td className={f.tipo === 'total' ? 'ui-cell-strong' : f.tipo === 'porcentaje' ? 'ui-cell-muted italic' : 'pl-8'}>{f.concepto}</td>
                      {f.valores.map((v, n) => <td key={n} className={`ui-cell-num ${f.tipo === 'total' ? 'ui-cell-strong' : ''} ${f.tipo !== 'porcentaje' && v < -0.5 ? 'text-brand-alert' : ''}`}>{f.tipo === 'porcentaje' ? pct(v) : cifra(v)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Aging titulo="Por cobrar al corte" datos={d.cobrar} />
            <Aging titulo="Por pagar al corte" datos={d.pagar} />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[2fr_1fr]">
            <div>
              <h3 className="mb-2 font-semibold text-text-dark">Eventos del mes <span className="font-normal text-text-muted">· {d.eventos.length}</span></h3>
              <div className="ui-table-wrap">
                <table className="ui-table ui-table-dense">
                  <thead><tr><th>Evento</th><th>Cliente</th><th className="ui-cell-num">Ingreso</th><th className="ui-cell-num">Costo</th><th className="ui-cell-num">Margen</th></tr></thead>
                  <tbody>
                    {d.eventos.length === 0 && <tr><td colSpan="5" className="ui-table-empty">Ningún evento con movimientos este mes.</td></tr>}
                    {d.eventos.map((e) => <tr key={e.id}><td><span className="ui-cell-strong">{e.consecutivo}</span> {toTitleCase(e.evento)}{!e.cerrado && <span className="ml-2 text-xs text-brand-alert">sin cerrar</span>}</td><td className="ui-cell-muted">{toTitleCase(e.cliente)}</td><td className="ui-cell-num">{cifra(e.ingreso)}</td><td className="ui-cell-num">{cifra(e.costo)}</td><td className={`ui-cell-num ${e.margen !== null && e.margen < 0 ? 'text-brand-alert' : ''}`}>{pct(e.margen)}</td></tr>)}
                  </tbody>
                </table>
              </div>
            </div>
            <div>
              <h3 className="mb-2 font-semibold text-text-dark">Clientes del mes</h3>
              <div className="ui-table-wrap">
                <table className="ui-table ui-table-dense">
                  <thead><tr><th>Cliente</th><th className="ui-cell-num">Venta</th><th className="ui-cell-num">Parte</th></tr></thead>
                  <tbody>
                    {d.clientes.length === 0 && <tr><td colSpan="3" className="ui-table-empty">Sin ventas.</td></tr>}
                    {d.clientes.map((c) => <tr key={c.cliente}><td>{toTitleCase(c.cliente)}</td><td className="ui-cell-num">{cifra(c.venta)}</td><td className="ui-cell-num">{pct(c.parte)}</td></tr>)}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <p className="text-xs text-text-muted">Se calcula en el momento desde los asientos vigentes. El ingreso y el costo de un evento caen en el mes del evento. La cartera se mide al corte, con los abonos cancelando primero lo más viejo. La salida fija es el promedio de administración, mantenimiento y giros al dueño de los tres meses que terminan en el corte.</p>
        </div>
      )}
    </div>
  );
};

export default CierreMes;
