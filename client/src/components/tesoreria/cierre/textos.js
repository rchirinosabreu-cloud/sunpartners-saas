// Textos y lecturas del cierre de mes, con las mismas palabras y umbrales de Qoda.
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const mayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const miles = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export const plata = (n) => (n === null || n === undefined || Number.isNaN(n) ? '—' : `${n < 0 ? '−' : ''}$${miles(Math.round(Math.abs(n)))}`);
export const fecha = (iso) => { if (!iso) return '—'; const p = String(iso).slice(0, 10).split('-'); return `${p[2]}/${p[1]}/${p[0]}`; };
export const decimal = (x) => (x === null || x === undefined ? '—' : String(x).replace('.', ','));
export const mesCorto = (ym) => `${CORTOS[Number(ym.slice(5, 7)) - 1]}-${ym.slice(2, 4)}`;
export const nombreMes = (ym) => `${MESES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
export const siglaMes = (ym) => CORTOS[Number(ym.slice(5, 7)) - 1];
export const millones = (n) => `$${decimal(Math.round(n / 1e5) / 10)} M`;
export const millonesEje = (n) => (n >= 1e6 ? `${decimal(Math.round(n / 1e5) / 10)} M` : `${Math.round(n / 1e3)} mil`);
export const unDecimal = (n) => `${decimal(Math.round(n * 10) / 10)} %`;
const mesMas = (ym, n) => { const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };

export const UMBRAL = { coberturaHolgada: 1.2, margenDesvio: 15, costoCeroPeso: 0.2, diasAgil: 30, diasLento: 60, vencidaCritica: 0.5, vencidaAtencion: 0.2, cxpVieja: 0.3, tendencia: 0.3 };
export const ETIQUETA_CONDICION = { ok: 'cumple', no: 'falta', al: 'alerta', ne: 'informativo' };
export const ETIQUETA_TONO = { ok: 'en orden', al: 'atención', no: 'crítico', ne: 'sin dato' };
export const INSIGNIA = { ok: 'ok', no: 'bad', al: 'warn', ne: 'off' };
export const TRAMOS = ['0–30 días', '31–60', '61–90', 'Más de 90'];

export const textos = (D) => {
  const mi = Number(D.mes.slice(5)) - 1; const ai = Number(D.mesAnt.slice(5)) - 1; const fi = Number(D.fiscalIni.slice(5)) - 1;
  const y0 = Number(D.fiscalIni.slice(0, 4));
  const nFiscal = (Number(D.mes.slice(0, 4)) - y0) * 12 + (mi - fi) + 1;
  const inicio = D.mercado.inicioRegistro || D.mes;
  return {
    mes: MESES[mi], Mes: mayuscula(MESES[mi]), ant: MESES[ai], Ant: mayuscula(MESES[ai]), sig: MESES[(mi + 1) % 12], anio: D.mes.slice(0, 4),
    mc: CORTOS[mi], ac: CORTOS[ai], Mc: mayuscula(CORTOS[mi]), Ac: mayuscula(CORTOS[ai]),
    corte: `${D.corte.slice(8)}-${CORTOS[mi]}`, corteF: fecha(D.corte), iniF: fecha(`${D.mes}-01`),
    fiscalRango: `${MESES[fi]} a ${MESES[mi]}`, fiscalCorto: `${CORTOS[fi]}-${String(y0).slice(2)} a ${CORTOS[mi]}-${D.mes.slice(2, 4)}`,
    fiscalNombre: `${y0}-${String(y0 + 1).slice(2)} · mes ${nFiscal} de 12 (nov–oct)`, nFiscal,
    hoy: `${D.hoy.slice(8)}-${CORTOS[Number(D.hoy.slice(5, 7)) - 1]}`,
    arranque: [inicio, mesMas(inicio, 1), mesMas(inicio, 2)], arrTxt: `${MESES[Number(inicio.slice(5)) - 1]} de ${inicio.slice(0, 4)}`
  };
};

// Las once condiciones del cierre: estado, evidencia en los datos, qué hacer, quién y a dónde ir a resolverla.
export const condiciones = (D, P) => {
  const A = D.autonomia; const I = D.integridad; const R = D.registro; const CM = D.cajaMenor || { sinAclarar: 0, diferencia: 0 };
  const bancos = D.conciliacion.filter((c) => c.extracto);
  const atrasados = bancos.filter((c) => c.extracto < D.corte);
  const conHuecos = bancos.filter((c) => c.huecos?.length);
  const extractos = [
    ...atrasados.map((c) => `${c.nombre} hasta el ${fecha(c.extracto)}`),
    ...conHuecos.map((c) => `${c.nombre}: falta un tramo entre el ${c.huecos.map((h) => `${fecha(h.desde)} y el ${fecha(h.hasta)}`).join(', entre el ')} (el saldo del banco no encadena)`)
  ];
  const pendientes = bancos.reduce((s, c) => s + c.pendientes, 0);
  const sinSaldo = bancos.filter((c) => !c.conSaldo);
  const financiera = 'Coord. administrativa y financiera';
  return [
    { e: I.cuadreVigentes === 0 ? 'ok' : 'no', ir: 'auditoria', c: 'La partida doble cuadra', ev: I.cuadreVigentes === 0 ? 'Débitos = créditos en todos los asientos vigentes.' : `Diferencia ${plata(I.cuadreVigentes)}`, q: '—', rol: '—' },
    { e: I.descuadrados === 0 ? 'ok' : 'no', ir: 'auditoria', c: 'Ningún documento descuadrado', ev: 'Cada documento genera exactamente los asientos que le corresponden (débitos = créditos en cada documento).', q: '—', rol: '—' },
    { e: A.sepEstado === 'completo' ? 'ok' : 'no', ir: 'fijos', c: `Gastos fijos de ${P.mes} registrados`, ev: A.sepEstado === 'completo' ? 'Están todos.' : `Faltan ${A.sepFaltan.length} que se registran todos los meses, por unos ${plata(A.sepFaltante)}: ${A.sepFaltan.map((f) => f.tercero).join(', ')}.`, q: `Registrar las facturas de ${P.mes} que faltan.`, rol: 'Auxiliar de registro' },
    { e: extractos.length ? 'no' : 'ok', ir: 'bancos', c: `Extractos cargados hasta el ${P.corte}`, ev: (extractos.length ? `${extractos.join(' · ')}.` : 'Al día y sin tramos faltantes.') + (sinSaldo.length ? ` ${sinSaldo.map((c) => c.nombre).join(', ')} no publica saldo por línea: no se puede comprobar que esté completo.` : ''), q: conHuecos.length ? 'Cargar el extracto completo del mes: el archivo ya cargado se omite solo y entran los movimientos que faltan.' : `Cargar los extractos de ${P.mes}.`, rol: financiera },
    { e: pendientes ? 'no' : 'ok', ir: 'bancos', c: 'Movimientos del banco conciliados', ev: `${bancos.map((c) => `${c.nombre}: ${c.pendientes ? `${c.pendientesMes} de ${P.mes} y ${c.pendientes - c.pendientesMes} de meses anteriores sin conciliar` : 'nada sin conciliar'}`).join(' · ')}. El cierre exige todo lo anterior al corte: el saldo del banco no queda comprobado si falta un mes previo.`, q: `Conciliar los movimientos pendientes, empezando por ${P.ant} y ${P.mes}.`, rol: financiera },
    { e: bancos.some((c) => Math.abs(c.residuo) > 1) ? 'no' : 'ok', ir: 'bancos', c: 'Diferencias con el banco explicadas', ev: `${bancos.map((c) => `${c.nombre}: ${plata(c.residuo)} sin explicar`).join(' · ')}. Las partidas sin conciliar no alcanzan a explicar toda la diferencia del periodo.`, q: 'Revisar movimiento a movimiento los conciliados por montos distintos o contra otra cuenta.', rol: financiera },
    { e: I.fechasImposibles.length ? 'no' : 'ok', ir: 'auditoria', c: 'Fechas válidas', ev: I.fechasImposibles.length ? `${I.fechasImposibles.map((x) => `${x.tipo}${x.numero ? ` ${x.numero}` : ''} del ${fecha(x.fecha)} por ${plata(x.total)}`).join(' · ')} (TK-15).` : 'Sin fechas fuera de rango.', q: 'Corregir la fecha con quien registró.', rol: 'Auxiliar de registro' },
    { e: D.negativas.length ? 'no' : 'ok', ir: 'bancos', c: 'Ninguna cuenta de tesorería en negativo', ev: D.negativas.length ? `${D.negativas.map((x) => `${x.nombre} ${plata(x.saldo)}`).join(' · ')}. Un banco no puede estar en negativo: falta registrar ingresos o hay egresos en la cuenta equivocada.` : 'Todas en cero o positivo.', q: 'Revisar contra el extracto qué falta o qué está en otra cuenta.', rol: financiera },
    { e: CM.sinAclarar ? 'no' : 'ok', ir: 'cajamenor', c: 'Caja menor cuadrada y aclarada', ev: `Diferencia del fondo ${plata(CM.diferencia)} explicada por ${CM.sinAclarar} hallazgo(s) sin aclarar. El saldo real de Nequi no se ha declarado.`, q: 'Declarar el saldo de Nequi en una solicitud de reembolso y aclarar los hallazgos.', rol: 'Resp. de caja menor · Gerencia' },
    { e: R.tardios ? 'ne' : 'ok', c: 'Registro estable', ev: `${R.tardios} documentos de ${P.mes} se registraron en ${P.sig} (${plata(R.tardiosMonto)}), el último el ${fecha(R.ultimoTardio)}. Mientras sigan entrando, las cifras se mueven.`, q: 'Fijar una fecha de corte de registro (por ejemplo, el 5 del mes siguiente).', rol: 'Gerencia' },
    { e: I.idsDup || I.anuladosNoNetean ? 'al' : 'ok', ir: 'auditoria', c: 'Integridad de la base', ev: `${I.idsDup} identificadores repetidos en los asientos y ${I.anuladosNoNetean} documentos anulados cuya reversa no quedó completa. No cambian ningún saldo vigente.`, q: 'Reparar antes de la migración (TK-08).', rol: 'Administrador de plataforma' }
  ];
};

const porciento = (x) => `${Math.round(x * 100)} %`;
const enMeses = (x) => `${decimal(Math.round(x * 10) / 10)}${Math.abs(x) === 1 ? ' mes' : ' meses'}`;
const clientes = (n) => `${n}${n === 1 ? ' cliente' : ' clientes'}`;
const eventos = (n) => `${n}${n === 1 ? ' evento' : ' eventos'}`;
const vencidos = (lista) => lista.filter((c) => c.b[2] + c.b[3] > 0.5).sort((a, b) => (b.b[2] + b.b[3]) - (a.b[2] + a.b[3]));
const estado = (si, tono, lectura, accion) => ({ si, tono, lectura, accion });
const sinAccion = () => 'Sin acción.';
const siempre = () => true;

// Cada indicador: sus estados en orden (gana el primero que se cumple), una coletilla y la tabla que lo compone.
const bateria = (P) => ({
  autonomia: {
    ir: 'fijos',
    criterio: 'Disponible del negocio ÷ salida fija mensual aprendida. Rojo si el disponible es negativo; ámbar si no llega a la autonomía requerida; verde si la supera.',
    estados: [
      estado((m) => m.sf === null || m.aut === null, 'ne', () => 'Todavía no hay meses completos para aprender la salida fija, así que la autonomía no se puede medir.', () => 'Registra los gastos fijos que faltan: con seis meses completos la cifra aparece sola.'),
      estado((m) => m.disp < 0, 'no', (m) => `El dinero del negocio no alcanza para lo que ya se debe: después de custodia, garantías y cuentas por pagar faltan ${plata(-m.disp)}. Cada mes sin cobrar, la estructura consume otros ${plata(m.sf)}.`, (m) => `${m.vencida > 0.5 ? `Cobra primero la cartera de más de 60 días (${plata(m.vencida)})` : 'Cobra primero la cartera de mayor saldo'} y aplaza retiros y gastos fijos nuevos hasta que el disponible vuelva a ser positivo.`),
      estado((m) => m.req !== null && m.aut < m.req, 'al', (m) => `Hay caja para ${enMeses(m.aut)}, por debajo de los ${enMeses(m.req)} que pide el negocio: faltan ${enMeses(m.req - m.aut)}, unos ${plata((m.req - m.aut) * m.sf)}.`, (m) => `Acelera el cobro y revisa qué gasto fijo puede bajar: cada mes de autonomía equivale a ${plata(m.sf)} de caja libre.`),
      estado(siempre, 'ok', (m) => (m.req !== null ? `La caja cubre ${enMeses(m.aut)}, por encima de los ${enMeses(m.req)} requeridos: hay ${enMeses(m.aut - m.req)} de holgura, unos ${plata((m.aut - m.req) * m.sf)}.` : `La caja cubre ${enMeses(m.aut)} de salida fija.`), () => 'Mantén el ritmo de cobro. Sólo la holgura se puede destinar a retiros o inversión sin poner en riesgo la operación.')
    ],
    sufijo: (m) => (m.hoy !== null && m.aut !== null && Math.abs(m.hoy - m.aut) >= UMBRAL.tendencia ? ` Desde el corte, la autonomía ${m.hoy > m.aut ? 'subió' : 'bajó'} a ${enMeses(m.hoy)}.` : ''),
    desglose: (D) => {
      const A = D.autonomia;
      return { cab: ['Componente', 'Valor'], num: [1], filas: [
        ...A.cuentas.map((c) => [c.nombre, plata(c.saldo)]),
        { sub: true, c: ['Caja y bancos del negocio', plata(A.caja)] },
        ...A.restas.filter((r) => Math.abs(r.valor) > 0.5).map((r) => [`− ${r.et}`, plata(-r.valor)]),
        { tot: true, c: ['Disponible del negocio', plata(A.disponible)] },
        [`Salida fija mensual (${A.mesesUsados.map(mesCorto).join(', ')})`, plata(A.salidaFija)],
        { tot: true, c: ['Autonomía de caja', A.autonomia === null ? '—' : enMeses(A.autonomia)] }
      ] };
    }
  },
  cobertura: {
    ir: 'fijos',
    criterio: `Contribución de los eventos del mes ÷ (administración + lo pagado al dueño). Rojo por debajo de 1; ámbar entre 1 y ${decimal(UMBRAL.coberturaHolgada)}; verde por encima. Un mes con gastos fijos faltantes no se califica.`,
    estados: [
      estado((m) => m.est !== 'completo', 'al', () => `Preliminar: a ${P.mes} le faltan gastos fijos, así que la carga está incompleta y la cobertura sale inflada.`, () => 'Registra los gastos fijos que faltan antes de leer esta cifra.'),
      estado((m) => m.c === null || m.c === undefined, 'ne', () => 'El mes no tiene contribución ni carga registradas.', sinAccion),
      estado((m) => m.c < 1, 'no', (m) => `Los eventos no alcanzaron para sostener la estructura: cubrieron el ${porciento(m.c)} y faltaron ${plata(m.carga - m.contrib)}, que salieron de la caja.`, (m) => `El próximo mes la venta debe dejar al menos ${plata(m.carga)} de contribución; si la agenda no lo muestra, ajusta los retiros a lo que el mes deje libre.`),
      estado((m) => m.c < UMBRAL.coberturaHolgada, 'al', (m) => `Los eventos cubrieron la estructura con poco margen: sobraron ${plata(m.contrib - m.carga)}.`, () => 'Un mes flojo lo vuelve déficit: evita sumar gastos fijos y prioriza los eventos de mayor margen.'),
      estado(siempre, 'ok', (m) => `Los eventos sostuvieron la estructura y dejaron ${plata(m.contrib - m.carga)} libres.`, () => 'Ese excedente es lo que construye autonomía: apártalo como reserva antes de decidir retiros.')
    ],
    sufijo: (m) => (m.cA !== null && m.cA !== undefined ? ` En ${P.ant} fue ${decimal(m.cA)}.` : ''),
    desglose: (D) => ({ cab: ['Mes', 'Contribución', 'Administración', 'Dueño', 'Cobertura', 'Registro'], num: [1, 2, 3, 4],
      filas: D.cobertura.slice().reverse().map((c) => [mesCorto(c.mes), plata(c.contribucion), plata(c.administracion), plata(c.dueno), c.cobertura === null ? '—' : decimal(c.cobertura), c.estado === 'completo' ? 'completo' : c.estado === 'incompleto' ? 'faltan gastos fijos' : 'sin referencia']) })
  },
  margen: {
    criterio: `Contribución ÷ ingreso de los eventos del mes, frente al acumulado del año fiscal. Ámbar si se aparta más de ${UMBRAL.margenDesvio} puntos o si una parte importante de la venta no tiene costos registrados.`,
    estados: [
      estado((m) => m.mg === null, 'ne', () => 'El mes no tiene ventas con evento.', sinAccion),
      estado((m) => m.ingreso > 0 && m.cero.v / m.ingreso >= UMBRAL.costoCeroPeso, 'al', (m) => `${eventos(m.cero.n)} del mes, con ${plata(m.cero.v)} de venta, no ${m.cero.n === 1 ? 'tiene' : 'tienen'} ningún costo registrado: el margen sale inflado.`, () => 'Registra las facturas de proveedor de esos eventos (en la tabla, los de costo $0) antes de leer el margen.'),
      estado((m) => m.mgAc !== null && m.mg > m.mgAc + UMBRAL.margenDesvio, 'al', (m) => `El margen (${decimal(m.mg)} %) está ${decimal(Math.round((m.mg - m.mgAc) * 10) / 10)} puntos por encima del acumulado del año (${decimal(m.mgAc)} %). Un salto así suele ser costo que todavía no se ha registrado.`, () => 'Revisa los eventos de mayor margen en la tabla y confirma que estén todas sus facturas de proveedor.'),
      estado((m) => m.mgAc !== null && m.mg < m.mgAc - UMBRAL.margenDesvio, 'no', (m) => `El margen (${decimal(m.mg)} %) está ${decimal(Math.round((m.mgAc - m.mg) * 10) / 10)} puntos por debajo del acumulado del año (${decimal(m.mgAc)} %): los eventos costaron más de lo habitual para lo que se vendieron.`, () => 'Revisa los eventos de menor margen en la tabla: compara el precio cotizado con el costo real antes de cotizar eventos parecidos.'),
      estado(siempre, 'ok', (m) => `El margen (${decimal(m.mg)} %) está en línea con el acumulado del año${m.mgAc !== null ? ` (${decimal(m.mgAc)} %)` : ''}.`, () => 'Sigue registrando los costos de cada evento a tiempo para que la cifra siga siendo comparable.')
    ],
    sufijo: (m) => {
      const previo = m.mgA !== null && m.mgA !== undefined ? ` En ${P.ant} fue ${decimal(m.mgA)} %.` : '';
      const pesa = m.ingreso > 0 && m.cero.v / m.ingreso >= UMBRAL.costoCeroPeso;
      return m.cero.n && !pesa ? `${previo} Ojo: ${eventos(m.cero.n)} (${plata(m.cero.v)} de venta) ${m.cero.n === 1 ? 'sigue' : 'siguen'} sin costo registrado; revísalos en el detalle.` : previo;
    },
    desglose: (D) => ({ cab: ['SS', 'Cliente', 'Ingreso', 'Costo directo', 'Margen'], num: [2, 3, 4], filas: D.erEventos.map((e) => [e.ss, e.cliente, plata(e.ingreso), plata(e.costo), e.margen === null ? '—' : `${decimal(e.margen)} %`]) })
  },
  dias: {
    ir: 'cxc',
    criterio: `Cartera ÷ venta diaria de los últimos 90 días. Verde hasta ${UMBRAL.diasAgil} días; ámbar hasta ${UMBRAL.diasLento}; rojo por encima.`,
    estados: [
      estado((m) => m.d === null, 'ne', () => 'Sin ventas en los últimos 90 días: no hay base para medir la rotación.', sinAccion),
      estado((m) => m.d > UMBRAL.diasLento, 'no', (m) => `Cobras en promedio a ${Math.round(m.d)} días: la plata de un evento tarda más de dos meses en volver a caja, y eso exige ${enMeses(m.d / 30)} de autonomía sólo por cartera.`, (m) => `Pacta anticipos en los eventos nuevos y cobra 10 días antes a los clientes de mayor saldo: eso libera unos ${plata(m.diario * 10)}.`),
      estado((m) => m.d > UMBRAL.diasAgil, 'al', (m) => `Cobras en promedio a ${Math.round(m.d)} días: más de un mes entre el evento y el recaudo.`, (m) => `Cobra 10 días antes a los clientes de mayor saldo: libera unos ${plata(m.diario * 10)} y baja la autonomía que el negocio necesita.`),
      estado(siempre, 'ok', (m) => `Cobras en promedio a ${Math.round(m.d)} días: la cartera rota rápido.`, (m) => `Mantén la política de anticipos; cada 10 días menos todavía liberan ${plata(m.diario * 10)}.`)
    ],
    desglose: (D, m) => ({ cab: ['Cliente', 'Eventos', 'Saldo', 'Parte de la cartera'], num: [1, 2, 3], filas: D.cxc.clientes.map((c) => [c.cliente, c.n, plata(c.total), m.cxcTot ? porciento(c.total / m.cxcTot) : '—']) })
  },
  vencida: {
    ir: 'cxc',
    criterio: `Saldo de los eventos cuya primera factura tiene más de 60 días. Rojo desde el ${porciento(UMBRAL.vencidaCritica)} de la cartera; ámbar desde el ${porciento(UMBRAL.vencidaAtencion)}.`,
    estados: [
      estado((m) => m.v < 1, 'ok', () => 'No hay cartera con más de 60 días.', () => 'Sigue cobrando dentro del plazo.'),
      estado((m) => m.p >= UMBRAL.vencidaCritica, 'no', (m) => `El ${porciento(m.p)} de la cartera lleva más de 60 días: es plata que difícilmente entra este mes y que la autonomía no puede contar.`, (m) => `Llama esta semana a ${m.n === 1 ? 'ese cliente' : `los ${clientes(m.n)}`}, empezando por ${m.top} (${plata(m.topV)}); si no hay fecha de pago, pide anticipo en su próximo evento.`),
      estado((m) => m.p >= UMBRAL.vencidaAtencion, 'al', (m) => `El ${porciento(m.p)} de la cartera (${plata(m.v)}) lleva más de 60 días en ${clientes(m.n)}.`, (m) => `Acuerda fecha de pago con ${m.top} (${plata(m.topV)}) antes de que pase a 90 días.`),
      estado(siempre, 'ok', (m) => `Una parte menor de la cartera (${porciento(m.p)}, ${plata(m.v)}) lleva más de 60 días.`, (m) => `Cobra a ${m.top} antes de que pase a 90 días.`)
    ],
    desglose: (D) => ({ cab: ['Cliente', '61 a 90 días', 'Más de 90 días', 'Total vencido'], num: [1, 2, 3], filas: vencidos(D.cxc.clientes).map((c) => [c.cliente, plata(c.b[2]), plata(c.b[3]), plata(c.b[2] + c.b[3])]) })
  },
  cxp: {
    ir: 'cxp',
    criterio: `Facturas de proveedor con más de 60 días sin pago asociado (los pagos cancelan primero las más viejas). Ámbar desde el ${porciento(UMBRAL.cxpVieja)} de lo que se debe.`,
    estados: [
      estado((m) => m.v < 1, 'ok', () => 'No hay deudas con proveedores de más de 60 días.', sinAccion),
      estado((m) => m.p >= UMBRAL.cxpVieja, 'al', (m) => `El ${porciento(m.p)} de lo que se debe a proveedores lleva más de 60 días. Una deuda tan vieja suele ser un pago que salió y no se asoció a su factura.`, (m) => `Antes de girar, confirma con ${m.top} (${plata(m.topV)}) si la deuda sigue viva: si ya se pagó, asocia el pago; si no, acuerda fecha.`),
      estado(siempre, 'al', (m) => `Hay ${plata(m.v)} con más de 60 días (${porciento(m.p)} de lo que se debe).`, (m) => `Confirma con ${m.top} si esa deuda sigue viva antes del próximo giro.`)
    ],
    desglose: (D) => ({ cab: ['Proveedor', '61 a 90 días', 'Más de 90 días', 'Total vencido'], num: [1, 2, 3], filas: vencidos(D.cxp.proveedores).map((c) => [c.proveedor, plata(c.b[2]), plata(c.b[3]), plata(c.b[2] + c.b[3])]) })
  },
  cajamenor: {
    ir: 'cajamenor',
    criterio: 'Saldo en libros del fondo y diferencia frente al fondo autorizado. Rojo si la billetera está en negativo; ámbar si hay hallazgos sin aclarar o una diferencia sin explicar.',
    estados: [
      estado((m) => m.bil < 0, 'no', () => 'La billetera está en negativo en libros: se registraron más salidas de las que el fondo tenía.', () => 'Haz el arqueo y revisa las salidas recientes en Caja menor.'),
      estado((m) => m.sin > 0, 'al', (m) => `Hay ${m.sin}${m.sin === 1 ? ' hallazgo' : ' hallazgos'} sin aclarar detrás de una diferencia de ${plata(m.dif)} frente al fondo.`, () => 'Aclara cada hallazgo en Caja menor y declara el saldo real de Nequi en la próxima solicitud de reembolso.'),
      estado((m) => Math.abs(m.dif) > 1, 'al', (m) => `La diferencia frente al fondo es ${plata(m.dif)} y no hay hallazgos abiertos que la expliquen.`, () => 'Declara el saldo real de Nequi: decide si la diferencia es plata faltante o egresos que no salieron del fondo.'),
      estado(siempre, 'ok', () => 'El fondo cuadra y no tiene hallazgos abiertos.', sinAccion)
    ],
    desglose: (D) => {
      const C = D.cajaMenor || {};
      return { cab: ['Concepto', 'Detalle', 'Valor'], num: [2], filas: [
        ['Billetera (saldo en libros)', '', plata(C.billetera)], ['Pendiente de reembolso', '', plata(C.pendiente)], { tot: true, c: ['Diferencia frente al fondo', '', plata(C.diferencia)] },
        ...(C.hallazgos || []).map((x) => [`${x.tipo}${x.fecha ? ` · ${fecha(x.fecha)}` : ''}`, x.texto || '', plata(x.monto)])
      ] };
    }
  }
});

// Las tarjetas de indicadores ya leídas: valor, comparación, tono, lectura, acción y el detalle que las compone.
export const indicadores = (D, P) => {
  const A = D.autonomia; const CM = D.cajaMenor;
  const delMes = D.cobertura.find((c) => c.mes === D.mes) || {}; const delAnterior = D.cobertura.find((c) => c.mes === D.mesAnt) || {};
  const erM = D.er.mes; const erA = D.er.anterior;
  const suma = (lista, de) => lista.reduce((s, c) => s + de(c), 0);
  const cxcTot = suma(D.cxc.clientes, (c) => c.total); const cxcV = suma(D.cxc.clientes, (c) => c.b[2] + c.b[3]);
  const cxpTot = suma(D.cxp.proveedores, (c) => c.total); const cxpV = suma(D.cxp.proveedores, (c) => c.b[2] + c.b[3]);
  const cliVencidos = vencidos(D.cxc.clientes); const prvVencidos = vencidos(D.cxp.proveedores);
  const sinCosto = D.erEventos.filter((e) => e.ingreso > 1 && Math.abs(e.costo) < 1);
  const carga = (delMes.administracion || 0) + (delMes.dueno || 0);
  const lista = [
    { id: 'autonomia', rector: true, l: `Autonomía de caja al ${P.corte}`, v: `${decimal(A.autonomia)} meses`, neg: A.autonomia < 0, c: `De ${decimal(A.requerida)} meses requeridos. Disponible ${plata(A.disponible)} ÷ salida fija ${plata(A.salidaFija)} al mes (${A.mesesUsados.map(mesCorto).join(', ')}). Hoy, ${P.hoy}: ${decimal(A.autonomiaHoy)}.`,
      m: { aut: A.autonomia, req: A.requerida, disp: A.disponible, sf: A.salidaFija || null, hoy: A.autonomiaHoy, vencida: cxcV } },
    { id: 'cobertura', l: `Cobertura de estructura · ${P.mc}`, v: decimal(delMes.cobertura), c: `${P.Ant}: ${decimal(delAnterior.cobertura)}. Contribución ${plata(delMes.contribucion)} frente a administración y dueño ${plata(carga)}.`,
      m: { c: delMes.cobertura, cA: delAnterior.cobertura, est: delMes.estado, contrib: delMes.contribucion || 0, carga } },
    { id: 'margen', l: `Margen de contribución · ${P.mc}`, v: `${decimal(erM.margen)} %`, c: `${P.Ant}: ${decimal(erA.margen)} %. Ingreso ${plata(erM.ingreso)}, costo directo ${plata(erM.costo)}.`,
      m: { mg: erM.margen, mgA: erA.margen, mgAc: D.er.acumulado.margen, ingreso: erM.ingreso, cero: { n: sinCosto.length, v: suma(sinCosto, (e) => e.ingreso) } } },
    { id: 'dias', l: 'Días de cartera', v: `${Math.round(A.diasCartera)} días`, c: `Cartera ${plata(cxcTot)} sobre la venta diaria de los últimos 90 días.`,
      m: { d: A.diasCartera, cxcTot, diario: A.diasCartera ? cxcTot / A.diasCartera : 0 } },
    { id: 'vencida', l: 'Cartera con más de 60 días', v: plata(cxcV), c: `${cxcTot ? Math.round((cxcV / cxcTot) * 100) : 0} % de la cartera. ${cliVencidos.length} cliente(s).`,
      m: { v: cxcV, p: cxcTot ? cxcV / cxcTot : 0, n: cliVencidos.length, top: cliVencidos[0]?.cliente || '', topV: cliVencidos[0] ? cliVencidos[0].b[2] + cliVencidos[0].b[3] : 0 } },
    { id: 'cxp', l: 'Cuentas por pagar con más de 60 días', v: plata(cxpV), c: `${cxpTot ? Math.round((cxpV / cxpTot) * 100) : 0} % de lo que se debe a proveedores (${plata(cxpTot)}).`,
      m: { v: cxpV, p: cxpTot ? cxpV / cxpTot : 0, top: prvVencidos[0]?.proveedor || '', topV: prvVencidos[0] ? prvVencidos[0].b[2] + prvVencidos[0].b[3] : 0 } }
  ];
  if (CM) lista.push({ id: 'cajamenor', l: 'Caja menor', v: plata(CM.billetera), c: `Saldo en libros de la billetera. Diferencia del fondo: ${plata(CM.diferencia)}; ${CM.sinAclarar} hallazgo(s) sin aclarar.`, m: { bil: CM.billetera, dif: CM.diferencia, sin: CM.sinAclarar } });
  const B = bateria(P);
  return lista.map((x) => {
    const def = B[x.id];
    const e = def.estados.find((s) => { try { return s.si(x.m); } catch { return false; } }) || def.estados[def.estados.length - 1];
    return { ...x, tono: e.tono, lectura: e.lectura(x.m) + (def.sufijo ? def.sufijo(x.m) : ''), accion: e.accion(x.m), criterio: def.criterio, ir: def.ir, desglose: def.desglose(D, x.m) };
  });
};

// Los ocho indicadores de mercado: el mes y el acumulado del año fiscal con la misma definición.
export const indicadoresMercado = (D, P) => {
  const M = D.mercado; const S = M.serie; const AC = M.acumulado;
  const mes = S[S.length - 1]; const ant = S[S.length - 2];
  const suma = (lista, k) => lista.reduce((a, x) => a + x[k], 0);
  const variacion = (a, b) => (b ? Math.round((a / b - 1) * 100) : null);
  const conSigno = (n) => (n === null ? '—' : `${n > 0 ? '+' : ''}${n} %`);
  const u3 = suma(S.slice(-3), 'venta'); const p3 = suma(S.slice(-6, -3), 'venta');
  const promedio = AC.eventos / P.nFiscal;
  const mayor = M.concCartera.top[0] || { cliente: '—', v: 0 };
  return [
    { l: 'Venta', m: millones(mes.venta), a: millones(AC.venta), c: `${P.Mes} ${conSigno(variacion(mes.venta, ant.venta))} frente a ${P.ant}. Últimos 3 meses ${conSigno(variacion(u3, p3))} frente a los 3 anteriores.`, x: `${P.Mes} cerró con ${mes.eventos} eventos contra ${ant.eventos} en ${P.ant}${mes.venta > ant.venta && mes.eventos < ant.eventos ? ': subió el ticket, no la cantidad.' : '.'}` },
    { l: 'Eventos', m: String(mes.eventos), a: String(AC.eventos), c: `Promedio del año: ${Math.round(promedio)} eventos por mes.`, x: mes.eventos < promedio ? `${P.Mes} estuvo por debajo del promedio mensual de eventos.` : `${P.Mes} estuvo por encima del promedio mensual de eventos.` },
    { l: 'Clientes con evento', m: String(mes.clientes), a: String(AC.clientes), c: `${P.Mes}: ${mes.nuevos} nuevos y ${mes.clientes - mes.nuevos} recurrentes. Año: ${AC.nuevos} clientes compraron por primera vez.`, x: `El acumulado no sirve todavía para medir captación: ${AC.nuevos} de ${AC.clientes} salen nuevos porque el registro arranca en ${P.arrTxt}. Será comparable desde el próximo año fiscal.` },
    { l: 'Venta de clientes nuevos', m: unDecimal(mes.pctNuevos), a: unDecimal(AC.pctNuevos), c: `${plata(mes.ventaNuevos)} en ${P.mes}; ${plata(AC.ventaNuevos)} en el año.`, x: 'El mes es la lectura confiable: el acumulado está inflado por el arranque del registro (los primeros meses todo es nuevo).' },
    { l: 'Recompra', m: unDecimal(mes.recurrentesPct), a: unDecimal(AC.recompra), c: `Mes: clientes de ${P.mes} que ya habían comprado antes. Año: clientes que compraron en dos meses o más (${AC.recompraN} de ${AC.clientes}).`, x: `Los ${AC.recompraN} clientes que repiten en el año son la base del programa de recompra. El acumulado subestima: no ve compras anteriores a ${P.arrTxt}.` },
    { l: 'Ticket por evento', m: millones(mes.ticket), a: millones(AC.ticket), c: `Mediana: ${plata(mes.ticketMediana)} en ${P.mes} y ${plata(AC.mediana)} en el año.`, x: 'El promedio casi triplica la mediana: pocos eventos grandes pesan mucho.' },
    { l: 'Concentración: 5 mayores clientes', m: unDecimal(mes.top5), a: unDecimal(AC.top5), c: `El mayor cliente del año: ${unDecimal(M.concVenta.top1)}. ${M.concVenta.n80} de ${M.concVenta.clientes} clientes hacen el 80 % de la venta del año.`, x: 'En el mes la concentración es mayor que en el año: un mes depende de pocos eventos.' },
    { l: 'Concentración de la cartera', m: unDecimal(M.concCartera.top1), a: null, neg: M.concCartera.top1 > 25, c: `Es un saldo al ${P.corte}, no tiene acumulado. Un solo cliente (${mayor.cliente}) debe ${plata(mayor.v)}; los 5 mayores, ${unDecimal(M.concCartera.top5)}.`, x: `La cartera está mucho más concentrada que la venta: seguimiento semanal de ${mayor.cliente}.` }
  ];
};

export const EVOLUCION = [
  { t: 'Venta', k: ['venta'], f: 'plata' }, { t: 'Eventos', k: ['eventos'], f: 'numero' }, { t: 'Clientes activos', k: ['clientes'], f: 'numero' }, { t: 'Clientes nuevos', k: ['nuevos'], f: 'numero' },
  { t: 'Venta de clientes nuevos', k: ['pctNuevos'], f: 'pct', max: 100 }, { t: 'Ticket: promedio y mediana', k: ['ticket', 'ticketMediana'], n: ['Promedio', 'Mediana'], f: 'plata' },
  { t: 'Recompra acumulada', k: ['recompraAcum'], f: 'pct', max: 40 }, { t: 'Concentración: 5 mayores clientes del mes', k: ['top5'], f: 'pct', max: 100 }
];
export const FORMATO = { plata: (n) => (n >= 1e6 ? millones(n) : plata(n)), numero: (n) => String(n), pct: (n) => `${Math.round(n)} %` };
