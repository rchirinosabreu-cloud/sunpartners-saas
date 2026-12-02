import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import Dialog from '../ui/Dialog';
import { confirmDialog } from '../ui/ConfirmDialog';
import { dinero, fechaCorta } from './formato';

const numero = (n) => new Intl.NumberFormat('es-CO').format(n || 0);

// Carga completa de la tesorería anterior. Reemplaza lo traído antes, así que se puede repetir.
export const ImportarQoda = ({ onClose, onDone }) => {
  const archivo = useRef(null);
  const [estado, setEstado] = useState({ paso: 'elegir' });
  const cargar = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    let datos;
    try { datos = JSON.parse(await file.text()); } catch { setEstado({ paso: 'elegir', error: 'Ese archivo no es la descarga de datos de Qoda.' }); return; }
    const d = datos?.data || datos;
    if (!Array.isArray(d?.documentos)) { setEstado({ paso: 'elegir', error: 'Ese archivo no es la descarga de datos de Qoda.' }); return; }
    if (!(await confirmDialog({ title: 'Traer los datos de Qoda', message: `El archivo trae ${numero(d.documentos.length)} documentos, ${numero(d.terceros?.length)} terceros y ${numero(d.ordenesServicio?.length)} órdenes. Reemplaza lo que se haya traído antes de Qoda.`, confirmLabel: 'Traer datos' }))) return;
    setEstado({ paso: 'cargando' });
    try {
      const r = await axios.post('/api/tesoreria/importar-qoda', datos, { withCredentials: true, timeout: 300000 });
      setEstado({ paso: 'listo', resultado: r.data });
      onDone?.();
    } catch (fallo) {
      setEstado({ paso: 'elegir', error: fallo.response?.data?.error || 'No se pudo completar la carga. No se cambió nada.' });
    }
  };
  const r = estado.resultado;
  return (
    <Dialog onClose={onClose} title="Traer datos de Qoda" subtitle="Terceros, eventos, documentos con sus asientos, extractos y conciliaciones, tal como están allá." icon="database_upload"
      footer={<button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cerrar</button>}>
      <input ref={archivo} type="file" accept=".json,.txt,application/json" className="hidden" onChange={cargar} data-testid="qoda-archivo" />
      {estado.paso === 'elegir' && (
        <div className="space-y-3 text-sm">
          <p className="text-text-muted">Elige el archivo de datos descargado de Qoda. Los asientos se copian, no se recalculan, para que cada saldo dé lo mismo que allá. Los eventos se unen a su cotización por el número; los anteriores a EventSuite quedan como cotizaciones archivadas.</p>
          {estado.error && <p className="font-semibold text-brand-alert" role="alert">{estado.error}</p>}
          <button type="button" className="ui-btn ui-btn-primary" onClick={() => archivo.current?.click()}><span className="material-symbols-outlined text-[18px]">upload_file</span>Elegir archivo</button>
        </div>
      )}
      {estado.paso === 'cargando' && <p className="ui-table-empty">Cargando los datos… puede tardar un minuto. No cierres esta ventana.</p>}
      {estado.paso === 'listo' && (
        <div className="space-y-3 text-sm" data-testid="qoda-resultado">
          <p className={`font-semibold ${r.comprobacion.coincide ? 'text-text-dark' : 'text-brand-alert'}`}>{r.comprobacion.coincide ? 'Carga completa: los débitos y créditos cargados son iguales a los del archivo.' : 'La carga terminó, pero las sumas no coinciden con el archivo.'}</p>
          <ul className="grid grid-cols-2 gap-x-6 gap-y-1">
            <li>{numero(r.documentos)} documentos ({numero(r.anulados)} anulados)</li>
            <li>{numero(r.lineas)} líneas de asiento</li>
            <li>{numero(r.terceros)} terceros ({numero(r.tercerosNuevos)} nuevos)</li>
            <li>{numero(r.ordenes)} eventos ({numero(r.ordenesEnlazadas)} unidos a su cotización, {numero(r.ordenesHistoricas)} históricos)</li>
            <li>{numero(r.movimientosBanco)} movimientos de extracto</li>
            <li>{numero(r.conciliaciones)} conciliaciones</li>
            <li>Débitos {dinero(r.comprobacion.debitosCargados)}</li>
            <li>Créditos {dinero(r.comprobacion.creditosCargados)}</li>
          </ul>
          {r.avisos.length > 0 && (
            <div className="ui-card p-3">
              <p className="font-semibold text-text-dark">Para revisar</p>
              {r.avisos.map((a) => <p key={a} className="mt-1 text-text-muted">{a}</p>)}
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
};

// Tramos en que una cuenta de caja o banco quedó por debajo de cero.
export const CuentasNegativo = ({ onClose }) => {
  const [datos, setDatos] = useState(null);
  useEffect(() => { axios.get('/api/tesoreria/cuentas-en-negativo', { withCredentials: true }).then((r) => setDatos(r.data)); }, []);
  return (
    <Dialog onClose={onClose} title="Cuentas en negativo" subtitle="Un banco real no puede estar sobregirado: cada tramo señala ingresos sin registrar, o egresos con la fecha o la cuenta equivocada." icon="trending_down" size="lg"
      footer={<button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>Cerrar</button>}>
      {!datos && <p className="ui-table-empty">Recorriendo los saldos día por día…</p>}
      {datos && datos.tramos.length === 0 && <p className="ui-table-empty">Ninguna cuenta de caja o banco queda bajo cero en ninguna fecha.</p>}
      {datos && datos.tramos.length > 0 && (
        <div className="ui-table-wrap">
          <table className="ui-table ui-table-dense" data-testid="tes-negativos">
            <thead><tr><th>Cuenta</th><th>Desde</th><th>Hasta</th><th className="ui-cell-num">Peor saldo</th><th>En fecha</th></tr></thead>
            <tbody>
              {datos.tramos.map((t) => (
                <tr key={`${t.codigo}-${t.desde}`}>
                  <td className="ui-cell-strong">{t.cuenta}</td>
                  <td className="whitespace-nowrap">{fechaCorta(t.desde)}</td>
                  <td className="whitespace-nowrap">{t.abierto ? <span className="font-semibold text-brand-alert">Sigue en negativo</span> : fechaCorta(t.hasta)}</td>
                  <td className="ui-cell-num font-semibold text-brand-alert">−{dinero(Math.abs(t.peor))}</td>
                  <td className="whitespace-nowrap">{fechaCorta(t.peorFecha)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-text-muted">Ordenados del descubierto más profundo al menor. Es un detector, no un bloqueo: los documentos se pueden guardar igual.</p>
    </Dialog>
  );
};
