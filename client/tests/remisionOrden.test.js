import { describe, expect, it } from 'vitest';
import { textoRemision } from '../src/components/tesoreria/remision';

describe('remisión en la orden de tesorería', () => {
  it('sin mesa de trabajo lo dice', () => {
    expect(textoRemision(null)).toBe('Sin mesa de trabajo todavía');
    expect(textoRemision({ existe: false, renglones: 0, unidades: 0 })).toBe('Sin mesa de trabajo todavía');
  });

  it('resume renglones y unidades, en singular cuando es uno', () => {
    expect(textoRemision({ existe: true, renglones: 4, unidades: 19 })).toBe('4 renglones · 19 unidades');
    expect(textoRemision({ existe: true, renglones: 1, unidades: 1 })).toBe('1 renglón · 1 unidad');
  });
});
