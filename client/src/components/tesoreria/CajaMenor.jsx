import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { confirmDialog } from '../ui/ConfirmDialog';
import { dinero, fechaCorta } from './formato';
import { SiRegistra, SiAnula } from './permisos';

// Caja menor como la pestaña de Qoda: ciclo en curso, solicitud de reembolso e historial con hallazgos.
const api = '/api/tesoreria/caja-menor';
const enviar = (ruta, cuerpo) => axios.post(`${api}${ruta}`, cuerpo || {}, { withCredentials: true }).then((r) => r.data);
const motivo = (fallo) => fallo.response?.data?.error || 'No se pudo guardar.';
const dias = (n) => `${n} ${n === 1 ? 'día' : 'días'}`;
// El saldo que la persona lee en Nequi: acepta puntos de miles y coma o punto decimal.
const numeroDeclarado = (v) => {
  if (String(v || '').trim() === '') return null;
  const t = String(v).replace(/[^\d,.-]/g, '');
  const m = t.match(/[.,](\d{1,2})$/);
  const n = parseFloat(`${(m ? t.slice(0, m.index) : t).replace(/[.,]/g, '')}${m ? `.${m[1]}` : ''}`);
  return Number.isFinite(n) ? n : null;
};

const Tarjeta = ({ titulo, children }) => <section className="ui-card mb-4 p-4"><h3 className="mb-1 font-semibold text-text-dark">{titulo}</h3>{children}</section>;
const Sub = ({ children }) => <p className="mb-3 text-xs text-text-muted">{children}</p>;
const Pastilla = ({ tono, children }) => <span className={`ui-badge ${tono === 'ok' ? 'ui-badge-ok' : tono === 'warn' ? 'ui-badge-warn' : tono === 'bad' ? 'ui-badge-bad' : 'ui-badge-off'}`}>{children}</span>;
const Cifra = ({ titulo, valor, nota, alerta }) => (
  <div className={`ui-card p-3 ${alerta ? 'border-brand-alert' : ''}`}><p className="ui-label">{titulo}</p><p className="mt-1 text-lg font-semibold tabular-nums text-text-dark">{valor}</p>{nota && <p className="text-xs text-text-muted">{nota}</p>}</div>
);

const TablaEgresos = ({ egresos }) => {
  if (!egresos.length) return <Sub>Sin egresos.</Sub>;
  const conTipo = egresos.some((f) => f.tipoGasto);
  return (
    <div className="ui-table-wrap">
      <table className="ui-table ui-table-dense">
        <thead><tr><th className="ui-cell-num">No.</th><th>Fecha</th><th>Beneficiario</th><th>Concepto / evento</th>{conTipo && <th>Tipo</th>}<th>Soporte</th><th className="ui-cell-num">Valor</th></tr></thead>
        <tbody>
          {egresos.map((f, i) => (
            <tr key={f.docId}>
              <td className="ui-cell-num">{i + 1}</td><td className="whitespace-nowrap">{fechaCorta(f.fecha)}</td><td>{f.tercero}</td>
              <td>{f.concepto}{f.evento && <span className="block text-text-muted">{f.evento}</span>}</td>
              {conTipo && <td>{f.tipoGasto || '—'}</td>}<td className="whitespace-nowrap">{f.documento}</td><td className="ui-cell-num">{dinero(f.valor)}</td>
            </tr>
          ))}
          <tr><td colSpan={conTipo ? 6 : 5} className="ui-cell-strong">Total</td><td className="ui-cell-num ui-cell-strong">{dinero(egresos.reduce((s, f) => s + f.valor, 0))}</td></tr>
        </tbody>
      </table>
    </div>
  );
};

const Desglose = ({ grupo }) => {
  if (!grupo.egresos.length) return null;
  const lista = (titulo, filas) => filas.length > 0 && (
    <div className="min-w-0 flex-1"><h4 className="mb-1 text-xs font-semibold text-text-dark">{titulo}</h4>
      {filas.map((x) => <p key={x.nombre} className="flex justify-between gap-3 border-b border-border-color py-1 text-xs"><span>{x.nombre}</span><span className="tabular-nums">{dinero(x.valor)}</span></p>)}
    </div>
  );
  return <div className="mb-3 flex flex-wrap gap-6">{lista('Por tipo de la política', grupo.porTipo)}{lista(`Por beneficiario${grupo.porTipo.length ? ' (sin tipificar)' : ''}`, grupo.porBeneficiario)}</div>;
};

