import { describe, it, expect } from 'vitest';
import { finanzasDeLaCotizacion } from '../src/components/tesoreria/finanzasCotizacion';

const detalle = (resumen, evento = {}, documentos = [{ anulado: false }]) => ({ resumen, evento: { cotizado: 1000, estado: 'EN PRODUCCIÓN', ...evento }, documentos });

describe('estado financiero dentro de la cotización', () => {
  it('toma las cifras de tesorería y calcula lo que falta por facturar y el margen', () => {
    const f = finanzasDeLaCotizacion(detalle({ facturado: 800, cartera: 300, costos: 500, porPagar: 120, resultado: 300 }));
    expect(f).toEqual({ hayMovimientos: true, estado: 'EN PRODUCCIÓN', cotizado: 1000, facturado: 800, porFacturar: 200, porCobrar: 300, costos: 500, porPagar: 120, resultado: 300, margen: 37.5 });
  });

  it('sin facturación no inventa un margen, y facturar de más no deja un pendiente negativo', () => {
    expect(finanzasDeLaCotizacion(detalle({ facturado: 0, costos: 50, resultado: -50 })).margen).toBeNull();
    expect(finanzasDeLaCotizacion(detalle({ facturado: 1200, resultado: 1200 })).porFacturar).toBe(0);
  });

  it('solo cuenta como movimiento lo que no está anulado, y avisa si la orden está anulada', () => {
    expect(finanzasDeLaCotizacion(detalle({}, {}, [{ anulado: true }])).hayMovimientos).toBe(false);
    expect(finanzasDeLaCotizacion(detalle({}, { anulada: true })).estado).toBe('ANULADA');
    expect(finanzasDeLaCotizacion(null)).toBeNull();
  });
});
