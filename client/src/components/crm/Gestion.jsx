import { useRef, useState } from 'react';
import { crm, momento, dia, nombreDe } from './crmApi';
import { Campo, Aviso } from './piezas';

const ICONO = {
  LLAMADA: 'call', WHATSAPP: 'chat', CORREO: 'mail', MENSAJE_REDES: 'forum', VISITA: 'handshake',
  COTIZACION_ENVIADA: 'request_quote', RESPUESTA_CLIENTE: 'reply', NOTA: 'sticky_note_2', CAMBIO_ETAPA: 'flag'
};
const nuevoId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// Registrar una gestión: qué se hizo, qué pasó y qué sigue. Cada gestión pide la próxima acción y su fecha.
export const GestionForm = ({ oportunidad, catalogos, onGuardada }) => {
  const vacio = { tipo: 'LLAMADA', nota: '', resultado: '', proximaAccion: '', proximoSeguimiento: '' };
  const [datos, setDatos] = useState(vacio);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const requestId = useRef(nuevoId());
  const campo = (nombre) => ({ value: datos[nombre], onChange: (e) => setDatos((d) => ({ ...d, [nombre]: e.target.value })) });
  const pideSeguimiento = ['ABIERTA', 'APROBADA'].includes(oportunidad.grupo);

  const guardar = async (e) => {
    e.preventDefault();
    if (guardando) return;
    setGuardando(true); setError('');
    try {
      const ficha = await crm.gestion(oportunidad.id, { ...datos, requestId: requestId.current });
      requestId.current = nuevoId();
      setDatos(vacio);
      onGuardada(ficha);
    } catch (fallo) { setError(fallo.message); }
    setGuardando(false);
  };

  return (
    <form onSubmit={guardar} className="ui-card space-y-3 p-4" data-testid="crm-gestion-form">
      <h4 className="ui-section-title">Registrar gestión</h4>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Campo etiqueta="Qué se hizo">
          <select {...campo('tipo')} data-testid="crm-gestion-tipo">
            {catalogos.tiposGestion.filter((t) => t.valor !== 'CAMBIO_ETAPA').map((t) => <option key={t.valor} value={t.valor}>{t.nombre}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Qué pasó"><input {...campo('resultado')} placeholder="Contestó, pidió cotización, no respondió…" data-testid="crm-gestion-resultado" /></Campo>
        <Campo etiqueta="Detalle" className="md:col-span-2"><textarea {...campo('nota')} rows={2} data-testid="crm-gestion-nota" /></Campo>
        {pideSeguimiento && <>
          <Campo etiqueta="Próxima acción"><input {...campo('proximaAccion')} placeholder="Qué sigue" data-testid="crm-gestion-proxima" /></Campo>
          <Campo etiqueta="Fecha de seguimiento"><input {...campo('proximoSeguimiento')} type="date" data-testid="crm-gestion-fecha" /></Campo>
        </>}
      </div>
      <div className="flex items-center justify-end gap-3">
        <span className="mr-auto"><Aviso>{error}</Aviso></span>
        <button type="submit" className="ui-btn ui-btn-primary" disabled={guardando} data-testid="crm-gestion-guardar">{guardando ? 'Guardando…' : 'Registrar'}</button>
      </div>
    </form>
  );
};

// Bitácora: todo lo que ha pasado con la oportunidad, lo más reciente arriba. No se borra.
export const Bitacora = ({ gestiones, catalogos }) => {
  if (!gestiones.length) return <p className="ui-table-empty">Todavía no hay gestiones. Registra la primera arriba.</p>;
  return (
    <ol className="space-y-3" data-testid="crm-bitacora">
      {gestiones.map((gestion) => (
        <li key={gestion.id} className="flex gap-3">
          <span className="material-symbols-outlined mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-[18px] text-primary" aria-hidden="true">{ICONO[gestion.tipo] || 'circle'}</span>
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold text-text-dark">
              {gestion.tipo === 'CAMBIO_ETAPA'
                ? <>Pasó de {nombreDe(catalogos.etapas, gestion.etapaAnterior)} a {nombreDe(catalogos.etapas, gestion.etapaNueva)}</>
                : nombreDe(catalogos.tiposGestion, gestion.tipo)}
              {gestion.resultado && <span className="font-normal"> · {gestion.resultado}</span>}
            </p>
            {gestion.nota && <p className="mt-0.5 whitespace-pre-wrap text-text-dark">{gestion.nota}</p>}
            {(gestion.proximaAccion || gestion.proximoSeguimiento) && (
              <p className="mt-0.5 text-text-muted">Sigue: {gestion.proximaAccion || 'seguimiento'}{gestion.proximoSeguimiento ? ` · ${dia(gestion.proximoSeguimiento)}` : ''}</p>
            )}
            <p className="mt-0.5 text-xs text-text-muted">{momento(gestion.ocurrioEn)}{gestion.autor ? ` · ${gestion.autor.nombre}` : ' · automático'}</p>
          </div>
        </li>
      ))}
    </ol>
  );
};
