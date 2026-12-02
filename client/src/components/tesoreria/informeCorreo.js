// El informe "Por pagar de la semana" como documento cerrado sobre sí mismo, para enviarlo por correo.
// Fuera de la plataforma no existen las hojas de estilo ni los enlaces: todo va con estilos en línea
// y el detalle completo, porque en un correo no hay dónde hacer clic para verlo entero.
import { BRAND } from '../../lib/brand';
import { toTitleCase } from '../../utils/formatters';

const escapar = (valor) => String(valor ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plata = (valor) => `$ ${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(Math.round(valor || 0))}`;
const fecha = (dia) => String(dia).slice(0, 10).split('-').reverse().join('/');

export const informeSemanaCorreo = (datos) => {
  const asunto = `Por pagar de la semana del ${fecha(datos.lunes)} al ${fecha(datos.domingo)}`;
  const celda = `padding:7px 10px;border-bottom:1px solid ${BRAND.line};font-size:13px;color:${BRAND.text};vertical-align:top;`;
  const numero = `${celda}text-align:right;white-space:nowrap;`;
  const cabeza = `padding:7px 10px;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:${BRAND.muted};text-align:left;border-bottom:2px solid ${BRAND.line};`;
  const lista = (eventos) => eventos.map((e) => escapar(`${e.consecutivo} ${e.evento}`)).join(' · ');
  const aviso = (titulo, eventos) => (eventos.length ? `<p style="margin:0 0 10px;padding:10px 12px;background:${BRAND.soft};border-left:4px solid ${BRAND.accent};font-size:13px;color:${BRAND.text};"><b>${titulo}:</b> ${lista(eventos)}</p>` : '');

  const bloques = datos.bloques.map((b) => `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0 6px;"><tr>
      <td style="font-size:15px;font-weight:bold;color:${BRAND.primary};">${escapar(toTitleCase(b.nombre))}${b.arrastre > 0 ? ` <span style="font-size:12px;font-weight:normal;color:${BRAND.muted};">Arrastra ${plata(b.arrastre)} de semanas anteriores</span>` : ''}</td>
      <td style="font-size:15px;font-weight:bold;color:${BRAND.text};text-align:right;white-space:nowrap;">${plata(b.saldo)}</td>
    </tr></table>
    <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
      <tr><th style="${cabeza}">Evento</th><th style="${cabeza}">Documento</th><th style="${cabeza}">Detalle</th><th style="${cabeza}text-align:right;">Causado</th><th style="${cabeza}text-align:right;">Pagado</th><th style="${cabeza}text-align:right;">Saldo</th></tr>
      ${b.cargos.map((c) => `<tr><td style="${celda}font-weight:bold;">${escapar(c.ss || '')}</td><td style="${celda}">${escapar(c.documento)}</td><td style="${celda}">${escapar(c.evento || c.detalle || '')}</td><td style="${numero}">${plata(c.causado)}</td><td style="${numero}">${c.pagado ? plata(c.pagado) : ''}</td><td style="${numero}font-weight:bold;">${plata(c.saldo)}</td></tr>`).join('')}
    </table>`).join('');

  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapar(asunto)}</title></head>
<body style="margin:0;padding:24px;background:${BRAND.soft};font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:860px;margin:0 auto;background:white;border:1px solid ${BRAND.line};border-radius:10px;padding:24px;">
    <p style="margin:0;font-size:12px;color:${BRAND.muted};text-transform:uppercase;letter-spacing:.06em;">Sun Partners · Tesorería</p>
    <h1 style="margin:4px 0 16px;font-size:20px;color:${BRAND.primary};">${escapar(asunto)}</h1>
    ${aviso('Eventos sin cerrar', datos.sinCerrar || [])}${aviso('Eventos sin un solo costo', datos.sinCostos || [])}
    ${datos.bloques.length ? bloques : `<p style="font-size:13px;color:${BRAND.muted};">No hay cargos causados en esta semana.</p>`}
    ${datos.bloques.length ? `<p style="margin:22px 0 0;padding-top:12px;border-top:2px solid ${BRAND.primary};font-size:16px;font-weight:bold;text-align:right;color:${BRAND.text};">Total por pagar de la semana: ${plata(datos.total)}</p>` : ''}
    <p style="margin:16px 0 0;font-size:11px;color:${BRAND.muted};">Entra todo costo de un evento de la semana, sin importar cuándo llegó la factura, más el mantenimiento de la semana. Un saldo parcial es un cálculo por antigüedad: verifícalo contra el soporte del pago.</p>
  </div>
</body></html>`;

  const texto = [
    asunto, '',
    ...datos.bloques.flatMap((b) => [`${toTitleCase(b.nombre)}: ${plata(b.saldo)}`, ...b.cargos.map((c) => `  ${c.ss || ''} ${c.documento} ${c.evento || c.detalle || ''}: ${plata(c.saldo)}`), '']),
    `Total por pagar de la semana: ${plata(datos.total)}`
  ].join('\n');
  return { asunto, html, texto };
};
