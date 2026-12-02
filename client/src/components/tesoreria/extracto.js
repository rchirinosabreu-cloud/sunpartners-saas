// Lee un extracto bancario en texto (CSV) sin alterarlo. Reconoce el separador, la fila de títulos
// y las columnas de fecha, descripción y valor (o débito y crédito). Lo que no entiende lo reporta.
const sinTildes = (texto) => String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export const leerNumero = (texto) => {
  let t = String(texto ?? '').replace(/[$\s]/g, '');
  if (!t) return null;
  const negativo = /^\(.*\)$/.test(t) || /^-/.test(t) || /-$/.test(t);
  t = t.replace(/[()-]/g, '');
  const coma = t.lastIndexOf(','); const punto = t.lastIndexOf('.');
  if (coma > -1 && punto > -1) t = coma > punto ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (coma > -1) t = /,\d{1,2}$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, '');
  else if (punto > -1 && !/\.\d{1,2}$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) ? (negativo ? -n : n) : null;
};

export const leerFecha = (texto) => {
  const t = String(texto || '').trim();
  let m = t.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = t.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
};

const partir = (linea, separador) => {
  const celdas = []; let actual = ''; let comillas = false;
  for (const c of linea) {
    if (c === '"') comillas = !comillas;
    else if (c === separador && !comillas) { celdas.push(actual); actual = ''; } else actual += c;
  }
  celdas.push(actual);
  return celdas.map((c) => c.trim());
};

export const leerExtracto = (texto) => {
  const lineas = String(texto || '').split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#'));
  if (!lineas.length) return { movimientos: [], errores: ['El archivo está vacío.'] };
  const separador = [';', '\t', ','].map((s) => [s, lineas.slice(0, 10).reduce((n, l) => n + l.split(s).length - 1, 0)]).sort((a, b) => b[1] - a[1])[0][0];
  const filas = lineas.map((l) => partir(l, separador));
  const titulos = filas.findIndex((f) => f.some((c) => sinTildes(c).startsWith('fecha')));
  if (titulos < 0) return { movimientos: [], errores: ['No se encontró la fila de títulos: debe tener una columna "Fecha".'] };
  const cabecera = filas[titulos].map(sinTildes);
  const columna = (...nombres) => cabecera.findIndex((c) => nombres.some((n) => c.includes(n)));
  const col = { fecha: columna('fecha'), descripcion: columna('descrip', 'detalle', 'concepto', 'referencia'), valor: columna('valor', 'monto', 'importe'), debito: columna('debito', 'retiro', 'cargo'), credito: columna('credito', 'deposito', 'abono') };
  if (col.valor < 0 && col.debito < 0 && col.credito < 0) return { movimientos: [], errores: ['No se encontró la columna del valor (Valor, o Débito y Crédito).'] };
  const movimientos = []; const errores = [];
  filas.slice(titulos + 1).forEach((f, i) => {
    const fecha = leerFecha(f[col.fecha]);
    const valor = col.valor >= 0 ? leerNumero(f[col.valor]) : (Math.abs(leerNumero(f[col.credito]) || 0) - Math.abs(leerNumero(f[col.debito]) || 0));
    if (!fecha && !f.some((c) => leerNumero(c))) return;
    if (!fecha || !valor) { errores.push(`Renglón ${titulos + i + 2}: sin fecha o sin valor.`); return; }
    movimientos.push({ fecha, descripcion: col.descripcion >= 0 ? f[col.descripcion] || '' : '', valor: Math.round(valor * 100) / 100 });
  });
  return { movimientos, errores };
};

