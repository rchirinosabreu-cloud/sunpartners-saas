import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import Dialog, { useCierreConAviso } from '../ui/Dialog';
import Buscador from './Buscador';
import { FichaTercero } from './Terceros';
import { dinero, hoyColombia, TIPOS_NUEVO, TITULOS_NUEVO, AYUDA_IMPUTACION, IMPUTACIONES, deducirFacturaPagada, formatoSS } from './formato';

const IVA = 0.19;
const CON_CUENTA = ['CI', 'CE', 'OT', 'GAR', 'ADV', 'DIV', 'TR'];
const ETIQUETA_CUENTA = { CI: 'Cuenta de depósito *', CE: 'Cuenta de pago *', OT: 'Cuenta de pago *', GAR: 'Cuenta *', ADV: 'Cuenta de pago *', DIV: 'Cuenta de pago *', TR: 'Cuenta origen *' };
const ETIQUETA_TOTAL = { CI: 'Total recibido *', CE: 'Total a pagar *', OT: 'Monto *', GAR: 'Monto *', ADV: 'Monto del anticipo *', DIV: 'Monto del retiro *', TR: 'Monto *', CC: 'Monto a cruzar *' };
const ETIQUETA_NUMERO = { CE: 'Número *', CI: 'Número (consecutivo)', FV: 'Número (opcional)' };
const CREA_TERCERO = ['FC', 'CE', 'CI'];

const Campo = ({ label, children, ancho = '' }) => (
  <div className={ancho}>
    <label className="ui-field-label">{label}</label>
    {children}
  </div>
);

const lineaVacia = () => ({ cuenta: '', debito: '', credito: '', descripcion: '' });