// La identidad del fondo: billetera más lo que salió y falta reponer debe dar el fondo autorizado.
const Ecuacion = ({ a }) => {
  const fila = (titulo, valor, fuerte) => <p className={`flex justify-between gap-6 py-0.5 text-sm ${fuerte ? 'font-semibold' : ''}`}><span>{titulo}</span><span className="tabular-nums">{dinero(valor)}</span></p>;
  return (
    <div className="max-w-lg" data-testid="cm-ecuacion">
      {fila('Saldo en la billetera (libros)', a.billetera)}{fila('+ Egresos pendientes de solicitar', a.pendienteValor)}{fila('+ Egresos en solicitudes sin traslado', a.enSolicitudValor)}{fila('+ Anticipos por legalizar', a.anticiposValor)}
      <div className="my-1 border-t border-border-color" />
      {fila('Total controlado', a.totalControlado, true)}{fila('Fondo autorizado', a.fondoAutorizado)}{fila('Diferencia', a.diferencia, true)}
      {Math.abs(a.diferencia) > 0.01 && (
        <>
          <div className="my-1 border-t border-border-color" /><p className="text-sm font-semibold">La diferencia se explica así:</p>
          {a.componentes.map((c) => <div key={`${c.nombre}${c.clave}`}>{fila(`${c.n ? `H${c.n} · ` : ''}${c.nombre}${c.n ? (c.aclarado ? ' · aclarado' : ' · SIN ACLARAR') : ''}`, c.monto)}</div>)}
        </>
      )}
    </div>
  );
};

const Franja = ({ tono, titulo, children, pie }) => (
  <div className={`mb-3 rounded-lg border p-3 ${tono === 'vencido' ? 'border-brand-alert bg-brand-alert/10' : tono === 'proximo' ? 'border-accent bg-accent/10' : 'border-border-color bg-background-light'}`}>
    <p className={`font-semibold ${tono === 'vencido' ? 'text-brand-alert' : 'text-text-dark'}`}>{titulo}</p><p className="mt-1 text-sm text-text-dark">{children}</p>{pie && <p className="mt-1 text-xs text-text-muted">{pie}</p>}
  </div>
);
const Enlace = ({ onClick, children }) => <button type="button" className="font-semibold text-primary underline" onClick={onClick}>{children}</button>;

