import { describe, it, expect } from 'vitest';
import { ordenarFilas, siguienteOrden } from '../src/components/tesoreria/orden';

const filas = [
  { nombre: 'bravo', total: 10, fecha: '2026-03-01' },
  { nombre: 'Alfa', total: 300, fecha: '2026-01-15' },
  { nombre: 'charlie', total: 25, fecha: null },
];

describe('orden de las tablas de tesorería', () => {
  it('sin campo deja las filas como llegaron', () => {
    expect(ordenarFilas(filas, { campo: null, asc: true })).toEqual(filas);
  });
  it('ordena texto sin distinguir mayúsculas y números como números', () => {
    expect(ordenarFilas(filas, { campo: 'nombre', asc: true }).map((f) => f.nombre)).toEqual(['Alfa', 'bravo', 'charlie']);
    expect(ordenarFilas(filas, { campo: 'total', asc: false }).map((f) => f.total)).toEqual([300, 25, 10]);
  });
  it('usa un valor calculado cuando la columna no es un campo directo', () => {
    const porLargo = ordenarFilas(filas, { campo: 'largo', asc: true }, { largo: (f) => f.nombre.length });
    expect(porLargo.map((f) => f.nombre)).toEqual(['Alfa', 'bravo', 'charlie']);
  });
  it('no cambia la lista original y deja los vacíos al comienzo al subir', () => {
    const copia = filas.slice();
    expect(ordenarFilas(filas, { campo: 'fecha', asc: true })[0].nombre).toBe('charlie');
    expect(filas).toEqual(copia);
  });
  it('el primer clic sube y el segundo invierte', () => {
    expect(siguienteOrden({ campo: null, asc: true }, 'total')).toEqual({ campo: 'total', asc: true });
    expect(siguienteOrden({ campo: 'total', asc: true }, 'total')).toEqual({ campo: 'total', asc: false });
  });
});

import { deducirFacturaPagada, formatoSS } from '../src/components/tesoreria/formato';
describe('egreso que nace de la ventana de cuentas por pagar', () => {
  const candidatas = [{ facturaId: 'a', pendiente: 100, linea: '01/02/2026 | Evento | $ 100' }, { facturaId: 'b', pendiente: 250, linea: '02/02/2026 | Evento | $ 250' }];
  it('deduce la factura pagada solo cuando es inequívoco', () => {
    expect(deducirFacturaPagada(candidatas, 'Pago de facturas:\n02/02/2026 | Evento | $ 250', 200)).toBe('b');
    expect(deducirFacturaPagada(candidatas, 'Pago', 100)).toBe('a');
    expect(deducirFacturaPagada(candidatas, 'Pago', 350)).toBe('');
    expect(deducirFacturaPagada([], 'Pago', 100)).toBe('');
  });
  it('escribe la SS con seis cifras', () => {
    expect(formatoSS(2323)).toBe('002323');
    expect(formatoSS(null)).toBe('—');
  });
});
