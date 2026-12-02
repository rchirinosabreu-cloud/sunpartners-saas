import { useState } from 'react';
import { EVOLUCION, FORMATO, decimal, mesCorto, millonesEje, plata, siglaMes } from './textos';

const SERIE = ['var(--color-primary)', 'var(--color-accent)'];
const REJILLA = 'var(--color-border-color)';
const EJE = 'fill-text-muted text-[10px]';
const VALOR = 'fill-text-dark text-[11px] font-semibold';
const parte = (x) => `${decimal(Math.round(x * 1000) / 10)} %`;
const Punto = ({ color }) => <i className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: color }} />;

// Recuadro que acompaña al cursor con el detalle del mes o del cliente.
const Aviso = ({ aviso }) => (aviso ? (
  <div className="pointer-events-none absolute z-10 min-w-40 -translate-x-1/2 -translate-y-full rounded-lg border border-border-color bg-surface p-2 text-xs shadow-lg" style={{ left: `${aviso.x}%`, top: `${aviso.y}%` }}>
    <b className="text-text-dark">{aviso.titulo}</b>
    {aviso.filas.map(([et, valor, color]) => <div key={et} className="flex justify-between gap-3 text-text-muted"><span>{color && <Punto color={color} />}{et}</span><span className="tabular-nums text-text-dark">{valor}</span></div>)}
  </div>
) : null);

export const Leyenda = ({ nombres }) => (
  <div className="mb-1 flex flex-wrap gap-3 text-xs text-text-muted">{nombres.map((n, i) => <span key={n}><Punto color={SERIE[i]} />{n}</span>)}</div>
);

// Venta de los últimos doce meses: recurrentes abajo y nuevos arriba; los meses de arranque van atenuados.
export const VentaPorMes = ({ serie, arranque }) => {
  const [aviso, setAviso] = useState(null);
  const W = 640; const H = 260; const pl = 44; const pr = 8; const pt = 14; const pb = 34; const iw = W - pl - pr; const ih = H - pt - pb;
  const max = Math.max(...serie.map((s) => s.venta), 1); const paso = max > 80e6 ? 20e6 : 10e6; const tope = Math.ceil(max / paso) * paso;
  const ancho = iw / serie.length; const w = Math.min(30, ancho * 0.62); const base = pt + ih;
  const marcas = Array.from({ length: Math.round(tope / paso) + 1 }, (_, i) => i * paso);
  const ultimo = serie[serie.length - 1];
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Venta mensual por tipo de cliente" className="w-full">
        {marcas.map((v) => { const y = base - (ih * v) / tope; return <g key={v}><line x1={pl} x2={W - pr} y1={y} y2={y} stroke={REJILLA} /><text x={pl - 6} y={y + 3.5} textAnchor="end" className={EJE}>{v ? millonesEje(v) : '0'}</text></g>; })}
        {serie.map((s, i) => {
          const x = pl + i * ancho + (ancho - w) / 2; const h1 = (ih * s.ventaRecurrentes) / tope; const h2 = (ih * s.ventaNuevos) / tope;
          const inicial = arranque.includes(s.mes); const opacidad = inicial ? 0.45 : 1;
          return (
            <g key={s.mes}>
              {h1 > 0 && <rect x={x} y={base - h1} width={w} height={h1} fill={SERIE[0]} fillOpacity={opacidad} rx={h2 > 0 ? 0 : 3} />}
              {h2 > 0 && <rect x={x} y={base - h1 - h2 - (h1 > 0 ? 2 : 0)} width={w} height={h2} fill={SERIE[1]} fillOpacity={opacidad} rx="3" />}
              <text x={x + w / 2} y={H - pb + 15} textAnchor="middle" className={EJE}>{siglaMes(s.mes)}</text>
              {(s.mes.slice(5) === '01' || i === 0) && <text x={x + w / 2} y={H - pb + 28} textAnchor="middle" className={EJE}>{s.mes.slice(0, 4)}</text>}
              <rect x={pl + i * ancho} y={pt} width={ancho} height={ih} fill="transparent" onMouseLeave={() => setAviso(null)}
                onMouseMove={() => setAviso({ x: ((x + w / 2) / W) * 100, y: ((base - h1 - h2) / H) * 100, titulo: `${mesCorto(s.mes)}${inicial ? ' · arranque del registro' : ''}`, filas: [['Recurrentes', plata(s.ventaRecurrentes), SERIE[0]], [`Nuevos (${s.nuevos})`, plata(s.ventaNuevos), SERIE[1]], [`Total · ${s.eventos} eventos`, plata(s.venta)]] })} />
            </g>
          );
        })}
        <text x={pl + (serie.length - 1) * ancho + ancho / 2} y={base - (ih * ultimo.venta) / tope - 6} textAnchor="middle" className={VALOR}>{millonesEje(ultimo.venta)}</text>
      </svg>
      <Aviso aviso={aviso} />
    </div>
  );
};