const Ciclo = ({ a, irSolicitud, irHistorial }) => {
  const r = a.reloj;
  const tono = r ? (r.dias > 0 ? 'vencido' : r.dias >= -r.margen ? 'proximo' : 'aldia') : null;
  const titulo = r ? (r.dias > 0 ? `Reembolso vencido hace ${dias(r.dias)}` : r.dias >= -r.margen ? (r.dias === 0 ? 'El reembolso vence hoy' : `El reembolso vence en ${dias(-r.dias)}`) : 'Reembolso al día') : '';
  return (
    <div data-testid="cm-tab-ciclo">
      {a.enSolicitud.map((s) => (
        <Franja key={s.id} tono="aldia" titulo={`Solicitud ${s.numero} esperando el traslado`} pie={<>Se apaga al enlazar el traslado · <Enlace onClick={() => irSolicitud(s.id)}>Ver solicitud</Enlace></>}>
          Se preparó el {fechaCorta(s.fecha)} por <b>{dinero(s.valor)}</b>. Cuando la gerencia la firme, registra el traslado de Bancolombia a Nequi Corporativo (Tesorería → Nuevo documento → TR) y enlázalo a la solicitud.
        </Franja>
      ))}
      {a.sinEnlazar.length > 0 && <Franja tono="proximo" titulo={`${a.sinEnlazar.length} traslado(s) al fondo sin enlazar a una solicitud`} pie="Se apaga al enlazarlo desde la solicitud que cubre.">{a.sinEnlazar.map((f) => `${fechaCorta(f.fecha)} por ${dinero(f.valor)}`).join(' · ')}. Sin el enlace no se sabe qué egresos repuso.</Franja>}
      {!r && a.enSolicitud.length === 0 && <Franja tono="neutro" titulo="Nada pendiente de reembolso">Todos los egresos soportados del fondo ya están en una solicitud o fueron repuestos.</Franja>}
      {r && (
        <Franja tono={tono} titulo={titulo} pie={<>Se apaga al preparar la solicitud de reembolso · <Enlace onClick={() => irSolicitud('borrador')}>Preparar solicitud</Enlace></>}>
          {a.pendientes.egresos.length} egreso(s) por <b>{dinero(a.pendienteValor)}</b> esperan reembolso ({(r.pct * 100).toFixed(1).replace('.', ',')} % del fondo). El plazo corre desde el {fechaCorta(r.desde)} y la política pide solicitarlo el <b>{fechaCorta(r.vence)}</b>, por {r.motivo} (numeral 8).
        </Franja>
      )}
      {a.sinAclarar > 0 && (
        <p className="ui-card mb-3 flex items-center gap-2 p-2.5 text-sm"><Pastilla tono="bad">{a.sinAclarar}</Pastilla><span><b>Hallazgos de ciclos anteriores sin aclarar.</b> No dependen del ciclo en curso: se apagan aclarándolos.</span><Enlace onClick={irHistorial}>Revisar</Enlace></p>
      )}
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Cifra titulo="Fondo autorizado" valor={dinero(a.fondoAutorizado)} />
        <Cifra titulo="En la billetera" valor={dinero(a.billetera)} nota={`saldo en libros de ${a.cuenta.codigo}`} />
        <Cifra titulo="Pendiente de reembolso" valor={dinero(a.pendienteValor)} nota={`${a.pendientes.egresos.length} egreso(s)`} />
        {a.enSolicitudValor > 0.01 && <Cifra titulo="En solicitud, sin traslado" valor={dinero(a.enSolicitudValor)} />}
        {a.anticiposValor > 0.01 && <Cifra alerta titulo="Anticipos por legalizar" valor={dinero(a.anticiposValor)} nota="no se reponen hasta su factura" />}
      </div>
      <Tarjeta titulo="Qué se va a reembolsar">
        {a.pendientes.egresos.length === 0 ? <Sub>No hay egresos pendientes. Los que se registren contra la caja menor aparecen acá hasta que entren en una solicitud.</Sub> : (
          <>
            <Sub>Egresos soportados que todavía no están en ninguna solicitud. La próxima solicitud los incluye <b>todos</b>: no se puede dejar uno por fuera ni pedirlo dos veces.</Sub>
            <Desglose grupo={a.pendientes} /><TablaEgresos egresos={a.pendientes.egresos} />
            <SiRegistra><button type="button" className="ui-btn ui-btn-primary mt-3" data-testid="cm-pedir" onClick={() => irSolicitud('borrador')}>Preparar solicitud de reembolso</button></SiRegistra>
          </>
        )}
      </Tarjeta>
      {a.anticipos.length > 0 && <Tarjeta titulo="Anticipos por legalizar"><Sub>Ya salieron del fondo pero no se reponen hasta que llegue su factura (numeral 7). Mientras tanto la billetera tiene menos de lo que parece.</Sub><TablaEgresos egresos={a.anticipos} /></Tarjeta>}
    </div>
  );
};

