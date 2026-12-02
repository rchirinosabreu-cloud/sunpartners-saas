import { useRef, useState } from 'react';
import Dialog from '../ui/Dialog';
import { confirmDialog } from '../ui/ConfirmDialog';
import { crm } from './crmApi';
import { Campo, Aviso } from './piezas';

const VACIO = {
  contacto: '', empresa: '', telefono: '', email: '', ciudad: '', origen: 'OTRO', origenDetalle: '', tipoEvento: '', fechaEvento: '',
  lugar: '', invitados: '', interes: '', prioridad: 'MEDIA', responsableId: '', valorEstimado: '', proximaAccion: '', proximoSeguimiento: '', notas: ''
};
const aTexto = (oportunidad) => Object.fromEntries(Object.keys(VACIO).map((campo) => [campo, oportunidad?.[campo] ?? VACIO[campo]]));

// Ventana para registrar una oportunidad nueva o corregir sus datos. La etapa no se cambia aquí.
const OportunidadForm = ({ oportunidad, catalogos, usuarioId, onClose, onGuardada }) => {
  const [datos, setDatos] = useState(() => ({ ...aTexto(oportunidad), responsableId: oportunidad ? oportunidad.responsableId || '' : usuarioId || '' }));
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  // Si ya se escribió algo, cerrar sin guardar pide confirmación.
  const tocado = useRef(false);
  const cerrar = async () => {
    if (tocado.current && !(await confirmDialog({ title: 'Datos sin guardar', message: 'Hay datos sin guardar. ¿Cerrar de todas formas?', confirmLabel: 'Cerrar', danger: false }))) return;
    onClose();
  };
  const campo = (nombre) => ({ value: datos[nombre] ?? '', onChange: (e) => setDatos((d) => ({ ...d, [nombre]: e.target.value })) });

  const guardar = async (e) => {
    e.preventDefault();
    if (guardando) return;
    setGuardando(true); setError('');
    try {
      onGuardada(oportunidad ? await crm.editar(oportunidad.id, datos) : await crm.crear(datos));
    } catch (fallo) { setError(fallo.message); setGuardando(false); }
  };

  return (
    <Dialog onClose={cerrar} size="xl" icon="person_add" title={oportunidad ? `Editar ${oportunidad.codigo}` : 'Nueva oportunidad'}
      subtitle="Basta un nombre para empezar; lo demás se completa cuando se sepa."
      footer={<><span className="mr-auto"><Aviso>{error}</Aviso></span><button type="button" className="ui-btn ui-btn-secondary" onClick={cerrar}>Cancelar</button><button type="submit" form="crm-oportunidad" className="ui-btn ui-btn-primary" disabled={guardando} data-testid="crm-guardar">{guardando ? 'Guardando…' : 'Guardar'}</button></>}>
      <form id="crm-oportunidad" onSubmit={guardar} onChange={() => { tocado.current = true; }} className="space-y-6">
        <section>
          <h4 className="ui-label mb-3">Quién pregunta</h4>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Campo etiqueta="Contacto"><input {...campo('contacto')} placeholder="Nombre de la persona" data-testid="crm-contacto" autoFocus /></Campo>
            <Campo etiqueta="Empresa"><input {...campo('empresa')} placeholder="Si aplica" data-testid="crm-empresa" /></Campo>
            <Campo etiqueta="Ciudad"><input {...campo('ciudad')} /></Campo>
            <Campo etiqueta="Teléfono o WhatsApp"><input {...campo('telefono')} inputMode="tel" data-testid="crm-telefono" /></Campo>
            <Campo etiqueta="Correo"><input {...campo('email')} type="email" data-testid="crm-email" /></Campo>
            <Campo etiqueta="Cómo llegó">
              <select {...campo('origen')} data-testid="crm-origen">{catalogos.origenes.map((o) => <option key={o.valor} value={o.valor}>{o.nombre}</option>)}</select>
            </Campo>
            <Campo etiqueta="Detalle del origen" className="md:col-span-3"><input {...campo('origenDetalle')} placeholder="Quién lo refirió, qué anuncio vio, qué publicación…" /></Campo>
          </div>
        </section>
        <section>
          <h4 className="ui-label mb-3">El evento</h4>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <Campo etiqueta="Tipo de evento"><input {...campo('tipoEvento')} placeholder="Boda, corporativo…" data-testid="crm-tipo" /></Campo>
            <Campo etiqueta="Fecha del evento"><input {...campo('fechaEvento')} type="date" data-testid="crm-fecha-evento" /></Campo>
            <Campo etiqueta="Invitados"><input {...campo('invitados')} type="number" min="0" step="1" /></Campo>
            <Campo etiqueta="Valor estimado (COP)"><input {...campo('valorEstimado')} type="number" min="0" step="1000" data-testid="crm-valor" /></Campo>
            <Campo etiqueta="Lugar" className="md:col-span-2"><input {...campo('lugar')} /></Campo>
            <Campo etiqueta="Qué necesita" className="md:col-span-2"><input {...campo('interes')} placeholder="Carpas, mobiliario, montaje completo…" /></Campo>
          </div>
        </section>
        <section>
          <h4 className="ui-label mb-3">Gestión</h4>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <Campo etiqueta="Responsable">
              <select {...campo('responsableId')} data-testid="crm-responsable"><option value="">Sin responsable</option>{catalogos.responsables.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</select>
            </Campo>
            <Campo etiqueta="Prioridad">
              <select {...campo('prioridad')}>{catalogos.prioridades.map((p) => <option key={p.valor} value={p.valor}>{p.nombre}</option>)}</select>
            </Campo>
            <Campo etiqueta="Próxima acción"><input {...campo('proximaAccion')} placeholder="Llamar, enviar cotización…" data-testid="crm-proxima" /></Campo>
            <Campo etiqueta="Fecha de seguimiento"><input {...campo('proximoSeguimiento')} type="date" data-testid="crm-seguimiento" /></Campo>
            <Campo etiqueta="Notas" className="md:col-span-4"><textarea {...campo('notas')} rows={3} /></Campo>
          </div>
        </section>
      </form>
    </Dialog>
  );
};

export default OportunidadForm;