const NuevoDocumento = ({ onClose: cerrarSinAviso, onSaved, cuentas, terceros: tercerosBase, ordenes, inicial = {}, editarId = null }) => {
  const { cerrar: onClose, alEditar } = useCierreConAviso(cerrarSinAviso);
  const [creados, setCreados] = useState([]);
  const [fichaNueva, setFichaNueva] = useState(null);
  const terceros = useMemo(() => [...creados, ...tercerosBase], [creados, tercerosBase]);
  const [form, setForm] = useState({
    tipo: 'FC', numeroExterno: '', fecha: hoyColombia(), quotationId: '', terceroId: '', detalle: '', subtotal: '', iva: '', total: '', retencion: '',
    tipoCobro: 'F', imputacion: '', cuentaCaja: '', cuentaDestino: '', concepto: 'IVA', subtipo: 'recepcion', legalizacion: false, anticipoRef: '', proveedorId: '', tipoCajaMenor: '', ...inicial
  });
  const [lineas, setLineas] = useState(inicial.lineas || [lineaVacia(), lineaVacia()]);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const set = (cambios) => setForm((actual) => ({ ...actual, ...cambios }));

  const { tipo } = form;
  const opciones = IMPUTACIONES[tipo];
  const imputacion = opciones ? (form.imputacion || opciones[0][0]) : '';
  const cajas = useMemo(() => cuentas.filter((c) => (c.codigo === '1105' || c.codigo.startsWith('111')) && !c.esPadre && c.activa && (tipo === 'CI' || !c.personal)), [cuentas, tipo]);
  const cuentasAsiento = useMemo(() => cuentas.filter((c) => !c.esPadre && c.activa), [cuentas]);
  const orden = ordenes.find((o) => o.id === form.quotationId);
  const tipoCobro = orden ? orden.tipoCobro : form.tipoCobro;
  const conIvaCalculado = tipo === 'FV' || tipo === 'NC';
  const subtotal = Number(form.subtotal) || 0;
  const iva = conIvaCalculado ? (tipoCobro === 'F' ? Math.round(subtotal * IVA) : 0) : (Number(form.iva) || 0);
  const usaSubtotal = ['FV', 'NC', 'FC'].includes(tipo);
  const total = usaSubtotal ? subtotal + iva : (Number(form.total) || 0);
  const saldoCaja = cajas.find((c) => c.codigo === form.cuentaCaja)?.saldo;
  const necesitaCuenta = CON_CUENTA.includes(tipo) || (tipo === 'NC' && imputacion === 'devolucion');
  const conRetencion = (tipo === 'CI' && imputacion === 'recaudo') || (tipo === 'CE' && imputacion === 'proveedor');
  const debitos = lineas.reduce((s, l) => s + (Number(l.debito) || 0), 0);
  const creditos = lineas.reduce((s, l) => s + (Number(l.credito) || 0), 0);

  // Lo que sale de la caja menor se revisa contra su política mientras se llena el formulario.
  const [politica, setPolitica] = useState(null);
  const cuentaRevisada = necesitaCuenta ? form.cuentaCaja : '';
  useEffect(() => {
    if (!cuentaRevisada) return undefined;
    let vigente = true;
    const espera = setTimeout(() => {
      axios.post('/api/tesoreria/caja-menor/evaluar', { id: editarId, tipo, fecha: form.fecha, terceroId: form.terceroId || null, cuentaCaja: cuentaRevisada, tipoImputacion: imputacion, tipoCajaMenor: form.tipoCajaMenor, total }, { withCredentials: true })
        .then(({ data }) => { if (vigente) setPolitica(data); })
        .catch(() => { if (vigente) setPolitica(null); });
    }, 300);
    return () => { vigente = false; clearTimeout(espera); };
  }, [cuentaRevisada, tipo, form.fecha, form.terceroId, imputacion, form.tipoCajaMenor, total, editarId]);
  const cajaMenor = cuentaRevisada && politica?.aplica ? politica : null;

  const elegirOrden = (id) => {
    const elegida = ordenes.find((o) => o.id === id);
    set({ quotationId: id, terceroId: elegida && ['FV', 'CI', 'NC'].includes(tipo) ? elegida.clienteId : form.terceroId, subtotal: elegida && tipo === 'FV' && !form.subtotal ? String(elegida.subtotal || '') : form.subtotal });
  };
  const cambiarLinea = (indice, cambios) => setLineas((actuales) => actuales.map((l, i) => (i === indice ? { ...l, ...cambios } : l)));

  const guardar = async (event, pagar = false) => {
    event?.preventDefault();
    setError('');
    if (tipo !== 'TR' && tipo !== 'CG' && !form.terceroId) return setError('Elige el tercero.');
    if (necesitaCuenta && !form.cuentaCaja) return setError('Elige la cuenta de caja o banco.');
    if (tipo === 'CG' && Math.abs(debitos - creditos) > 0.01) return setError('Los débitos y los créditos deben sumar lo mismo.');
    const detalle = tipo === 'OT'
      ? [form.concepto === 'IVA' ? 'IVA' : 'ReteFuente', form.detalle].filter(Boolean).join('. ')
      : tipo === 'GAR' && form.subtipo === 'devolucion' ? ['Devolución de garantía', form.detalle].filter(Boolean).join('. ') : form.detalle;
    const cuerpo = {
      tipo, numeroExterno: form.numeroExterno || null, fecha: form.fecha, terceroId: form.terceroId || null, quotationId: form.quotationId || null, detalle,
      subtotal: usaSubtotal ? subtotal : 0, iva: usaSubtotal ? iva : 0, total, retencion: conRetencion ? Number(form.retencion) || 0 : 0,
      tipoCobro, tipoImputacion: opciones ? imputacion : null, cuentaCaja: necesitaCuenta ? form.cuentaCaja : null,
      tipoCajaMenor: cajaMenor ? form.tipoCajaMenor || null : null,
      cuentaDestino: tipo === 'TR' ? form.cuentaDestino : null,
      anticipoRef: tipo === 'FC' ? (imputacion === 'reembolsable' ? form.proveedorId : form.legalizacion ? form.anticipoRef : null) : null,
      lineas: tipo === 'CG' ? lineas : undefined,
      // El egreso nace sabiendo qué factura paga, solo si el tercero sigue siendo el de esa factura.
      pagaDocumentoId: tipo === 'CE' && inicial.vinculo && form.terceroId === inicial.vinculo.terceroId
        ? inicial.vinculo.pagaDocumentoId || deducirFacturaPagada(inicial.vinculo.candidatas, detalle, total) || null : null
    };
    setGuardando(true);
    try {
      const { data } = editarId
        ? await axios.put(`/api/tesoreria/documentos/${editarId}`, cuerpo, { withCredentials: true })
        : await axios.post('/api/tesoreria/documentos', cuerpo, { withCredentials: true });
      onSaved(data, { pagar });
    } catch (fallo) {
      setError(fallo.response?.data?.error || 'No se pudo guardar el documento.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <>
    {fichaNueva && <FichaTercero inicial={{ razon_social: fichaNueva.nombre, esCliente: tipo === 'CI' || tipo === 'FV', esProveedor: !(tipo === 'CI' || tipo === 'FV') }} onClose={() => setFichaNueva(null)} onSaved={(nuevo) => { if (nuevo?.id) { setCreados((lista) => [nuevo, ...lista]); set({ [fichaNueva.campo]: nuevo.id }); } setFichaNueva(null); }} />}
    <Dialog
      onClose={onClose}
      onEdit={alEditar}
      title={editarId ? `Editar ${tipo}` : TITULOS_NUEVO[tipo] || 'Nuevo documento'}
      subtitle={editarId ? 'Al guardar se rehace la contabilidad del documento. Revisa los pagos o recaudos que dependían de él.' : 'Al guardar, la contabilidad del documento se genera sola.'}
      icon={editarId ? 'edit_note' : 'post_add'}
      size={tipo === 'CG' ? 'xl' : 'lg'}
      footer={(
        <>
          {error && <p className="mr-auto text-sm font-semibold text-brand-alert" role="alert">{error}</p>}
          <button type="button" onClick={onClose} className="ui-btn ui-btn-secondary">Cancelar</button>
          <button type="submit" form="form-documento" disabled={guardando} className="ui-btn ui-btn-primary" data-testid="tes-guardar">{guardando ? 'Guardando…' : editarId ? 'Guardar cambios' : 'Guardar'}</button>
          {tipo === 'FC' && !editarId && <button type="button" disabled={guardando} className="ui-btn ui-btn-primary" onClick={() => { if (document.getElementById('form-documento').reportValidity()) guardar(null, true); }} data-testid="tes-guardar-pagar">Guardar y pagar</button>}
        </>
      )}
    >
      <form id="form-documento" onSubmit={guardar} className="grid grid-cols-1 gap-4 md:grid-cols-6">
        <Campo label="Tipo de movimiento *" ancho="md:col-span-4">
          <select className="ui-input" value={tipo} disabled={Boolean(editarId)} onChange={(e) => set({ tipo: e.target.value, imputacion: '' })} data-testid="tes-tipo">
            {TIPOS_NUEVO.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </Campo>
        {tipo !== 'TR' && tipo !== 'CG' ? (
          <Campo label={ETIQUETA_NUMERO[tipo] || 'Número'} ancho="md:col-span-2">
            <input className="ui-input" required={tipo === 'CE'} maxLength={60} value={form.numeroExterno} onChange={(e) => set({ numeroExterno: e.target.value })} data-testid="tes-numero" />
          </Campo>
        ) : (
          <Campo label="Fecha *" ancho="md:col-span-2">
            <input type="date" required className="ui-input" value={form.fecha} onChange={(e) => set({ fecha: e.target.value })} />
          </Campo>
        )}

        {tipo !== 'TR' && tipo !== 'CG' && (
          <>
            <Campo label={`Orden de servicio${tipo === 'FV' || (tipo === 'CI' && imputacion === 'recaudo') ? ' *' : ''}`} ancho="md:col-span-3">
              <Buscador opciones={ordenes} valor={form.quotationId} onElegir={elegirOrden} etiqueta={(o) => `${formatoSS(o.consecutivo)} — ${o.evento}`} placeholder="Buscar por SS o evento..." testid="tes-orden" />
            </Campo>
            <Campo label={`${tipo === 'FC' && imputacion === 'reembolsable' ? 'Tercero (quien reembolsa)' : 'Tercero'}${tipo !== 'OT' && tipo !== 'DIV' ? ' *' : ''}`} ancho="md:col-span-3">
              <div className="flex gap-2">
                <div className="flex-1">
                  <Buscador opciones={terceros} valor={form.terceroId} onElegir={(id) => set({ terceroId: id })} etiqueta={(t) => t.razon_social} placeholder="Buscar tercero..." testid="tes-tercero"
                    onCrear={CREA_TERCERO.includes(tipo) ? (nombre) => setFichaNueva({ campo: 'terceroId', nombre }) : undefined} />
                </div>
                {CREA_TERCERO.includes(tipo) && <button type="button" className="ui-btn ui-btn-secondary px-3" title="Crear nuevo tercero" aria-label="Crear nuevo tercero" onClick={() => setFichaNueva({ campo: 'terceroId', nombre: '' })} data-testid="tes-tercero-nuevo"><span className="material-symbols-outlined text-[18px]">add</span></button>}
              </div>
            </Campo>
            <Campo label="Fecha" ancho="md:col-span-2">
              <input type="date" required className="ui-input" value={form.fecha} onChange={(e) => set({ fecha: e.target.value })} />
            </Campo>
          </>
        )}

        {opciones && (
          <Campo label={tipo === 'NC' ? 'Tipo de nota crédito *' : 'Imputación'} ancho="md:col-span-4">
            <select className="ui-input" value={imputacion} onChange={(e) => set({ imputacion: e.target.value })} data-testid="tes-imputacion">
              {opciones.map(([valor, etiqueta]) => <option key={valor} value={valor}>{etiqueta}</option>)}
            </select>
            {AYUDA_IMPUTACION[tipo]?.[imputacion] && <p className="mt-1 text-xs text-text-muted">{AYUDA_IMPUTACION[tipo][imputacion]}</p>}
          </Campo>
        )}
        {tipo === 'FC' && imputacion === 'reembolsable' && (
          <Campo label="Proveedor a quien se paga *" ancho="md:col-span-3">
            <Buscador opciones={terceros} valor={form.proveedorId} onElegir={(id) => set({ proveedorId: id })} etiqueta={(t) => t.razon_social} placeholder="Buscar proveedor..." onCrear={(nombre) => setFichaNueva({ campo: 'proveedorId', nombre })} />
          </Campo>
        )}
        {tipo === 'OT' && (
          <Campo label="Concepto" ancho="md:col-span-3">
            <select className="ui-input" value={form.concepto} onChange={(e) => set({ concepto: e.target.value })}>
              <option value="IVA">IVA</option>
              <option value="ReteFuente">Retención en la fuente</option>
            </select>
          </Campo>
        )}
        {tipo === 'GAR' && (
          <Campo label="Subtipo" ancho="md:col-span-3">
            <select className="ui-input" value={form.subtipo} onChange={(e) => set({ subtipo: e.target.value })}>
              <option value="recepcion">Recepción de garantía</option>
              <option value="devolucion">Devolución de garantía</option>
            </select>
          </Campo>
        )}
        {necesitaCuenta && (
          <Campo label={tipo === 'NC' ? 'Cuenta de salida (devolución) *' : ETIQUETA_CUENTA[tipo]} ancho="md:col-span-3">
            <select className="ui-input" value={form.cuentaCaja} onChange={(e) => set({ cuentaCaja: e.target.value })} data-testid="tes-cuenta">
              <option value="">Elegir…</option>
              {cajas.map((c) => <option key={c.codigo} value={c.codigo}>{c.nombre}{c.numero ? ` · ${c.numero}` : ''}</option>)}
            </select>
            {['CE', 'DIV', 'ADV', 'TR'].includes(tipo) && saldoCaja !== undefined && (
              <p className={`mt-1 text-xs ${saldoCaja < total ? 'font-semibold text-brand-alert' : 'text-text-muted'}`}>Saldo disponible: {dinero(saldoCaja)}</p>
            )}
          </Campo>
        )}
        {cajaMenor?.pideTipo && (
          <Campo label="Tipo de caja menor" ancho="md:col-span-3">
            <select className="ui-input" value={form.tipoCajaMenor} onChange={(e) => set({ tipoCajaMenor: e.target.value })} data-testid="tes-tipo-caja-menor">
              <option value="">Elegir…</option>
              {cajaMenor.tipos.map((t) => <option key={t.valor} value={t.valor}>{t.nombre}</option>)}
            </select>
          </Campo>
        )}
        {cajaMenor && (cajaMenor.bloqueos.length > 0 || cajaMenor.avisos.length > 0) && (
          <div className="md:col-span-6 space-y-1" data-testid="tes-politica-caja-menor">
            {cajaMenor.bloqueos.map((texto) => <p key={texto} className="text-sm font-semibold text-brand-alert">{texto}</p>)}
            {cajaMenor.avisos.map((texto) => <p key={texto} className="text-sm text-text-muted">{texto}</p>)}
          </div>
        )}
        {tipo === 'TR' && (
          <Campo label="Cuenta destino *" ancho="md:col-span-3">
            <select className="ui-input" value={form.cuentaDestino} onChange={(e) => set({ cuentaDestino: e.target.value })}>
              <option value="">Elegir…</option>
              {cajas.filter((c) => c.codigo !== form.cuentaCaja).map((c) => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}
            </select>
          </Campo>
        )}

        {usaSubtotal && (
          <>
            <Campo label="Subtotal *" ancho="md:col-span-2">
              <input type="number" min="0" step="any" required className="ui-input" value={form.subtotal} onChange={(e) => set({ subtotal: e.target.value })} data-testid="tes-subtotal" />
            </Campo>
            {conIvaCalculado && orden && (
              <Campo label="Tipo de cobro (de la orden)" ancho="md:col-span-2">
                <input className="ui-input" readOnly value={tipoCobro} />
              </Campo>
            )}
            {conIvaCalculado && !orden && (
              <Campo label="Tipo de cobro" ancho="md:col-span-2">
                <select className="ui-input" value={form.tipoCobro} onChange={(e) => set({ tipoCobro: e.target.value })}>
                  <option value="F">F · Factura + IVA (19 %)</option>
                  <option value="R">R · Remisión sin IVA</option>
                </select>
              </Campo>
            )}
            <Campo label={conIvaCalculado ? (tipo === 'NC' ? 'IVA revertido (calculado)' : 'IVA (calculado)') : 'IVA'} ancho="md:col-span-2">
              {conIvaCalculado
                ? <input className="ui-input" readOnly value={dinero(iva)} />
                : <input type="number" min="0" step="any" className="ui-input" value={form.iva} onChange={(e) => set({ iva: e.target.value })} />}
            </Campo>
            <Campo label="Total (calculado)" ancho="md:col-span-2">
              <input className="ui-input font-semibold" readOnly value={dinero(total)} />
            </Campo>
          </>
        )}
        {!usaSubtotal && tipo !== 'CG' && (
          <Campo label={ETIQUETA_TOTAL[tipo] || 'Total'} ancho="md:col-span-3">
            <input type="number" min="0" step="any" required className="ui-input" value={form.total} onChange={(e) => set({ total: e.target.value })} data-testid="tes-total" />
          </Campo>
        )}
        {conRetencion && (
          <Campo label={tipo === 'CE' ? 'Retención en la fuente' : 'Retención'} ancho="md:col-span-3">
            <input type="number" min="0" step="any" className="ui-input" value={form.retencion} onChange={(e) => set({ retencion: e.target.value })} />
            {tipo === 'CE' && <p className="mt-1 text-xs text-text-muted">Egreso real de caja = Total + Retención</p>}
          </Campo>
        )}
        {tipo === 'FC' && imputacion !== 'reembolsable' && (
          <div className="md:col-span-6 flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm text-text-dark">
              <input type="checkbox" checked={form.legalizacion} onChange={(e) => set({ legalizacion: e.target.checked })} />
              Es legalización de anticipo
            </label>
            {form.legalizacion && <input className="ui-input max-w-xs"  aria-label="Referencia anticipo (ID del ADV)" placeholder="Referencia anticipo (ID del ADV)" value={form.anticipoRef} onChange={(e) => set({ anticipoRef: e.target.value })} />}
          </div>
        )}

        {tipo === 'CG' && (
          <div className="md:col-span-6">
            <p className="ui-field-label">Líneas del asiento</p>
            <div className="space-y-2">
              {lineas.map((l, i) => (
                <div key={i} className="grid grid-cols-12 gap-2">
                  <select className="ui-input col-span-4" value={l.cuenta} onChange={(e) => cambiarLinea(i, { cuenta: e.target.value })}>
                    <option value="">Cuenta</option>
                    {cuentasAsiento.map((c) => <option key={c.codigo} value={c.codigo}>{c.codigo} · {c.nombre}</option>)}
                  </select>
                  <input className="ui-input col-span-3" placeholder="Descripción" value={l.descripcion} onChange={(e) => cambiarLinea(i, { descripcion: e.target.value })} />
                  <input type="number" min="0" step="any" className="ui-input col-span-2" placeholder="Débito" value={l.debito} onChange={(e) => cambiarLinea(i, { debito: e.target.value, credito: e.target.value ? '' : l.credito })} />
                  <input type="number" min="0" step="any" className="ui-input col-span-2" placeholder="Crédito" value={l.credito} onChange={(e) => cambiarLinea(i, { credito: e.target.value, debito: e.target.value ? '' : l.debito })} />
                  <button type="button" className="ui-icon-btn col-span-1 justify-self-center" aria-label="Quitar línea" disabled={lineas.length <= 2} onClick={() => setLineas(lineas.filter((_, j) => j !== i))}>
                    <span className="material-symbols-outlined">close</span>
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
              <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setLineas([...lineas, lineaVacia()])}>Agregar línea</button>
              <span className="text-text-muted">Débitos: <b className="text-text-dark">{dinero(debitos)}</b></span>
              <span className="text-text-muted">Créditos: <b className="text-text-dark">{dinero(creditos)}</b></span>
              <span className={Math.abs(debitos - creditos) > 0.01 ? 'font-semibold text-brand-alert' : 'text-text-muted'}>Diferencia: {dinero(debitos - creditos)}</span>
            </div>
          </div>
        )}

        <Campo label={tipo === 'NC' ? 'Motivo' : 'Detalle'} ancho="md:col-span-6">
          <textarea rows={2} className="ui-input h-auto py-2" placeholder={tipo === 'NC' ? 'Motivo (falla del servicio, compensación...)' : tipo === 'TR' ? 'Descripción (opcional)' : 'Descripción adicional'} value={form.detalle} onChange={(e) => set({ detalle: e.target.value })} />
        </Campo>
      </form>
    </Dialog>
    </>
  );
};

export default NuevoDocumento;
