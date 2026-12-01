import { describe, it, expect } from 'vitest';
const { contactIdOrNull } = require('../src/utils/quotationInput');

describe('contacto de una cotización', () => {
  it('un cliente sin contactos llega con texto vacío y se guarda sin contacto', () => {
    expect(contactIdOrNull('')).toBeNull();
    expect(contactIdOrNull(undefined)).toBeNull();
    expect(contactIdOrNull(null)).toBeNull();
  });
  it('un contacto elegido se conserva', () => {
    expect(contactIdOrNull('abc-123')).toBe('abc-123');
  });
});
