import { useEffect, useState } from 'react';
import { crm, dia, dinero } from './crmApi';
import { Semaforo, Seguimiento, Aviso } from './piezas';
import Motivo from './Motivo';

const Numero = ({ etiqueta, valor, detalle, alerta }) => (
  <div className="ui-card p-4">
    <p className="ui-label">{etiqueta}</p>
    <p className={`mt-2 text-xl font-semibold tabular-nums ${alerta ? 'text-accent' : 'text-text-dark'}`}>{valor}</p>
    {detalle && <p className="mt-1 text-xs text-text-muted">{detalle}</p>}
  </div>
);

const Tarjeta = ({ oportunidad, onAbrir, onArrastrar }) => (
  <button type="button" draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', oportunidad.id); e.dataTransfer.effectAllowed = 'move'; onArrastrar(oportunidad.id); }}
    onDragEnd={() => onArrastrar(null)} onClick={() => onAbrir(oportunidad.id)} data-testid="crm-tarjeta"
    className="ui-card block w-full cursor-grab p-3 text-left transition-shadow hover:shadow-md active:cursor-grabbing">
    <span className="flex items-start justify-between gap-2">
      <span className="min-w-0 truncate text-sm font-semibold text-text-dark">{oportunidad.nombre}</span>
      <Semaforo semaforo={oportunidad.semaforo} corto />
    </span>
    <span className="mt-1 block truncate text-xs text-text-muted">{[oportunidad.tipoEvento, dia(oportunidad.fechaEvento)].filter(Boolean).join(' · ') || 'Evento por definir'}</span>
    {oportunidad.valorEstimado > 0 && <span className="mt-1 block text-xs font-semibold tabular-nums text-text-dark">{dinero(oportunidad.valorEstimado)}</span>}
    <span className="mt-2 flex items-center justify-between gap-2 text-xs">
      <span className="min-w-0 truncate text-text-muted">{oportunidad.proximaAccion || 'Sin próxima acción'}</span>
      <span className="shrink-0"><Seguimiento oportunidad={oportunidad} /></span>
    </span>
  </button>
);

