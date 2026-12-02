import { describe, it, expect } from 'vitest';
import { leerExtracto, leerNumero, leerFecha } from '../components/tesoreria/extracto';

describe('lectura de extractos bancarios', () => {
  it('entiende los números y las fechas como los escriben los bancos', () => {
    expect(leerNumero('1.234.567,89')).toBe(1234567.89);
    expect(leerNumero('1,234,567.89')).toBe(1234567.89);
    expect(leerNumero('-2.340.000')).toBe(-2340000);
    expect(leerNumero('$ 12,50')).toBe(12.5);
    expect(leerNumero('(350)')).toBe(-350);
    expect(leerFecha('05/12/2026')).toBe('2026-12-05');
    expect(leerFecha('2026/12/05')).toBe('2026-12-05');
    expect(leerFecha('20261205')).toBe('2026-12-05');
  });

  it('lee un archivo con una columna de valor, saltando el encabezado del banco', () => {
    const { movimientos, errores } = leerExtracto('Banco X;Cuenta 123\nFecha;Descripción;Valor\n05/12/2026;CONSIGNACION;1.500.000,00\n06/12/2026;PAGO "A; B";-350.000\n');
    expect(errores).toEqual([]);
    expect(movimientos).toEqual([{ fecha: '2026-12-05', descripcion: 'CONSIGNACION', valor: 1500000 }, { fecha: '2026-12-06', descripcion: 'PAGO A; B', valor: -350000 }]);
  });

  it('lee débito y crédito en columnas separadas y avisa de lo que no entiende', () => {
    const { movimientos, errores } = leerExtracto('FECHA,CONCEPTO,DEBITO,CREDITO\n2026-12-05,CUOTA,12000,\n2026-12-05,ABONO,,900000\nsin fecha,ALGO,5,\n');
    expect(movimientos.map((m) => m.valor)).toEqual([-12000, 900000]);
    expect(errores).toHaveLength(1);
    expect(leerExtracto('a,b\n1,2').errores[0]).toMatch(/Fecha/);
  });
});

// Arma un .xlsx mínimo (un ZIP con dos partes comprimidas) para probar el lector sin librerías.
const armarXlsx = async (partes) => {
  const { deflateRawSync } = await import('node:zlib');
  const trozos = []; const central = []; let posicion = 0;
  for (const [nombre, contenido] of Object.entries(partes)) {
    const nombreBytes = Buffer.from(nombre); const crudo = Buffer.from(contenido); const comprimido = deflateRawSync(crudo);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(comprimido.length, 18); local.writeUInt32LE(crudo.length, 22); local.writeUInt16LE(nombreBytes.length, 26);
    const entrada = Buffer.alloc(46); entrada.writeUInt32LE(0x02014b50, 0); entrada.writeUInt16LE(8, 10); entrada.writeUInt32LE(comprimido.length, 20); entrada.writeUInt32LE(crudo.length, 24); entrada.writeUInt16LE(nombreBytes.length, 28); entrada.writeUInt32LE(posicion, 42);
    trozos.push(local, nombreBytes, comprimido); central.push(entrada, nombreBytes);
    posicion += 30 + nombreBytes.length + comprimido.length;
  }
  const directorio = Buffer.concat(central);
  const fin = Buffer.alloc(22); fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(Object.keys(partes).length, 8); fin.writeUInt16LE(Object.keys(partes).length, 10); fin.writeUInt32LE(directorio.length, 12); fin.writeUInt32LE(posicion, 16);
  const todo = Buffer.concat([...trozos, directorio, fin]);
  return todo.buffer.slice(todo.byteOffset, todo.byteOffset + todo.byteLength);
};

