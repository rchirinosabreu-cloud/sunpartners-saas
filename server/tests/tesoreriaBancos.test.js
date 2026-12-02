import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { estadoDe } = require('../src/tesoreria/bancos');

const mov = (fecha, extra = {}) => ({ fecha: new Date(`${fecha}T00:00:00Z`), descripcion: 'Pago proveedor', saldo: null, conciliacionId: null, ...extra });

describe('estado de una cuenta de banco frente a su extracto', () => {
  it('sin extracto pide cargarlo y no muestra saldo del banco', () => {
    const e = estadoDe([], 500);
    expect(e).toMatchObject({ paso: 'cargar', accion: 'Cargar extracto', detalle: 'sin extracto cargado', saldoBanco: null, diferencia: null });
  });

  it('con movimientos pendientes pide conciliar y cuenta cuántos faltan', () => {
    const e = estadoDe([mov('2026-01-05', { conciliacionId: 'a', saldo: 100 }), mov('2026-02-10', { saldo: 300 }), mov('2026-02-11', { saldo: 250 })], 400);
    expect(e).toMatchObject({ paso: 'conciliar', accion: 'Conciliar', detalle: '2 sin conciliar', movimientos: 3, conciliados: 1, pendientes: 2, saldoBanco: 250, saldoSistema: 400, diferencia: 150 });
    expect(e.meses).toEqual(['2026-01', '2026-02']);
  });

  it('si el extracto no trae saldo, el banco cuenta como cero (como en Qoda)', () => {
    const e = estadoDe([mov('2026-03-01', { conciliacionId: 'a' })], 200.5);
    expect(e).toMatchObject({ paso: 'listo', accion: 'Ver conciliación', detalle: 'conciliada', saldoBanco: 0, diferencia: 200.5 });
  });

  it('un cargo del banco sin imputar va primero', () => {
    const e = estadoDe([mov('2026-03-01', { descripcion: 'CUOTA MANEJO TRJ DEB' }), mov('2026-03-02')], 0);
    expect(e).toMatchObject({ paso: 'imputar', accion: 'Imputar cargos bancarios', detalle: '1 cargos sin imputar', cargosSinImputar: 1 });
  });
});