// El papel que firma la gerencia: relación de egresos, resumen, arqueo e integridad del fondo.
const Documento = ({ a, d }) => {
  const dif = d.saldoDeclarado !== null && d.saldoLibros !== null ? Math.round((d.saldoDeclarado - d.saldoLibros) * 100) / 100 : null;
  const abiertos = a.hallazgos.filter((h) => !h.aclarado);
  const par = (titulo, valor, fuerte) => <p className={`flex justify-between gap-6 py-0.5 text-sm ${fuerte ? 'font-semibold' : ''}`}><span>{titulo}</span><span className="tabular-nums">{valor}</span></p>;
  const seccion = (titulo) => <h4 className="mb-1 mt-4 border-b border-border-color pb-1 text-xs font-semibold uppercase tracking-wide text-text-dark">{titulo}</h4>;
  return (
    <div className="ui-card max-w-3xl p-6 print:border-0 print:shadow-none" data-testid="cm-documento">
      <div className="flex justify-between gap-4 border-b-2 border-text-dark pb-3">
        <div>
          <h3 className="text-lg font-semibold text-text-dark">Solicitud de reembolso de caja menor</h3>
          <p className="text-sm">Sun Partners Global Logistic S.A.S. · {a.politica.politica}</p>
          {d.borrador && <span className="mt-1 inline-block border-2 border-accent px-2 py-0.5 text-xs font-bold tracking-wide text-accent">BORRADOR · SIN GUARDAR</span>}
          {d.estado === 'anulada' && <span className="mt-1 inline-block border-2 border-brand-alert px-2 py-0.5 text-xs font-bold tracking-wide text-brand-alert">ANULADA</span>}
        </div>
        <div className="text-right text-sm"><p className="text-base font-bold">{d.numero || 'Sin número'}</p><p>Fecha: {fechaCorta(d.fecha)}</p></div>
      </div>
      <dl className="mt-3 grid grid-cols-[6rem_1fr] gap-x-3 text-sm">
        <dt className="font-semibold">Fondo</dt><dd>Cuenta {a.cuenta.codigo} · {a.cuenta.nombre} · autorizado {dinero(a.fondoAutorizado)}</dd>
        <dt className="font-semibold">Periodo</dt><dd>Egresos del {fechaCorta(d.desde)} al {fechaCorta(d.hasta)} ({d.nEgresos} egresos)</dd>
        <dt className="font-semibold">Responsable</dt><dd>{d.responsable || '—'}</dd>
      </dl>
      <p className="mt-3 text-xl font-bold text-text-dark">Valor solicitado: {dinero(d.valor)}</p>
      {d.faltantes > 0 && <p className="mt-2 text-sm text-brand-alert"><b>Atención:</b> {d.faltantes} egreso(s) de esta solicitud ya no están vigentes en el fondo (se anularon o se editaron a otra cuenta después de prepararla).</p>}
      {seccion('1 · Relación de egresos (Anexo 1)')}<TablaEgresos egresos={d.grupo.egresos} />
      {seccion('2 · Resumen')}<Desglose grupo={d.grupo} />
      {seccion('3 · Arqueo (Anexo 2)')}
      <div className="max-w-lg">
        {par('Efectivo físico', dinero(0))}{par(`Saldo en libros de la billetera al ${fechaCorta(d.fecha)}`, d.saldoLibros === null ? '—' : dinero(d.saldoLibros))}{par('Saldo declarado en la aplicación de Nequi', d.saldoDeclarado === null ? '—' : dinero(d.saldoDeclarado))}
        <div className="my-1 border-t border-border-color" />{par('Diferencia (declarado − libros)', dif === null ? '—' : dinero(dif), true)}
      </div>
      <p className="mt-1 text-xs text-text-muted">Nequi no entrega extracto: el saldo lo declara el responsable mirando la aplicación.</p>
      {!d.cerrada && (
        <>
          {seccion(`4 · Integridad del fondo al ${fechaCorta(a.hoy)} (numeral 9)`)}<Ecuacion a={a} />
          {abiertos.length > 0 && <><p className="mt-2 text-sm font-semibold">Hallazgos sin aclarar que la gerencia debe conocer antes de autorizar:</p><ul className="ml-5 list-disc text-sm">{abiertos.map((x) => <li key={x.clave}>H{x.n} · {x.texto}</li>)}</ul></>}
        </>
      )}
      {d.cerrada && d.traslado && <>{seccion('4 · Traslado')}<p className="text-sm">Repuesto el {fechaCorta(d.traslado.fecha)} por {dinero(d.traslado.monto)}{Math.abs(d.traslado.monto - d.valor) > 0.01 ? <> — <b>distinto de lo solicitado en {dinero(d.traslado.monto - d.valor)}</b></> : ' — igual a lo solicitado'}.</p></>}
      {seccion('Observaciones')}<div className="min-h-12 whitespace-pre-wrap text-sm">{d.observacion || ''}</div>
      <div className="mt-10 grid grid-cols-3 gap-6 text-center text-xs">{['Preparó · Responsable de caja menor', 'Revisó · Coordinación administrativa y financiera', 'Aprobó · Gerencia'].map((f) => <p key={f} className="border-t border-text-dark pt-1">{f}</p>)}</div>
      <p className="mt-4 text-xs text-text-muted">Generado por EventSuite el {fechaCorta(a.hoy)}. Sólo se reembolsan egresos ejecutados y soportados (numeral 8); los anticipos se reponen al legalizarse.</p>
    </div>
  );
};

