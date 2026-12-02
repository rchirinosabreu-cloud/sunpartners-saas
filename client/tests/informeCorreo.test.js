import { describe, it, expect } from 'vitest';
import { informeSemanaCorreo } from '../src/components/tesoreria/informeCorreo';

const datos = {
  lunes: '2026-11-23', domingo: '2026-11-29', total: 1500000,
  sinCerrar: [{ consecutivo: 2301, evento: 'Boda <Ana>' }], sinCostos: [],
  bloques: [{ terceroId: 't1', nombre: 'SONIDO & LUCES', arrastre: 200000, saldo: 1500000, cargos: [{ documentoId: 'd1', ss: 2301, documento: 'FC-0012', evento: 'Boda <Ana>', detalle: '', causado: 2000000, pagado: 500000, saldo: 1500000 }] }]
};

describe('informe semanal en versión para correo', () => {
  const { asunto, html, texto } = informeSemanaCorreo(datos);

  it('es un documento cerrado sobre sí mismo: sin hojas de estilo, sin enlaces y sin variables de color', () => {
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).not.toMatch(/<link|<script|<a |var\(--|class=/);
  });

  it('lleva la semana, cada proveedor con sus cargos completos y el total', () => {
    expect(asunto).toBe('Por pagar de la semana del 23/11/2026 al 29/11/2026');
    expect(html).toContain('Sonido &amp; Luces');
    expect(html).toContain('Boda &lt;Ana&gt;');
    expect(html).toContain('FC-0012');
    expect(html).toContain('$ 1.500.000');
    expect(html).toContain('Arrastra $ 200.000');
    expect(html).toContain('Eventos sin cerrar');
  });

  it('trae una versión en texto plano para pegar donde no se admite formato', () => {
    expect(texto).toContain('Sonido & Luces: $ 1.500.000');
    expect(texto).toContain('Total por pagar de la semana: $ 1.500.000');
  });
});
