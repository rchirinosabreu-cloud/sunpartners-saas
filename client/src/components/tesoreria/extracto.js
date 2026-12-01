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
  const lineas = String(texto || '').split(/\r?\n/).filter((l) => l.trim());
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