// ── Encabezado de control ──
// Un extracto transcrito a CSV puede traer arriba las sumas del banco, en renglones "# clave;valor":
//   # saldoAnterior;10855118.15   # totalAbonos;…   # totalCargos;…   # saldoActual;…
// Con ellas el archivo se comprueba igual que uno bajado del banco.
const leerCabeceraCsv = (texto) => {
  const cabecera = {};
  for (const linea of String(texto || '').split(/\r?\n/)) {
    const m = linea.match(/^#\s*([A-Za-z]+)\s*[;,\t]\s*(.+)$/);
    if (m && ['saldoAnterior', 'totalAbonos', 'totalCargos', 'saldoActual'].includes(m[1])) cabecera[m[1]] = Number(m[2].trim());
    else if (m && m[1] === 'cuenta') cabecera.cuenta = m[2].trim();
  }
  return Object.keys(cabecera).length ? cabecera : null;
};

// ── Excel sin librerías ──
// Un .xlsx es un ZIP con XML adentro. Se lee el directorio del ZIP, se descomprime cada parte con la
// función del navegador y se recorren las celdas en el orden en que vienen.
const descomprimir = async (bytes) => {
  const flujo = new DecompressionStream('deflate-raw');
  const escritor = flujo.writable.getWriter();
  escritor.write(bytes); escritor.close();
  const lector = flujo.readable.getReader();
  const trozos = []; let largo = 0;
  for (;;) { const { done, value } = await lector.read(); if (done) break; trozos.push(value); largo += value.length; }
  const salida = new Uint8Array(largo); let p = 0;
  for (const t of trozos) { salida.set(t, p); p += t.length; }
  return salida;
};

const parteDelZip = async (buffer, nombre) => {
  const datos = new Uint8Array(buffer);
  const vista = new DataView(buffer);
  let fin = -1;
  for (let i = datos.length - 22; i >= 0 && i > datos.length - 70000; i -= 1) if (vista.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new Error('El archivo no es un Excel válido.');
  let p = vista.getUint32(fin + 16, true);
  const total = vista.getUint16(fin + 10, true);
  for (let n = 0; n < total; n += 1) {
    if (vista.getUint32(p, true) !== 0x02014b50) break;
    const metodo = vista.getUint16(p + 10, true);
    const comprimido = vista.getUint32(p + 20, true);
    const largoNombre = vista.getUint16(p + 28, true);
    const extra = vista.getUint16(p + 30, true);
    const comentario = vista.getUint16(p + 32, true);
    const local = vista.getUint32(p + 42, true);
    const actual = new TextDecoder().decode(datos.subarray(p + 46, p + 46 + largoNombre));
    if (actual === nombre) {
      const inicio = local + 30 + vista.getUint16(local + 26, true) + vista.getUint16(local + 28, true);
      const cuerpo = datos.subarray(inicio, inicio + comprimido);
      return new TextDecoder().decode(metodo === 0 ? cuerpo : await descomprimir(cuerpo));
    }
    p += 46 + largoNombre + extra + comentario;
  }
  return null;
};

const sinEntidades = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, c) => String.fromCharCode(Number(c))).replace(/&amp;/g, '&');
const columnaDe = (referencia) => [...referencia.replace(/\d/g, '')].reduce((n, letra) => n * 26 + letra.charCodeAt(0) - 64, 0) - 1;