const Solicitud = ({ a, elegida, elegir, recargar }) => {
  const [f, setF] = useState({ decl: '', resp: '', obs: '' });
  const [estado, setEstado] = useState({});
  const hay = a.pendientes.egresos.length > 0;
  const preparada = a.solicitudes.find((s) => s.estado === 'preparada');
  let sel = elegida;
  if (sel === 'borrador' && !hay) sel = null;
  if (sel && sel !== 'borrador' && !a.solicitudes.some((s) => s.id === sel)) sel = null;
  if (!sel) sel = preparada ? preparada.id : hay ? 'borrador' : a.solicitudes[0]?.id || null;
  const hacer = async (fn, aviso) => { setEstado({}); try { const r = await fn(); await recargar(); setEstado({ aviso: typeof aviso === 'function' ? aviso(r) : aviso }); return r; } catch (fallo) { setEstado({ error: motivo(fallo) }); return null; } };
  const chips = (a.solicitudes.length > 0 || hay) && (
    <div className="mb-3 flex flex-wrap gap-2 print:hidden">
      {hay && <button type="button" data-testid="cm-sol-borrador" onClick={() => elegir('borrador')} className={`rounded-lg border px-3 py-1.5 text-left text-sm font-semibold ${sel === 'borrador' ? 'border-primary bg-background-light' : 'border-border-color bg-surface'}`}>Nueva solicitud<span className="block text-xs font-normal text-text-muted">borrador · {dinero(a.pendienteValor)}</span></button>}
      {a.solicitudes.map((s) => <button key={s.id} type="button" onClick={() => elegir(s.id)} className={`rounded-lg border px-3 py-1.5 text-left text-sm font-semibold ${sel === s.id ? 'border-primary bg-background-light' : 'border-border-color bg-surface'}`}>{s.numero}<span className="block text-xs font-normal text-text-muted">{fechaCorta(s.fecha)} · {dinero(s.valor)} · {s.estado}</span></button>)}
    </div>
  );
  const mensaje = (estado.error || estado.aviso) && <p className={`self-center text-sm ${estado.error ? 'font-semibold text-brand-alert' : 'text-text-muted'}`} role="status">{estado.error || estado.aviso}</p>;
  if (!sel) return <>{chips}<Tarjeta titulo="Sin solicitudes"><Sub>No hay egresos pendientes ni solicitudes guardadas. Cuando se registren gastos contra la caja menor, acá se arma la solicitud para la gerencia.</Sub></Tarjeta></>;

  if (sel === 'borrador') {
    const decl = numeroDeclarado(f.decl);
    const dif = decl === null ? null : Math.round((decl - a.billetera) * 100) / 100;
    const doc = { borrador: true, numero: a.siguienteNumero, fecha: a.hoy, desde: a.reloj ? a.reloj.desde : a.pendientes.egresos.map((e) => e.fecha).sort()[0], hasta: a.hoy, nEgresos: a.pendientes.egresos.length, grupo: a.pendientes, valor: a.pendienteValor, saldoLibros: a.billetera, saldoDeclarado: decl, responsable: f.resp, observacion: f.obs, cerrada: false };
    const guardar = async () => {
      const r = await hacer(() => enviar('/solicitudes', { saldoDeclarado: decl, responsable: f.resp, observacion: f.obs }), (x) => `Solicitud ${x.numeroTexto} guardada`);
      if (r) { setF({ ...f, decl: '', obs: '' }); elegir(r.id); }
    };
    return (
      <div data-testid="cm-tab-solicitud">
        {chips}
        <div className="print:hidden">
          <Tarjeta titulo="Preparar la solicitud">
            <Sub>Al guardar, los {a.pendientes.egresos.length} egresos quedan amarrados a esta solicitud y el plazo del ciclo se reinicia. Imprímela, que la firmen, y cuando el traslado se registre enlázalo acá.</Sub>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
              <div><label className="ui-field-label" htmlFor="cm-decl">Saldo que muestra Nequi hoy</label><input id="cm-decl" className="ui-input" inputMode="numeric" placeholder="Ej. 190.310" value={f.decl} onChange={(e) => setF({ ...f, decl: e.target.value })} /></div>
              <div><label className="ui-field-label" htmlFor="cm-resp">Responsable del fondo</label><input id="cm-resp" className="ui-input" value={f.resp} onChange={(e) => setF({ ...f, resp: e.target.value })} /></div>
            </div>
            <div className="mt-3"><label className="ui-field-label" htmlFor="cm-obs">Observaciones{dif ? ` — obligatorias: hay diferencia de ${dinero(dif)}` : ''}</label><textarea id="cm-obs" className="ui-input" rows="2" style={{ height: 'auto', padding: 10 }} value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} /></div>
            {dif ? <p className="mt-3 rounded-lg border border-brand-alert bg-brand-alert/10 p-3 text-sm">El saldo declarado difiere del de libros en <b>{dinero(dif)}</b>. El numeral 9 pide explicarlo antes de cerrar el arqueo.</p> : null}
            <div className="mt-3 flex flex-wrap gap-2"><SiRegistra><button type="button" className="ui-btn ui-btn-primary" data-testid="cm-guardar-sol" onClick={guardar}>Guardar solicitud {doc.numero}</button></SiRegistra><button type="button" className="ui-btn ui-btn-secondary" onClick={() => window.print()}>Imprimir / PDF</button>{mensaje}</div>
          </Tarjeta>
        </div>
        <Documento a={a} d={doc} />
      </div>
    );
  }

  const s = a.solicitudes.find((x) => x.id === sel);
  const doc = { numero: s.numero, fecha: s.fecha, desde: s.desde, hasta: s.hasta, nEgresos: s.nEgresos, grupo: s, faltantes: s.faltantes, valor: s.valor, saldoLibros: s.saldoLibros ?? null, saldoDeclarado: s.saldoDeclarado ?? null, responsable: s.responsable, observacion: s.observacion, estado: s.estado, cerrada: s.estado !== 'preparada', traslado: s.traslado };
  const anular = async () => { if (await confirmDialog({ title: 'Anular solicitud', message: '¿Anular esta solicitud? Sus egresos vuelven a quedar pendientes de reembolso.', confirmLabel: 'Anular solicitud', danger: true })) hacer(() => enviar(`/solicitudes/${s.id}/anular`), 'Solicitud anulada'); };
  return (
    <div data-testid="cm-tab-solicitud">
      {chips}
      <div className="mb-3 flex flex-wrap gap-2 print:hidden"><button type="button" className="ui-btn ui-btn-secondary" onClick={() => window.print()}>Imprimir / PDF</button>{s.estado === 'preparada' && <SiAnula><button type="button" className="ui-btn ui-btn-secondary" onClick={anular}>Anular solicitud</button></SiAnula>}{mensaje}</div>
      {s.estado === 'preparada' && (
        <div className="print:hidden">
          <Tarjeta titulo="Enlazar el traslado">
            {s.candidatos.length === 0 ? <Sub>Todavía no hay un traslado a {a.cuenta.codigo} posterior al {fechaCorta(s.fecha)} sin enlazar. Registralo en Tesorería → Nuevo documento → TR (de Bancolombia a Nequi Corporativo) y vuelve acá.</Sub> : (
              <>
                <Sub>Elige el traslado que repuso esta solicitud. Si el monto no coincide, el enlace se guarda igual y la diferencia queda como hallazgo.</Sub>
                <div className="ui-table-wrap"><table className="ui-table ui-table-dense">
                  <thead><tr><th>Fecha</th><th>Documento</th><th className="ui-cell-num">Monto</th><th></th><th></th></tr></thead>
                  <tbody>{s.candidatos.map((c) => (
                    <tr key={c.docId}><td>{fechaCorta(c.fecha)}</td><td>{c.documento} · {c.concepto}</td><td className="ui-cell-num">{dinero(c.monto)}</td>
                      <td>{Math.abs(c.monto - s.valor) <= 0.01 ? <Pastilla tono="ok">igual a lo solicitado</Pastilla> : <Pastilla tono="warn">difiere en {dinero(c.monto - s.valor)}</Pastilla>}</td>
                      <td><SiRegistra><button type="button" className="ui-btn ui-btn-secondary" onClick={() => hacer(() => enviar(`/solicitudes/${s.id}/enlazar`, { trasladoId: c.docId }), 'Traslado enlazado')}>Enlazar</button></SiRegistra></td></tr>
                  ))}</tbody>
                </table></div>
              </>
            )}
          </Tarjeta>
        </div>
      )}
      <Documento a={a} d={doc} />
    </div>
  );
};

