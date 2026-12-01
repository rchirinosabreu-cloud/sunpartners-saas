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