// Barras horizontales de participación: cada una sobre el total, la mayor ocupa todo el ancho.
export const Participacion = ({ items, total, etiqueta = 'Participación por cliente', alto = 24, margen = 200, largo = 26 }) => {
  const [aviso, setAviso] = useState(null);
  if (!items.length) return <p className="text-xs text-text-muted">No hay registros que mostrar.</p>;
  const W = 640; const pr = 56; const H = items.length * alto + 6; const iw = W - margen - pr;
  const mayor = Math.max(...items.map((x) => x.v / total));
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={etiqueta} className="w-full">
        {items.map((x, i) => {
          const y = i * alto + 3; const p = x.v / total; const w = Math.max(2, (iw * p) / mayor);
          return (
            <g key={x.nombre}>
              <text x={margen - 8} y={y + 14} textAnchor="end" className="fill-text-dark text-[11px]">{x.nombre.length > largo ? `${x.nombre.slice(0, largo - 1)}…` : x.nombre}</text>
              <rect x={margen} y={y} width={w} height={alto - 6} rx="3" fill={SERIE[0]} />
              <text x={margen + w + 6} y={y + 13.5} className={VALOR}>{parte(p)}</text>
              <rect x="0" y={y - 2} width={W} height={alto} fill="transparent" onMouseLeave={() => setAviso(null)}
                onMouseMove={() => setAviso({ x: ((margen + w / 2) / W) * 100, y: (y / H) * 100, titulo: x.nombre, filas: [['Valor', plata(x.v)], ['Participación', parte(p)]] })} />
            </g>
          );
        })}
      </svg>
      <Aviso aviso={aviso} />
    </div>
  );
};

// Un gráfico pequeño por indicador, cada uno con su escala. El tramo de arranque va punteado.
const Mini = ({ indicador, serie, arranque, P }) => {
  const [activo, setActivo] = useState(null);
  const f = FORMATO[indicador.f];
  const W = 300; const H = 96; const pl = 6; const pr = 10; const pt = 8; const pb = 16; const iw = W - pl - pr; const ih = H - pt - pb;
  const max = indicador.max || Math.max(...serie.flatMap((s) => indicador.k.map((k) => s[k]))) * 1.1 || 1;
  const X = (i) => pl + (iw * i) / (serie.length - 1); const Y = (v) => pt + ih - (ih * Math.min(v, max)) / max;
  const trazo = (puntos) => puntos.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join('');
  const firme = Math.max(0, serie.findIndex((s) => !arranque.includes(s.mes)));
  const ultimo = serie[serie.length - 1]; const previo = serie[serie.length - 2];
  const mover = (ev) => { const r = ev.currentTarget.getBoundingClientRect(); const x = ((ev.clientX - r.left) / r.width) * W; setActivo(Math.max(0, Math.min(serie.length - 1, Math.round(((x - pl) / iw) * (serie.length - 1))))); };
  const s = activo === null ? null : serie[activo];
  return (
    <div className="ui-card p-3">
      <h4 className="text-xs font-semibold text-text-dark">{indicador.t}</h4>
      <div className="text-lg font-semibold tabular-nums text-text-dark">{f(ultimo[indicador.k[0]])}<span className="ml-2 text-xs font-normal text-text-muted">{P.mc} · {P.ac} {f(previo[indicador.k[0]])}</span></div>
      {indicador.n && <Leyenda nombres={indicador.n} />}
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${indicador.t} por mes`} className="w-full" onMouseMove={mover} onMouseLeave={() => setActivo(null)}>
          {[0, 0.5, 1].map((p) => <line key={p} x1={pl} x2={W - pr} y1={pt + ih * p} y2={pt + ih * p} stroke={REJILLA} />)}
          {indicador.k.map((k, j) => {
            const puntos = serie.map((m, i) => [X(i), Y(m[k])]); const fin = puntos[puntos.length - 1];
            return (
              <g key={k}>
                <path d={trazo(puntos.slice(0, firme + 1))} fill="none" stroke={SERIE[j]} strokeWidth="2" strokeDasharray="3 3" strokeOpacity="0.6" />
                <path d={trazo(puntos.slice(firme))} fill="none" stroke={SERIE[j]} strokeWidth="2" strokeLinejoin="round" />
                <circle cx={fin[0]} cy={fin[1]} r="4" fill={SERIE[j]} stroke="var(--color-surface)" strokeWidth="2" />
              </g>
            );
          })}
          {[0, 3, 6, 9, 11].map((i) => <text key={i} x={X(i)} y={H - 3} textAnchor={i === 0 ? 'start' : i === 11 ? 'end' : 'middle'} className={EJE}>{siglaMes(serie[i].mes)}</text>)}
          {s && <line x1={X(activo)} x2={X(activo)} y1={pt} y2={pt + ih} stroke="var(--color-text-muted)" />}
        </svg>
        {s && <Aviso aviso={{ x: (X(activo) / W) * 100, y: 0, titulo: `${mesCorto(s.mes)}${arranque.includes(s.mes) ? ' · arranque' : ''}`, filas: indicador.k.map((k, j) => [indicador.n ? indicador.n[j] : indicador.t, f(s[k]), indicador.n ? SERIE[j] : null]) }} />}
      </div>
    </div>
  );
};

export const Evolucion = ({ serie, arranque, P }) => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{EVOLUCION.map((ind) => <Mini key={ind.t} indicador={ind} serie={serie} arranque={arranque} P={P} />)}</div>
);