const Hallazgo = ({ x, recargar }) => {
  const [abierto, setAbierto] = useState(false);
  const [f, setF] = useState({ nota: '', responsable: '' });
  const [error, setError] = useState('');
  const [recien, setRecien] = useState(false);
  const guardar = async () => {
    if (!f.nota.trim()) { setError('Falta escribir la aclaración.'); return; }
    if (!f.responsable.trim()) { setError('Falta indicar quién aclara.'); return; }
    try { await enviar('/aclaraciones', { clave: x.clave, nota: f.nota, responsable: f.responsable }); setError(''); setAbierto(false); setF({ ...f, nota: '' }); setRecien(true); await recargar(); } catch (fallo) { setError(motivo(fallo)); }
  };
  return (
    <div className={`mb-2 rounded-lg border p-3 ${x.aclarado ? 'border-border-color' : 'border-accent'}`} data-testid="cm-hallazgo">
      <div className="flex flex-wrap items-center gap-2 text-sm"><b>H{x.n} · {x.tipo}</b>{recien && <Pastilla tono="ok">Aclaración guardada</Pastilla>}{x.aclarado && <span className="text-xs font-semibold text-primary">✓ aclarado</span>}<span className="ml-auto">{x.monto !== null ? <b className="tabular-nums">{dinero(x.monto)}</b> : <Pastilla>sin efecto en el saldo</Pastilla>}</span></div>
      <p className="mt-1 text-sm">{x.texto}</p><p className="mt-1 text-sm italic text-text-muted">{x.pregunta}</p>
      {x.aclaraciones.map((c, i) => <p key={`${c.fecha}${i}`} className="mt-1 rounded bg-background-light p-2 text-sm"><b>Aclarado</b> por {c.responsable} el {fechaCorta(c.fecha)}: {c.nota}</p>)}
      {abierto ? (
        <div className="mt-2 space-y-2">
          <div><label className="ui-field-label">Aclaración</label><textarea className="ui-input" rows="2" style={{ height: 'auto', padding: 10 }} placeholder="Qué pasó, según quién lo registró" value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} /></div>
          <div className="max-w-xs"><label className="ui-field-label">Quién aclara</label><input className="ui-input" value={f.responsable} onChange={(e) => setF({ ...f, responsable: e.target.value })} /></div>
          <div className="flex flex-wrap gap-2"><button type="button" className="ui-btn ui-btn-primary" onClick={guardar}>Guardar aclaración</button><button type="button" className="ui-btn ui-btn-secondary" onClick={() => setAbierto(false)}>Cancelar</button>{error && <span role="alert" className="self-center text-sm font-semibold text-brand-alert">{error}</span>}</div>
        </div>
      ) : <SiRegistra><button type="button" className="ui-btn ui-btn-secondary mt-2" onClick={() => setAbierto(true)}>{x.aclarado ? 'Agregar aclaración' : 'Aclarar'}</button></SiRegistra>}
    </div>
  );
};

