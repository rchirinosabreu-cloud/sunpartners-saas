import { describe, it, expect } from 'vitest';
const { testDatabaseName } = require('../src/utils/testDatabase');

describe('las pruebas que escriben datos solo aceptan una base de pruebas', () => {
  it('acepta nombres terminados en _ci, _test o e2e', () => {
    expect(testDatabaseName('postgresql://u:p@localhost:5432/eventsuite_ci')).toBe('eventsuite_ci');
    expect(testDatabaseName('postgresql://u@127.0.0.1:5433/e2e')).toBe('e2e');
    expect(testDatabaseName('postgresql://u@h/app_test?schema=public')).toBe('app_test');
  });
  it('rechaza producción, el demo y lo que no se puede leer', () => {
    expect(testDatabaseName('postgresql://u:p@host.railway.internal:5432/railway')).toBeNull();
    expect(testDatabaseName('postgresql://nadie:nadie@127.0.0.1:1/ninguna')).toBeNull();
    expect(testDatabaseName('')).toBeNull();
  });
});
