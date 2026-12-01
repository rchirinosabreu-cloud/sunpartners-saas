import { describe, expect, it, vi } from 'vitest';
import { BASELINE, planMigration, deployMigrations } from '../scripts/deployMigrations';

describe('plan de migraciones al desplegar', () => {
  it('en una base vacía aplica todas las migraciones desde cero', () => {
    expect(planMigration({ hasMigrationsTable: false, tableCount: 0 })).toEqual(['deploy']);
  });

  it('en una base que ya tiene tablas pero no historial, primero marca la base como aplicada', () => {
    expect(planMigration({ hasMigrationsTable: false, tableCount: 18 })).toEqual(['baseline', 'deploy']);
  });

  it('en una base con historial solo aplica lo pendiente', () => {
    expect(planMigration({ hasMigrationsTable: true, tableCount: 18 })).toEqual(['deploy']);
  });
});

describe('ejecución de las migraciones', () => {
  it('nunca usa db push ni comandos que borren datos', async () => {
    const run = vi.fn();
    await deployMigrations({ inspect: async () => ({ hasMigrationsTable: false, tableCount: 18 }), run, log: () => {} });
    expect(run.mock.calls.map(([args]) => args.join(' '))).toEqual([
      `migrate resolve --applied ${BASELINE} --schema=prisma/schema.prisma`,
      'migrate deploy --schema=prisma/schema.prisma'
    ]);
  });

  it('si la base ya tiene historial no vuelve a marcar la base', async () => {
    const run = vi.fn();
    await deployMigrations({ inspect: async () => ({ hasMigrationsTable: true, tableCount: 18 }), run, log: () => {} });
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][0][1]).toBe('deploy');
  });

  it('si un paso falla, se detiene y propaga el error', async () => {
    const run = vi.fn(() => { throw new Error('fallo'); });
    await expect(deployMigrations({ inspect: async () => ({ hasMigrationsTable: false, tableCount: 3 }), run, log: () => {} })).rejects.toThrow('fallo');
    expect(run).toHaveBeenCalledTimes(1);
  });
});