// Tablero: los números de un vistazo y las oportunidades vivas por etapa. Una tarjeta se arrastra a otra etapa.
const Tablero = ({ catalogos, version, buscar, onAbrir, onCambio }) => {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [arrastrando, setArrastrando] = useState(null);
  const [sobre, setSobre] = useState(null);
  const [perdida, setPerdida] = useState(null);

  useEffect(() => { crm.tablero().then(setDatos).catch((fallo) => setError(fallo.message)); }, [version]);
  if (!datos) return error ? <Aviso>{error}</Aviso> : <p className="ui-table-empty">Cargando…</p>;

  const { numeros } = datos;
  const texto = buscar.trim().toLowerCase();
  const visibles = datos.oportunidades.filter((o) => !texto || [o.nombre, o.contacto, o.empresa, o.telefono, o.email, o.tipoEvento].some((v) => String(v || '').toLowerCase().includes(texto)));
  // Columnas: todo lo que aún pide trabajo. Lo ganado y lo cerrado se suelta en las dos casillas del final.
  const columnas = catalogos.etapas.filter((etapa) => ['ABIERTA', 'APROBADA'].includes(etapa.grupo));
  const cierres = catalogos.etapas.filter((etapa) => ['GANADO', 'PERDIDO', 'DESCARTADO'].includes(etapa.valor));

  const soltar = async (etapa) => {
    const id = arrastrando;
    setSobre(null); setArrastrando(null);
    const oportunidad = datos.oportunidades.find((o) => o.id === id);
    if (!oportunidad || oportunidad.etapa === etapa) return;
    if (etapa === 'PERDIDO') { setPerdida(oportunidad); return; }
    try { await crm.etapa(id, { etapa }); setError(''); onCambio(); } catch (fallo) { setError(fallo.message); }
  };
  const zona = (etapa) => ({
    onDragOver: (e) => { if (arrastrando) { e.preventDefault(); setSobre(etapa); } },
    onDragLeave: () => setSobre((actual) => (actual === etapa ? null : actual)),
    onDrop: (e) => { e.preventDefault(); soltar(etapa); }
  });

  return (
    <div className="space-y-5" data-testid="crm-tablero">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Numero etiqueta="Abiertas" valor={numeros.abiertas} detalle={dinero(numeros.valorAbierto) ? `${dinero(numeros.valorAbierto)} en juego` : null} />
        <Numero etiqueta="Por formalizar" valor={numeros.aprobadas} detalle="Cotización aprobada" />
        <Numero etiqueta="Ganadas" valor={numeros.ganadas} detalle={numeros.valorGanado ? dinero(numeros.valorGanado) : null} />
        <Numero etiqueta="Seguimientos vencidos" valor={numeros.seguimientos.VENCIDO} alerta={numeros.seguimientos.VENCIDO > 0} detalle={`${numeros.seguimientos.HOY} para hoy`} />
        <Numero etiqueta="En rojo" valor={numeros.porSemaforo.ROJO} alerta={numeros.porSemaforo.ROJO > 0} detalle={`${numeros.porSemaforo.VERDE} en verde, ${numeros.porSemaforo.AMARILLO} en amarillo`} />
        <Numero etiqueta="Tasa de cierre" valor={numeros.embudo.tasas.ganadas === null ? 'Sin datos' : `${Math.round(numeros.embudo.tasas.ganadas * 100)} %`} detalle={`${numeros.embudo.cantidades.ganadas} ganadas de ${numeros.total}; ${numeros.embudo.cantidades.cotizadas} cotizadas`} />
      </div>
      <Aviso>{error}</Aviso>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7">
        {columnas.map((etapa) => {
          const tarjetas = visibles.filter((o) => o.etapa === etapa.valor);
          return (
            <section key={etapa.valor} {...zona(etapa.valor)} data-testid={`crm-columna-${etapa.valor}`}
              className={`flex min-w-0 flex-col rounded-lg border p-2 transition-colors ${sobre === etapa.valor ? 'border-primary bg-blue-50' : 'border-border-color bg-zinc-50'}`}>
              <h3 className="flex items-center justify-between px-1 pb-2 text-sm font-semibold text-text-dark">
                <span>{etapa.nombre}</span><span className="tabular-nums text-text-muted">{tarjetas.length}</span>
              </h3>
              <div className="flex min-h-24 flex-col gap-2">
                {tarjetas.map((o) => <Tarjeta key={o.id} oportunidad={o} onAbrir={onAbrir} onArrastrar={setArrastrando} />)}
                {tarjetas.length === 0 && <p className="px-1 py-4 text-center text-xs text-text-muted">Nada aquí</p>}
              </div>
            </section>
          );
        })}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {cierres.map((etapa) => (
          <div key={etapa.valor} {...zona(etapa.valor)} data-testid={`crm-cierre-${etapa.valor}`}
            className={`rounded-lg border border-dashed px-4 py-3 text-sm transition-colors ${sobre === etapa.valor ? 'border-primary bg-blue-50' : 'border-border-color bg-white'}`}>
            <span className="font-semibold text-text-dark">{etapa.nombre}</span>
            <span className="ml-2 tabular-nums text-text-muted">{numeros.porEtapa[etapa.valor] || 0}</span>
            <span className="mt-0.5 block text-xs text-text-muted">Suelta aquí una tarjeta para cerrarla.</span>
          </div>
        ))}
      </div>
      {perdida && (
        <Motivo titulo={`Marcar «${perdida.nombre}» como perdida`} etiqueta="Por qué se perdió" onClose={() => setPerdida(null)}
          onConfirmar={async (motivoPerdida) => { await crm.etapa(perdida.id, { etapa: 'PERDIDO', motivoPerdida }); setPerdida(null); onCambio(); }} />
      )}
    </div>
  );
};

export default Tablero;
