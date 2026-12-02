import { Fragment, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import Dialog from '../ui/Dialog';
import { dinero, fechaCorta, formatoSS, hoyColombia } from './formato';
import { SiRegistra } from './permisos';

const redondear = (n) => Math.round(n * 100) / 100;
const Dato = ({ etiqueta, valor, tono = '' }) => (
  <div className="flex items-baseline justify-between gap-4 border-b border-border-color py-2">
    <span className="ui-label">{etiqueta}:</span>
    <span className={`text-sm tabular-nums ${tono}`}>{valor}</span>
  </div>
);

// Casilla que puede quedar a medias (algunas facturas de la orden marcadas y otras no).
const Casilla = ({ marcada, parcial = false, ...resto }) => {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = parcial; }, [parcial]);
  return <input ref={ref} type="checkbox" checked={marcada} {...resto} />;
};

// "Pagar N obligaciones": un solo comprobante de egreso para todo lo marcado.
const PagarLote = ({ tercero, items, detalle, cuentas, onClose, onSaved }) => {
  const cajas = cuentas.filter((c) => (c.codigo === '1105' || c.codigo.startsWith('111')) && !c.esPadre && c.activa && !c.personal);
  const total = redondear(items.reduce((s, i) => s + i.monto, 0));
  const [cuenta, setCuenta] = useState(cajas[0]?.codigo || '');
  const [fecha, setFecha] = useState(hoyColombia());
  const [numero, setNumero] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const disponible = cajas.find((c) => c.codigo === cuenta)?.saldo || 0;
  const guardar = async (event) => {
    event?.preventDefault();
    setError('');
    if (!fecha) return setError('La fecha es obligatoria');
    setGuardando(true);
    try {
      await axios.post('/api/tesoreria/cxp/pagar', { terceroId: tercero.id, cuentaCaja: cuenta, fecha, numero, detalle, items }, { withCredentials: true });
      onSaved();
    } catch (fallo) {
      setError(fallo.response?.data?.error || 'Error al guardar el pago');
      setGuardando(false);
    }
  };
  return (
    <Dialog onClose={onClose} title={`Pagar ${items.length} obligaciones — ${tercero.nombre}`} icon="payments" size="md" zIndexClass="z-[115]" footer={(
      <>
        {error && <p className="mr-auto text-sm font-semibold text-brand-alert" role="alert">{error}</p>}
        <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="ui-btn ui-btn-primary" disabled={guardando} onClick={guardar} data-testid="tes-cxp-pagar-lote">Pagar</button>
      </>
    )}>
      <form className="grid gap-4" onSubmit={guardar}>
        <div><label className="ui-field-label">Cuenta de pago *</label>
          <select className="ui-input" value={cuenta} onChange={(e) => setCuenta(e.target.value)}>{cajas.map((c) => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}</select>
          <p className={`mt-1 text-xs ${disponible < total ? 'font-semibold text-brand-alert' : 'text-text-muted'}`}>Disponible: {dinero(disponible)} · A pagar: {dinero(total)}</p></div>
        <div className="grid grid-cols-2 gap-4">
          <div><label className="ui-field-label">Fecha *</label><input type="date" className="ui-input" value={fecha} onChange={(e) => setFecha(e.target.value)} /></div>
          <div><label className="ui-field-label">N° comprobante</label><input className="ui-input" value={numero} onChange={(e) => setNumero(e.target.value)} /></div>
        </div>
        <div className="ui-table-wrap">
          <table className="ui-table ui-table-dense"><tbody>
            {items.map((i) => <tr key={i.clave}><td>{i.etiqueta}</td><td className="ui-cell-num">{dinero(i.monto)}</td></tr>)}
            <tr><td className="ui-cell-strong">Total</td><td className="ui-cell-num ui-cell-strong">{dinero(total)}</td></tr>
          </tbody></table>
        </div>
      </form>
    </Dialog>
  );
};

// "CxP — Proveedor" de Qoda: órdenes con saldo pendiente, sus facturas y el pago de lo que se marque.
const DetalleCxP = ({ terceroId, cuentas, onClose, onChanged, onDocumento }) => {
  const [datos, setDatos] = useState(null);
  const [abiertos, setAbiertos] = useState({});
  const [marcas, setMarcas] = useState({});
  const [lote, setLote] = useState(null);
  useEffect(() => { axios.get(`/api/tesoreria/cxp/${terceroId}`, { withCredentials: true }).then(({ data }) => setDatos(data)).catch(() => setDatos({ tercero: { nombre: 'Tercero' }, grupos: [], total: 0 })); }, [terceroId]);

  // Piezas que se pueden pagar por separado: cada factura con pendiente y, si lo hay, el saldo sin factura.
  const piezasDe = (g) => (g.porPiezas ? [...g.facturas.filter((f) => f.pendiente).map((f) => ({ clave: f.id, facturaId: f.id, monto: f.pendiente, etiqueta: `FC ${f.numero || ''}`.trim(), fc: f })), ...(g.residuo ? [{ clave: 'residuo', facturaId: null, monto: g.residuo, etiqueta: '', fc: null }] : [])] : []);
  const marcado = (g) => {
    const piezas = piezasDe(g);
    const suyas = marcas[g.clave] || {};
    if (!piezas.length) return suyas.todo ? { monto: g.pendiente, piezas: null, completa: true } : null;
    const elegidas = piezas.filter((p) => suyas[p.clave]);
    if (!elegidas.length) return null;
    return { monto: redondear(elegidas.reduce((s, p) => s + p.monto, 0)), piezas: elegidas, completa: elegidas.length === piezas.length };
  };
  const marcarGrupo = (g, valor) => setMarcas((m) => ({ ...m, [g.clave]: valor ? { todo: true, ...Object.fromEntries(piezasDe(g).map((p) => [p.clave, true])) } : {} }));
  const marcarPieza = (g, clave, valor) => setMarcas((m) => ({ ...m, [g.clave]: { ...(m[g.clave] || {}), [clave]: valor } }));
  const grupos = datos?.grupos || [];
  const seleccion = grupos.map((g) => ({ g, m: marcado(g) })).filter((x) => x.m);
  const suma = redondear(seleccion.reduce((s, x) => s + x.m.monto, 0));

  const pagar = () => {
    if (!seleccion.length) return;
    const renglones = seleccion.flatMap(({ g, m }) => (m.completa
      ? g.facturas.map((f) => `${fechaCorta(f.fecha)} | ${g.evento} | ${dinero(f.total)}`)
      : m.piezas.map((p) => `${p.fc ? fechaCorta(p.fc.fecha) : 'Saldo sin factura identificada'} | ${g.evento} | ${dinero(p.monto)}`)));
    const detalle = `Pago de facturas:\n${renglones.join('\n')}`;
    const [una] = seleccion;
    // Una sola orden, completa o una sola factura: se abre el comprobante de egreso ya lleno.
    if (seleccion.length === 1 && !una.g.sinEvento && (una.m.completa || una.m.piezas.length === 1)) {
      const conFactura = (una.m.piezas || []).filter((p) => p.facturaId);
      const unaFactura = una.m.piezas?.length === 1 && conFactura.length === 1;
      const candidatas = una.m.completa
        ? una.g.facturas.filter((f) => f.pendiente).map((f) => ({ facturaId: f.id, pendiente: f.pendiente, linea: `${fechaCorta(f.fecha)} | ${una.g.evento} | ${dinero(f.total)}` }))
        : conFactura.map((p) => ({ facturaId: p.facturaId, pendiente: p.monto, linea: `${fechaCorta(p.fc.fecha)} | ${una.g.evento} | ${dinero(p.monto)}` }));
      return onDocumento({ tipo: 'CE', imputacion: 'proveedor', terceroId, quotationId: una.g.quotationId, total: String(una.m.monto), detalle, vinculo: { terceroId, pagaDocumentoId: unaFactura ? conFactura[0].facturaId : '', candidatas } });
    }
    return setLote({
      detalle,
      items: seleccion.map(({ g, m }) => (g.facturaId
        ? { clave: g.clave, facturaId: g.facturaId, monto: g.pendiente, etiqueta: `FC ${g.facturas[0]?.numero || ''}`.trim() }
        : { clave: g.clave, quotationId: g.quotationId, monto: m.monto, etiqueta: `SS ${formatoSS(g.consecutivo)}`, desglose: (m.piezas || piezasDe(g)).map((p) => ({ facturaId: p.facturaId, monto: p.monto, etiqueta: p.etiqueta })) }))
    });
  };

  const todas = grupos.length > 0 && seleccion.length === grupos.length;
  return (
    <Dialog onClose={onClose} title={`CxP — ${datos?.tercero.nombre || 'Cargando…'}`} icon="request_quote" size="xl"
      footer={datos && grupos.length > 0 && (
        <>
          <span className="mr-auto text-sm font-semibold" data-testid="tes-cxp-seleccionado">Seleccionado: {dinero(suma)}</span>
          <SiRegistra><button type="button" className="ui-btn ui-btn-primary" disabled={!seleccion.length} onClick={pagar} data-testid="tes-cxp-pagar">Pagar seleccionadas</button></SiRegistra>
        </>
      )}>
      {lote && <PagarLote tercero={datos.tercero} items={lote.items} detalle={lote.detalle} cuentas={cuentas} onClose={() => setLote(null)} onSaved={onChanged} />}
      {!datos && <p className="ui-table-empty">Cargando…</p>}
      {datos && (
        <div data-testid="tes-cxp-detalle">
          <div className="mb-4">
            <Dato etiqueta="Proveedor" valor={datos.tercero.nombre} />
            <Dato etiqueta="NIT / CC" valor={datos.tercero.nit || '—'} />
            <Dato etiqueta="Total CxP (neto real)" valor={dinero(datos.total)} tono={datos.total > 0 ? 'font-semibold text-brand-alert' : ''} />
            {datos.abonosSinAsignar > 0.01 && <Dato etiqueta="Abonos a cuenta (pagos sin asignar a factura)" valor={dinero(datos.abonosSinAsignar)} tono="font-semibold text-primary" />}
            {datos.anticipo > 0.01 && <Dato etiqueta="Anticipo girado pendiente de legalizar" valor={dinero(datos.anticipo)} tono="font-semibold text-brand-alert" />}
            {datos.anticipo > 0.01 && <Dato etiqueta="Neto sugerido a pagar (CxP − anticipo)" valor={dinero(datos.netoSugerido)} />}
          </div>
          {grupos.length === 0 && <p className="ui-table-empty">Sin CxP pendiente para este proveedor.</p>}
          {grupos.length > 0 && (
            <>
              <h4 className="ui-label mb-2">Órdenes con saldo pendiente</h4>
              <div className="ui-table-wrap">
                <table className="ui-table ui-table-dense">
                  <thead><tr>
                    <th className="w-8"><Casilla marcada={todas} parcial={seleccion.length > 0 && !todas} title="Seleccionar / deseleccionar todo" aria-label="Seleccionar / deseleccionar todo" onChange={(e) => setMarcas(e.target.checked ? Object.fromEntries(grupos.map((g) => [g.clave, { todo: true, ...Object.fromEntries(piezasDe(g).map((p) => [p.clave, true])) }])) : {})} /></th>
                    <th>SS</th><th>Evento</th><th>Conceptos</th><th className="ui-cell-num">Total FC</th><th className="ui-cell-num">Pendiente</th>
                  </tr></thead>
                  <tbody>
                    {grupos.map((g) => {
                      const m = marcado(g);
                      const piezas = piezasDe(g);
                      const abierto = abiertos[g.clave];
                      const residuo = piezas.find((p) => !p.facturaId);
                      return (
                        <Fragment key={g.clave}>
                          <tr data-testid="tes-cxp-orden">
                            <td><Casilla marcada={Boolean(m?.completa)} parcial={Boolean(m && !m.completa)} aria-label={`Pagar ${g.evento}`} onChange={(e) => marcarGrupo(g, e.target.checked)} /></td>
                            <td>{g.sinEvento ? '—' : formatoSS(g.consecutivo)}</td>
                            <td>{g.evento}</td>
                            <td><button type="button" className="text-sm font-semibold text-primary" onClick={() => setAbiertos((a) => ({ ...a, [g.clave]: !abierto }))} data-testid="tes-cxp-fcs">{abierto ? '▼' : '▶'} {g.facturas.length} {g.facturas.length === 1 ? 'FC' : 'FCs'}</button></td>
                            <td className="ui-cell-num">{dinero(g.totalFC)}</td>
                            <td className="ui-cell-num font-semibold text-brand-alert">{dinero(g.pendiente)}</td>
                          </tr>
                          {abierto && (
                            <tr><td colSpan="6" className="bg-background-light p-0">
                              <table className="ui-table ui-table-dense">
                                <thead><tr>{g.porPiezas && <th className="w-8"></th>}<th>Número</th><th>Fecha</th><th>Concepto / Detalle</th><th className="ui-cell-num">Total</th>{g.porPiezas && <th className="ui-cell-num">Pendiente</th>}</tr></thead>
                                <tbody>
                                  {g.facturas.map((f) => (
                                    <tr key={f.id}>
                                      {g.porPiezas && <td>{f.pendiente ? <input type="checkbox" title="Pagar sólo esta factura" aria-label="Pagar sólo esta factura" checked={Boolean(marcas[g.clave]?.[f.id])} onChange={(e) => marcarPieza(g, f.id, e.target.checked)} /> : null}</td>}
                                      <td>{f.numero || '—'}</td><td>{fechaCorta(f.fecha)}</td><td>{f.concepto}</td><td className="ui-cell-num">{dinero(f.total)}</td>
                                      {g.porPiezas && <td className="ui-cell-num">{f.pendiente ? dinero(f.pendiente) : '—'}</td>}
                                    </tr>
                                  ))}
                                  {residuo && (
                                    <tr><td><input type="checkbox" title="Pagar sólo esta factura" aria-label="Pagar sólo este saldo" checked={Boolean(marcas[g.clave]?.residuo)} onChange={(e) => marcarPieza(g, 'residuo', e.target.checked)} /></td>
                                      <td>—</td><td></td><td>Saldo sin factura identificada</td><td></td><td className="ui-cell-num">{dinero(residuo.monto)}</td></tr>
                                  )}
                                  {g.pagos.map((p, i) => (
                                    <tr key={`pago-${i}`}>{g.porPiezas && <td></td>}<td>{p.tipo}</td><td>{fechaCorta(p.fecha)}</td><td className="whitespace-pre-line">{p.etiqueta}</td><td className="ui-cell-num">−{dinero(p.monto)}</td>{g.porPiezas && <td></td>}</tr>
                                  ))}
                                  {g.pagos.length > 0 && <tr>{g.porPiezas && <td></td>}<td></td><td></td><td className="ui-cell-strong">Pendiente</td><td className="ui-cell-num ui-cell-strong">{dinero(g.pendiente)}</td>{g.porPiezas && <td></td>}</tr>}
                                </tbody>
                              </table>
                            </td></tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {datos.abonosSinAsignar > 0.01 && <p className="mt-3 text-xs font-semibold text-brand-alert">Ojo: este proveedor tiene {dinero(datos.abonosSinAsignar)} en abonos sin asignar a una factura. Los grupos muestran el cargo bruto; el neto real que le debes es {dinero(datos.total)}. Verifica antes de pagar para no sobrepagar.</p>}
            </>
          )}
        </div>
      )}
    </Dialog>
  );
};

export default DetalleCxP;