describe('extracto de Bancolombia en Excel', () => {
  const filas = [
    ['INFORMACIÓN GENERAL'], ['DESDE', 'HASTA', 'TIPO CUENTA', 'CUENTA'], ['2026/12/01', '2027/01/31', 'AHORROS', '123-456789-01'],
    ['SALDO ANTERIOR', 'TOTAL ABONOS', 'TOTAL CARGOS', 'SALDO ACTUAL'], ['1,000.00', '5,004.00', '450.00', '5,554.00'],
    ['FECHA', 'DESCRIPCIÓN', 'SUCURSAL', 'DCTO.', 'VALOR', 'SALDO'],
    ['10/12', 'CONSIGNACION & PAGO', '', '', '5,000.00', '6,000.00'], ['11/12', 'IMPTO GOBIERNO 4X1000', '', '', '-20.00', '5,980.00'],
    ['FECHA', 'DESCRIPCIÓN', 'SUCURSAL', 'DCTO.', 'VALOR', 'SALDO'],
    ['2/01', 'CUOTA MANEJO', '', '', '-30.00', '5,950.00'], ['3/01', 'ABONO INTERESES AHORROS', '', '', '4.00', '5,954.00'], ['4/01', 'PAGO A PROVE', '', '', '-400.00', '5,554.00']
  ];

  it('toma el año del encabezado, el valor con signo y el saldo de cada renglón', async () => {
    const { leerBancolombia } = await import('../components/tesoreria/extracto');
    const { movimientos, cabecera, errores } = leerBancolombia(filas);
    expect(errores).toEqual([]);
    expect(cabecera).toMatchObject({ saldoAnterior: 1000, totalAbonos: 5004, totalCargos: 450, saldoActual: 5554, cuenta: '123-456789-01' });
    expect(movimientos).toEqual([
      { fecha: '2026-12-10', descripcion: 'CONSIGNACION & PAGO', valor: 5000, saldo: 6000 }, { fecha: '2026-12-11', descripcion: 'IMPTO GOBIERNO 4X1000', valor: -20, saldo: 5980 },
      { fecha: '2027-01-02', descripcion: 'CUOTA MANEJO', valor: -30, saldo: 5950 }, { fecha: '2027-01-03', descripcion: 'ABONO INTERESES AHORROS', valor: 4, saldo: 5954 }, { fecha: '2027-01-04', descripcion: 'PAGO A PROVE', valor: -400, saldo: 5554 }
    ]);
    expect(leerBancolombia([['FECHA', 'DESCRIPCIÓN']]).errores).toHaveLength(1);
  });

  it('lee el Excel sin librerías aunque las celdas no traigan su referencia', async () => {
    const { leerArchivoExtracto, filasDeXlsx } = await import('../components/tesoreria/extracto');
    const textos = [...new Set(filas.flat())];
    const escapar = (t) => t.replace(/&/g, '&amp;');
    const compartidas = `<sst>${textos.map((t) => `<si><t>${escapar(t)}</t></si>`).join('')}</sst>`;
    const hoja = `<worksheet><sheetData>${filas.map((f) => `<row>${f.map((c) => (c === '' ? '<c/>' : `<c t="s"><v>${textos.indexOf(c)}</v></c>`)).join('')}</row>`).join('')}</sheetData></worksheet>`;
    const buffer = await armarXlsx({ 'xl/sharedStrings.xml': compartidas, 'xl/worksheets/sheet1.xml': hoja });
    expect((await filasDeXlsx(buffer))[6]).toEqual(['10/12', 'CONSIGNACION & PAGO', '', '', '5,000.00', '6,000.00']);
    const lectura = await leerArchivoExtracto({ name: 'diciembre.xlsx', arrayBuffer: async () => buffer });
    expect(lectura.formato).toMatch(/Bancolombia/);
    expect(lectura.movimientos).toHaveLength(5);
    expect(lectura.cabecera.saldoActual).toBe(5554);
  });

  it('un CSV transcrito puede traer arriba las sumas del banco', async () => {
    const { leerArchivoExtracto } = await import('../components/tesoreria/extracto');
    const texto = '# cuenta;550-1089\n# saldoAnterior;100.50\n# totalAbonos;20\n# totalCargos;5\n# saldoActual;115.50\nfecha;descripcion;valor\n2026-05-05;Pago;-5.00\n2026-05-06;Abono;20.00\n';
    const lectura = await leerArchivoExtracto({ name: 'mayo.csv', text: async () => texto });
    expect(lectura.cabecera).toEqual({ cuenta: '550-1089', saldoAnterior: 100.5, totalAbonos: 20, totalCargos: 5, saldoActual: 115.5 });
    expect(lectura.movimientos).toHaveLength(2);
    expect(lectura.errores).toEqual([]);
  });
});