const Historial = ({ a, recargar }) => {
  const [abiertos, setAbiertos] = useState({});
  const monetarios = a.hallazgos.filter((x) => x.monto !== null);
  const aclaradosMonetarios = monetarios.filter((x) => x.aclarado).length;
  const sinAclarar = a.hallazgos.filter((x) => !x.aclarado);
  const aclarados = a.hallazgos.filter((x) => x.aclarado);
  return (
    <div data-testid="cm-tab-historial">
      <Tarjeta titulo="Reembolsos">
        <Sub>Cada traslado que repuso el fondo. Toca una fila para ver sus egresos. Los que salen de una solicitud muestran exactamente lo que cubrieron. Los anteriores a las solicitudes <b>no tienen composición conocida</b>: se repusieron contra la lista en papel y los egresos se registraron después, así que se muestran los egresos fechados en su periodo sólo como referencia, y el descuadre de todo ese tramo va en un único hallazgo.</Sub>
        {a.reembolsos.length === 0 ? <Sub>Todavía no hay reembolsos.</Sub> : (
          <div className="ui-table-wrap"><table className="ui-table ui-table-dense">
            <thead><tr><th>No.</th><th>Traslado</th><th>Origen</th><th className="ui-cell-num">Egresos</th><th className="ui-cell-num">Cubierto</th><th className="ui-cell-num">Trasladado</th><th className="ui-cell-num">Diferencia</th><th>Oportunidad</th></tr></thead>
            <tbody>{a.reembolsos.flatMap((r) => [
              <tr key={r.n} className="cursor-pointer" onClick={() => setAbiertos({ ...abiertos, [r.n]: !abiertos[r.n] })} data-testid="cm-reembolso">
                <td>{abiertos[r.n] ? '▾ ' : '▸ '}{r.n}</td><td>{fechaCorta(r.fecha)}</td><td>{r.origen === 'solicitud' ? `Solicitud ${r.solicitud}` : <Pastilla>sin solicitud</Pastilla>}</td>
                <td className="ui-cell-num">{r.origen === 'solicitud' ? r.egresos.length : '—'}</td><td className="ui-cell-num">{r.origen === 'solicitud' ? dinero(r.cubierto) : <span title="No se sabe qué egresos cubrió">no se sabe</span>}</td>
                <td className="ui-cell-num">{dinero(r.monto)}</td><td className="ui-cell-num">{r.origen === 'solicitud' && Math.abs(r.diferencia) > 0.01 ? <Pastilla tono="bad">{dinero(r.diferencia)}</Pastilla> : '—'}</td>
                <td>{r.diasTarde > 0 ? <Pastilla tono="warn">{dias(r.diasTarde)} tarde</Pastilla> : <Pastilla tono="ok">a tiempo</Pastilla>}</td>
              </tr>,
              abiertos[r.n] && (
                <tr key={`${r.n}-detalle`}><td colSpan="8" className="bg-background-light">
                  <p className="text-sm">Periodo desde el {fechaCorta(r.desde)} · la política lo exigía el {fechaCorta(r.vence || r.fecha)}{r.motivo ? ` (${r.motivo})` : ''}</p>
                  {r.origen === 'fecha' && <p className="my-2 text-xs text-text-muted">Referencia: egresos <b>fechados</b> en este periodo ({dinero(r.referencia)}). No es lo que cubrió el traslado de {dinero(r.monto)}: esa composición no quedó registrada.</p>}
                  <Desglose grupo={r} /><TablaEgresos egresos={r.egresos} />
                </td></tr>
              )
            ])}</tbody>
          </table></div>
        )}
      </Tarjeta>
      <Tarjeta titulo="Integridad del fondo">
        <Sub>Lo que hay en la billetera más lo que salió y falta reponer debe dar el fondo autorizado (numeral 9). Cuando no da, la diferencia se explica con los hallazgos de abajo, peso a peso.</Sub>
        <Ecuacion a={a} />
        {monetarios.length > 0 && (aclaradosMonetarios === monetarios.length
          ? <p className="mt-3 rounded-lg bg-background-light p-3 text-sm"><b>Diferencia aclarada.</b> Los {monetarios.length} hallazgos que la explican tienen su aclaración. Aclarar no corrige el dato: si alguno exige reparación, va por su propio trámite.</p>
          : <p className="mt-3 rounded-lg border border-accent bg-accent/10 p-3 text-sm">{monetarios.length - aclaradosMonetarios} de {monetarios.length} hallazgos que explican la diferencia siguen sin aclarar.</p>)}
      </Tarjeta>
      <Tarjeta titulo="Hallazgos">
        <Sub>Hechos pasados que no se resuelven con una acción sobre el ciclo en curso. Cada uno se apaga cuando alguien lo <b>aclara</b>: queda quién, cuándo y la explicación. Aclarar no repara datos.</Sub>
        <Sub>{sinAclarar.length} sin aclarar · {aclarados.length} aclarado(s).</Sub>
        {a.hallazgos.length === 0 && <p className="rounded-lg bg-background-light p-3 text-sm">No hay hallazgos.</p>}
        {sinAclarar.map((x) => <Hallazgo key={x.clave} x={x} recargar={recargar} />)}
        {aclarados.length > 0 && <h4 className="mb-1.5 mt-4 text-sm font-semibold text-text-dark">Ya aclarados</h4>}
        {aclarados.map((x) => <Hallazgo key={x.clave} x={x} recargar={recargar} />)}
      </Tarjeta>
    </div>
  );
};

