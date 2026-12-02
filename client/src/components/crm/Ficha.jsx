import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Dialog from '../ui/Dialog';
import { confirmDialog } from '../ui/ConfirmDialog';
import { useAuth } from '../../context/AuthContext';
import { can } from '../../lib/permissions';
import { crm, dia, dinero, momento, nombreDe } from './crmApi';
import { Semaforo, Seguimiento, Aviso } from './piezas';
import { GestionForm, Bitacora } from './Gestion';
import OportunidadForm from './OportunidadForm';
import Motivo from './Motivo';

const Dato = ({ etiqueta, children }) => (
  <div className="min-w-0">
    <dt className="ui-label">{etiqueta}</dt>
    <dd className="mt-1 break-words text-sm text-text-dark">{children || <span className="text-text-muted">Sin dato</span>}</dd>
  </div>
);

// Ficha de la oportunidad: datos, etapa, semáforo, paso a cliente y a cotización, y la bitácora.
const Ficha = ({ id, catalogos, onClose, onCambio }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [op, setOp] = useState(null);
  const [error, setError] = useState('');
  const [editando, setEditando] = useState(false);
  const [pide, setPide] = useState(null); // 'PERDIDO' o 'SEMAFORO:<valor>'

  const poner = (ficha) => { setOp(ficha); setError(''); onCambio?.(); };
  const hacer = async (accion) => {
    try { poner(await accion()); return true; } catch (fallo) { setError(fallo.message); return false; }
  };
  useEffect(() => { crm.ficha(id).then(setOp).catch((fallo) => setError(fallo.message)); }, [id]);

  const cambiarEtapa = (etapa) => {
    if (etapa === op.etapa) return;
    if (etapa === 'PERDIDO') { setPide('PERDIDO'); return; }
    hacer(() => crm.etapa(op.id, { etapa }));
  };
  const cambiarSemaforo = (valor) => {
    if (!valor) { hacer(() => crm.semaforo(op.id, { valor: null })); return; }
    setPide(`SEMAFORO:${valor}`);
  };

  const pasarACliente = async () => {
    try {
      poner(await crm.cliente(op.id));
    } catch (fallo) {
      const existente = fallo.datos?.clienteExistente;
      if (!existente) { setError(fallo.message); return; }
      const enlazar = await confirmDialog({ title: 'Ese cliente ya existe', message: `${fallo.message} ¿Enlazar esta oportunidad a ese cliente?`, confirmLabel: 'Enlazar', danger: false });
      if (enlazar) hacer(() => crm.cliente(op.id, { clientId: existente.id }));
    }
  };
  const cotizar = async () => {
    // La cotización necesita un cliente: si aún no existe, se crea primero con los datos de la oportunidad.
    let actual = op;
    if (!actual.clientId) {
      try { actual = await crm.cliente(op.id); poner(actual); } catch (fallo) {
        const existente = fallo.datos?.clienteExistente;
        if (!existente) { setError(fallo.message); return; }
        if (!(await confirmDialog({ title: 'Ese cliente ya existe', message: `${fallo.message} ¿Usarlo para la cotización?`, confirmLabel: 'Usarlo', danger: false }))) return;
        try { actual = await crm.cliente(op.id, { clientId: existente.id }); poner(actual); } catch (otro) { setError(otro.message); return; }
      }
    }
    navigate(`/cotizaciones/nueva?oportunidad=${actual.id}&cliente=${actual.clientId}`);
  };
  const archivar = async () => {
    if (op.archivedAt) { hacer(() => crm.archivar(op.id, false)); return; }
    if (await confirmDialog({ title: 'Archivar oportunidad', message: 'Sale del tablero y de los seguimientos. Se puede recuperar desde «Ver archivadas».', confirmLabel: 'Archivar', danger: false })) {
      if (await hacer(() => crm.archivar(op.id, true))) onClose();
    }
  };

  if (!op) return <Dialog onClose={onClose} size="xl" title="Oportunidad">{error ? <Aviso>{error}</Aviso> : <p className="ui-table-empty">Cargando…</p>}</Dialog>;
  const puedeCotizar = can(user, 'cotizaciones');

  return (
    <>
      <Dialog onClose={onClose} size="xl" icon="target" title={op.nombre}
        subtitle={`${op.codigo} · ${nombreDe(catalogos.origenes, op.origen)}${op.origenDetalle ? ` (${op.origenDetalle})` : ''} · ingresó el ${momento(op.ingresoEn)}`}
        footer={<>
          <span className="mr-auto"><Aviso>{error}</Aviso></span>
          <button type="button" className="ui-btn ui-btn-secondary" onClick={archivar} data-testid="crm-archivar">{op.archivedAt ? 'Desarchivar' : 'Archivar'}</button>
          <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setEditando(true)} data-testid="crm-editar">Editar datos</button>
        </>}>
        <div className="space-y-5" data-testid="crm-ficha">
          {op.archivedAt && <p className="rounded-lg bg-zinc-100 px-3 py-2 text-sm text-text-muted">Archivada el {momento(op.archivedAt)}.</p>}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <label className="block">
              <span className="ui-field-label">Etapa</span>
              <select value={op.etapa} onChange={(e) => cambiarEtapa(e.target.value)} data-testid="crm-etapa">
                {catalogos.etapas.map((etapa) => <option key={etapa.valor} value={etapa.valor}>{etapa.nombre}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="ui-field-label">Semáforo</span>
              <select value={op.semaforo.modo === 'MANUAL' ? op.semaforo.valor : ''} onChange={(e) => cambiarSemaforo(e.target.value)} data-testid="crm-semaforo">
                <option value="">Automático ({op.semaforo.modo === 'AUTO' ? op.semaforo.valor.toLowerCase() : 'soltar'})</option>
                {catalogos.semaforos.map((s) => <option key={s.valor} value={s.valor}>Fijar en {s.nombre.toLowerCase()}</option>)}
              </select>
            </label>
            <div className="md:col-span-2">
              <span className="ui-field-label">Estado</span>
              <p className="flex min-h-10 flex-wrap items-center gap-2 text-sm"><Semaforo semaforo={op.semaforo} /><span className="text-text-muted">{op.semaforo.motivo}</span></p>
            </div>
          </div>
          {op.motivoPerdida && <p className="text-sm"><span className="font-semibold">Motivo de la pérdida:</span> {op.motivoPerdida}</p>}

          <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Dato etiqueta="Contacto">{op.contacto}</Dato>
            <Dato etiqueta="Empresa">{op.empresa}</Dato>
            <Dato etiqueta="Teléfono">{op.telefono}</Dato>
            <Dato etiqueta="Correo">{op.email}</Dato>
            <Dato etiqueta="Tipo de evento">{op.tipoEvento}</Dato>
            <Dato etiqueta="Fecha del evento">{dia(op.fechaEvento)}</Dato>
            <Dato etiqueta="Lugar">{[op.lugar, op.ciudad].filter(Boolean).join(', ')}</Dato>
            <Dato etiqueta="Invitados">{op.invitados}</Dato>
            <Dato etiqueta="Qué necesita">{op.interes}</Dato>
            <Dato etiqueta="Valor estimado">{dinero(op.valorEstimado)}</Dato>
            <Dato etiqueta="Responsable">{op.responsable?.nombre}</Dato>
            <Dato etiqueta="Prioridad">{nombreDe(catalogos.prioridades, op.prioridad)}</Dato>
            <Dato etiqueta="Próxima acción">{op.proximaAccion}</Dato>
            <Dato etiqueta="Seguimiento">{op.bandeja ? <Seguimiento oportunidad={op} /> : dia(op.proximoSeguimiento)}</Dato>
            {op.notas && <div className="col-span-2"><Dato etiqueta="Notas"><span className="whitespace-pre-wrap">{op.notas}</span></Dato></div>}
          </dl>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="ui-card flex items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="ui-label">Cliente</p>
                <p className="mt-1 truncate text-sm font-semibold" data-testid="crm-cliente">{op.client ? op.client.razon_social : 'Todavía no es cliente'}</p>
              </div>
              {!op.client && <button type="button" className="ui-btn ui-btn-secondary shrink-0" onClick={pasarACliente} data-testid="crm-a-cliente">Convertir en cliente</button>}
            </div>
            <div className="ui-card flex items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="ui-label">Cotización</p>
                <p className="mt-1 truncate text-sm font-semibold" data-testid="crm-cotizacion">
                  {op.quotation ? `${op.quotation.nombre_evento} · ${String(op.quotation.estado).replace(/_/g, ' ').toLowerCase()} · ${dinero(op.quotation.vlrTotal)}` : 'Sin cotización'}
                </p>
              </div>
              {op.quotation
                ? puedeCotizar && <button type="button" className="ui-btn ui-btn-secondary shrink-0" onClick={() => navigate(`/cotizaciones/${op.quotation.id}`)}>Abrir</button>
                : puedeCotizar && <button type="button" className="ui-btn ui-btn-secondary shrink-0" onClick={cotizar} data-testid="crm-cotizar">Crear cotización</button>}
            </div>
          </div>

          <GestionForm oportunidad={op} catalogos={catalogos} onGuardada={poner} />
          <section>
            <h4 className="ui-section-title mb-3">Bitácora</h4>
            <Bitacora gestiones={op.gestiones} catalogos={catalogos} />
          </section>
        </div>
      </Dialog>
      {editando && <OportunidadForm oportunidad={op} catalogos={catalogos} onClose={() => setEditando(false)} onGuardada={(ficha) => { poner(ficha); setEditando(false); }} />}
      {pide === 'PERDIDO' && (
        <Motivo titulo="Marcar como perdida" etiqueta="Por qué se perdió" ayuda="Queda en la bitácora y sirve para saber qué mejorar." onClose={() => setPide(null)}
          onConfirmar={async (motivoPerdida) => { poner(await crm.etapa(op.id, { etapa: 'PERDIDO', motivoPerdida })); setPide(null); }} />
      )}
      {pide?.startsWith('SEMAFORO:') && (
        <Motivo titulo="Fijar el semáforo a mano" etiqueta="Por qué" ayuda="El color deja de calcularse solo hasta que lo sueltes." onClose={() => setPide(null)}
          onConfirmar={async (motivo) => { poner(await crm.semaforo(op.id, { valor: pide.split(':')[1], motivo })); setPide(null); }} />
      )}
    </>
  );
};

export default Ficha;
