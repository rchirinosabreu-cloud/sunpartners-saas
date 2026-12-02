import { describe, expect, it } from 'vitest';
import { armarAvisos } from '../src/tesoreria/avisos';

const nada = { eventos: { sinCerrar: 0, sinCerrarMeses: 0 }, cartera: { filas: [] }, cajaMenor: { configurada: false } };

describe('avisos de tesorería', () => {
  it('sin pendientes no hay avisos', () => {
    expect(armarAvisos(nada)).toEqual([]);
  });

  it('avisa las órdenes de meses vencidos que siguen abiertas', () => {
    const [aviso] = armarAvisos({ ...nada, eventos: { sinCerrar: 3, sinCerrarMeses: 2 } });
    expect(aviso).toEqual({ clave: 'ordenes', titulo: 'Órdenes sin cerrar', detalle: '3 órdenes de 2 meses vencidos siguen abiertas.', destino: '/tesoreria?seccion=eventos' });
    expect(armarAvisos({ ...nada, eventos: { sinCerrar: 1, sinCerrarMeses: 1 } })[0].detalle).toBe('1 orden de 1 mes vencido sigue abierta.');
  });

  it('avisa la cartera de más de 60 días contando clientes, sin valores', () => {
    const cartera = { filas: [{ nombre: 'A', mas: 500000, total: 900000 }, { nombre: 'B', mas: 0, total: 100000 }, { nombre: 'C', mas: 1, total: 1 }] };
    const avisos = armarAvisos({ ...nada, cartera });
    expect(avisos).toEqual([{ clave: 'cartera', titulo: 'Cartera vencida', detalle: '2 clientes tienen cartera de más de 60 días.', destino: '/tesoreria?seccion=cobrar' }]);
    expect(JSON.stringify(avisos)).not.toMatch(/500000|900000/);
  });

  it('avisa el reembolso de caja menor cuando venció el plazo o se llegó al tope del fondo', () => {
    const politica = { reposicionPctEjecutado: 0.8 };
    const vencido = armarAvisos({ ...nada, cajaMenor: { configurada: true, politica, reloj: { dias: 4, pct: 0.3 } } });
    expect(vencido).toEqual([{ clave: 'caja', titulo: 'Caja menor', detalle: 'El plazo para pedir el reembolso venció hace 4 días.', destino: '/tesoreria?seccion=caja' }]);
    const tope = armarAvisos({ ...nada, cajaMenor: { configurada: true, politica, reloj: { dias: -2, pct: 0.85 } } });
    expect(tope[0].detalle).toBe('El fondo ya llegó al tope de gasto: toca pedir el reembolso.');
    expect(armarAvisos({ ...nada, cajaMenor: { configurada: true, politica, reloj: { dias: -2, pct: 0.3 } } })).toEqual([]);
    expect(armarAvisos({ ...nada, cajaMenor: { configurada: true, politica, reloj: null } })).toEqual([]);
  });

  it('los ordena: cartera, órdenes y caja menor', () => {
    const avisos = armarAvisos({ eventos: { sinCerrar: 1, sinCerrarMeses: 1 }, cartera: { filas: [{ mas: 10 }] }, cajaMenor: { configurada: true, politica: { reposicionPctEjecutado: 0.8 }, reloj: { dias: 1, pct: 0 } } });
    expect(avisos.map((a) => a.clave)).toEqual(['cartera', 'ordenes', 'caja']);
  });
});
