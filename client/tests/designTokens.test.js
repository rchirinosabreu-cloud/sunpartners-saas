import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// El color sale de un solo sitio: los tokens de src/index.css (y src/lib/brand.js para PDF y confeti).
// Esta prueba falla si una pantalla vuelve a escribir un color suelto o una fuente distinta.
const SRC = join(process.cwd(), 'src');
const ALLOWED = ['lib/brand.js', '.test.js', '.test.jsx'];

const files = (dir) => readdirSync(dir).flatMap((name) => {
  const full = join(dir, name);
  if (statSync(full).isDirectory()) return files(full);
  return /\.(jsx|js)$/.test(name) ? [full] : [];
});

describe('sistema visual', () => {
  const sources = files(SRC).filter((f) => !ALLOWED.some((a) => f.endsWith(a)));

  it('ninguna pantalla escribe colores sueltos en hexadecimal', () => {
    const found = sources.flatMap((f) => {
      const hits = readFileSync(f, 'utf8').match(/#[0-9a-fA-F]{6}\b/g) || [];
      return hits.map((h) => `${f.replace(SRC, 'src')}: ${h}`);
    });
    expect(found).toEqual([]);
  });

  it('ninguna pantalla fija una fuente por su cuenta', () => {
    const found = sources.filter((f) => /fontFamily|font-\[|Plus Jakarta|Playfair|DM Sans/.test(readFileSync(f, 'utf8')));
    expect(found.map((f) => f.replace(SRC, 'src'))).toEqual([]);
  });

  it('ninguna pantalla usa las cajas nativas del navegador (confirm, alert, prompt)', () => {
    const found = sources.filter((f) => /\b(?:window\.)?(?:confirm|alert|prompt)\(/.test(readFileSync(f, 'utf8')));
    expect(found.map((f) => f.replace(SRC, 'src'))).toEqual([]);
  });

  it('los colores de marca del código coinciden con los de la hoja de estilos', () => {
    const css = readFileSync(join(SRC, 'index.css'), 'utf8');
    const brand = readFileSync(join(SRC, 'lib/brand.js'), 'utf8');
    for (const [token, key] of [['--color-primary', 'primary'], ['--color-accent', 'accent'], ['--color-brand-deep', 'deep'], ['--color-brand-cream', 'cream']]) {
      const cssValue = css.match(new RegExp(`${token}:\\s*(#[0-9a-fA-F]{6})`))[1].toUpperCase();
      const jsValue = brand.match(new RegExp(`${key}:\\s*'(#[0-9a-fA-F]{6})'`))[1].toUpperCase();
      expect(jsValue).toBe(cssValue);
    }
  });
});