const CajaMenor = ({ version }) => {
  const [vista, setVista] = useState('ciclo');
  const [elegida, setElegida] = useState(null);
  const [a, setA] = useState(null);
  const cargar = useCallback(() => axios.get(api, { withCredentials: true }).then((r) => setA(r.data)), []);
  useEffect(() => { cargar(); }, [cargar, version]);

  if (!a) return <p className="ui-table-empty">Cargando…</p>;
  if (!a.configurada) return <Tarjeta titulo="Caja menor"><Sub>Ninguna cuenta del plan de cuentas está declarada como fondo de caja menor.</Sub></Tarjeta>;
  const pendientes = a.enSolicitud.length + (a.pendientes.egresos.length ? 1 : 0);
  const pestana = (clave, nombre, cuenta, tono) => (
    <button type="button" role="tab" data-testid={`cm-${clave}`} onClick={() => setVista(clave)} className={`-mb-px border-b-2 px-3 py-2 text-sm ${vista === clave ? 'border-primary font-semibold text-text-dark' : 'border-transparent text-text-muted'}`}>
      {nombre}{cuenta > 0 && <span className="ml-1.5"><Pastilla tono={tono}>{cuenta}</Pastilla></span>}
    </button>
  );
  return (
    <div className="mx-auto max-w-5xl" data-testid="cm">
      <div className="print:hidden">
        <h2 className="text-lg font-semibold text-text-dark">Caja menor</h2>
        <p className="text-xs text-text-muted">Cuenta {a.cuenta.codigo} · {a.cuenta.nombre} · {a.politica.politica} · fondo {dinero(a.fondoAutorizado)}</p>
        <div className="mb-4 mt-2 flex flex-wrap border-b border-border-color" role="tablist">
          {pestana('ciclo', 'Ciclo en curso')}{pestana('solicitud', 'Solicitud de reembolso', pendientes)}{pestana('historial', 'Historial y hallazgos', a.sinAclarar, 'bad')}
        </div>
      </div>
      {vista === 'ciclo' && <Ciclo a={a} irSolicitud={(id) => { setElegida(id); setVista('solicitud'); }} irHistorial={() => setVista('historial')} />}
      {vista === 'solicitud' && <Solicitud a={a} elegida={elegida} elegir={setElegida} recargar={cargar} />}
      {vista === 'historial' && <Historial a={a} recargar={cargar} />}
    </div>
  );
};

export default CajaMenor;