export const filasDeXlsx = async (buffer) => {
  const compartidas = [];
  const xmlTextos = await parteDelZip(buffer, 'xl/sharedStrings.xml');
  if (xmlTextos) for (const si of xmlTextos.match(/<si>[\s\S]*?<\/si>|<si\/>/g) || []) compartidas.push(sinEntidades((si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join('')));
  const hoja = await parteDelZip(buffer, 'xl/worksheets/sheet1.xml');
  if (!hoja) throw new Error('El Excel no tiene una primera hoja que se pueda leer.');
  const filas = [];
  for (const fila of hoja.match(/<row[^>]*>[\s\S]*?<\/row>/g) || []) {
    const celdas = [];
    let posicion = 0;
    for (const celda of fila.match(/<c\b[^>]*\/>|<c\b[^>]*>[\s\S]*?<\/c>/g) || []) {
      // Hay bancos que no escriben la referencia de la celda: entonces vale el orden en que vienen.
      const referencia = celda.match(/\br="([A-Z]+)\d+"/);
      const indice = referencia ? columnaDe(referencia[1]) : posicion;
      const tipo = (celda.match(/\bt="([^"]+)"/) || [])[1];
      const valor = (celda.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      const enLinea = (celda.match(/<t[^>]*>([\s\S]*?)<\/t>/) || [])[1];
      celdas[indice] = tipo === 's' ? compartidas[Number(valor)] || '' : sinEntidades(String(valor ?? enLinea ?? '')).trim();
      posicion = indice + 1;
    }
    filas.push(Array.from(celdas, (c) => (c === undefined ? '' : String(c).trim())));
  }
  return filas;
};

// ── Bancolombia, Sucursal Virtual Empresas ──
// El encabezado se repite en cada página, la fecha viene como día/mes sin año (el año sale del rango
// del encabezado), el valor es una sola columna con signo y cada renglón trae el saldo que iba quedando.
const esBancolombia = (filas) => filas.slice(0, 40).filter((f) => (f[0] === 'FECHA' && sinTildes(f[1]) === 'descripcion') || (f[0] === 'SALDO ANTERIOR' && f[1] === 'TOTAL ABONOS')).length >= 2;
const numeroBanco = (t) => { const n = parseFloat(String(t ?? '').replace(/,/g, '').trim()); return Number.isFinite(n) ? n : null; };

export const leerBancolombia = (filas) => {
  const cabecera = {}; let desde = null; let hasta = null;
  filas.forEach((f, i) => {
    const sig = filas[i + 1] || [];
    if (f[0] === 'DESDE' && !desde) { desde = leerFecha(sig[0]); hasta = leerFecha(sig[1]); cabecera.cuenta = sig[3] || ''; }
    if (f[0] === 'SALDO ANTERIOR' && cabecera.saldoAnterior === undefined) { cabecera.saldoAnterior = numeroBanco(sig[0]); cabecera.totalAbonos = numeroBanco(sig[1]); cabecera.totalCargos = numeroBanco(sig[2]); cabecera.saldoActual = numeroBanco(sig[3]); }
  });
  if (!desde || !hasta || cabecera.saldoAnterior === undefined) return { movimientos: [], errores: ['No se reconoce el encabezado del extracto de Bancolombia.'] };
  const anioDesde = Number(desde.slice(0, 4)); const anioHasta = Number(hasta.slice(0, 4)); const mesDesde = Number(desde.slice(5, 7));
  const movimientos = [];
  for (const f of filas) {
    const m = String(f[0] || '').match(/^(\d{1,2})\/(\d{1,2})$/);
    const valor = numeroBanco(f[4]);
    if (!m || valor === null || valor === 0) continue;
    const mes = Number(m[2]);
    // Si el periodo cruza el fin de año, los meses anteriores al de inicio son del año siguiente.
    const anio = anioHasta !== anioDesde && mes < mesDesde ? anioHasta : anioDesde;
    movimientos.push({ fecha: `${anio}-${String(mes).padStart(2, '0')}-${m[1].padStart(2, '0')}`, descripcion: f[1] || '', valor, saldo: numeroBanco(f[5]) });
  }
  return { movimientos, errores: [], cabecera, formato: 'Bancolombia · Sucursal Virtual Empresas' };
};

// Lee el archivo que entrega el banco, sea Excel o texto, y dice con qué formato lo entendió.
export const leerArchivoExtracto = async (file) => {
  if (/\.xlsx$/i.test(file.name)) {
    try {
      const filas = await filasDeXlsx(await file.arrayBuffer());
      if (esBancolombia(filas)) return leerBancolombia(filas);
      const comoTexto = leerExtracto(filas.map((f) => f.map((c) => (/[;"]/.test(c) ? `"${c.replace(/"/g, '')}"` : c)).join(';')).join('\n'));
      return { ...comoTexto, formato: 'Excel con columnas de fecha y valor' };
    } catch (error) {
      return { movimientos: [], errores: [error.message || 'No se pudo leer el Excel.'] };
    }
  }
  const texto = await file.text();
  return { ...leerExtracto(texto), cabecera: leerCabeceraCsv(texto), formato: 'Texto separado por columnas' };
};
