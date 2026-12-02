import { describe, expect, it, vi } from 'vitest';
import {
  MODULES, EXTRAS, PERMISSION_KEYS, presetPermissions, effectivePermissions, hasPermission,
  sanitizePermissions, requirePermission, requireAdmin, todoElEquipo, permissionCatalog
} from '../src/permissions';

const run = (middleware, req) => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res) };
  const next = vi.fn();
  middleware(req, res, next);
  return { res, next };
};

describe('permisos que trae cada rol', () => {
  it('el administrador entra a todo, también a lo que no tiene guardado', () => {
    const permissions = effectivePermissions({ role: 'ADMIN', modulePermissions: { cotizaciones: false } });
    for (const key of PERMISSION_KEYS) expect(permissions[key]).toBe(true);
  });

  it('quien no tiene nada guardado conserva exactamente lo que su rol permitía antes de este sistema', () => {
    expect(effectivePermissions({ role: 'EDITOR', modulePermissions: null })).toEqual({
      cotizaciones: true, tareas: true, inventario: true, comercial: true, clientes: true, crm: false, equipo: true, tesoreria: false,
      'cotizaciones-todas': false, 'inventario-borrar': true, 'clientes-borrar': false, 'tareas-borrar': true,
      'tesoreria-registrar': false, 'tesoreria-anular': false
    });
    expect(effectivePermissions({ role: 'CONSULTOR', modulePermissions: null })).toEqual({
      cotizaciones: false, tareas: true, inventario: true, comercial: true, clientes: true, crm: false, equipo: false, tesoreria: false,
      'cotizaciones-todas': false, 'inventario-borrar': false, 'clientes-borrar': false, 'tareas-borrar': false,
      'tesoreria-registrar': false, 'tesoreria-anular': false
    });
  });

  it('lo guardado en la persona manda sobre lo que trae su rol', () => {
    const user = { role: 'CONSULTOR', modulePermissions: { cotizaciones: true, clientes: false } };
    expect(hasPermission(user, 'cotizaciones')).toBe(true);
    expect(hasPermission(user, 'clientes')).toBe(false);
    expect(hasPermission(user, 'tareas')).toBe(true);
  });

  it('un rol o un permiso desconocido no concede nada', () => {
    expect(hasPermission({ role: 'OTRO', modulePermissions: null }, 'clientes')).toBe(false);
    expect(hasPermission({ role: 'EDITOR', modulePermissions: null }, 'no-existe')).toBe(false);
    expect(hasPermission(null, 'clientes')).toBe(false);
  });
});

describe('lo que se guarda desde Equipo', () => {
  it('solo acepta claves del catálogo y valores verdadero o falso', () => {
    expect(sanitizePermissions({ cotizaciones: true, clientes: 'sí', admin: true, __proto__: { x: 1 } })).toEqual(
      expect.objectContaining({ cotizaciones: true, clientes: false })
    );
    expect(sanitizePermissions({ admin: true })).not.toHaveProperty('admin');
  });

  it('una casilla extra no queda marcada si su módulo no lo está', () => {
    const saved = sanitizePermissions({ cotizaciones: false, 'cotizaciones-todas': true, tareas: true, 'tareas-borrar': true });
    expect(saved['cotizaciones-todas']).toBe(false);
    expect(saved['tareas-borrar']).toBe(true);
  });

  it('devuelve null cuando no llega un objeto, para que valga lo del rol', () => {
    expect(sanitizePermissions(undefined)).toBeNull();
    expect(sanitizePermissions('todo')).toBeNull();
    expect(sanitizePermissions([])).toBeNull();
  });
});

describe('guardianes de ruta', () => {
  it('deja pasar a quien tiene el permiso', () => {
    const { next } = run(requirePermission('clientes'), { user: { role: 'CONSULTOR', modulePermissions: null } });
    expect(next).toHaveBeenCalled();
  });

  it('con varios permisos basta tener uno', () => {
    const { next } = run(requirePermission('clientes', 'cotizaciones'), { user: { role: 'CONSULTOR', modulePermissions: { clientes: false, cotizaciones: true } } });
    expect(next).toHaveBeenCalled();
  });

  it('responde 403 a quien no lo tiene', () => {
    const { res, next } = run(requirePermission('cotizaciones'), { user: { role: 'CONSULTOR', modulePermissions: null } });
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('no se puede declarar un guardián con un permiso que el catálogo no conoce', () => {
    expect(() => requirePermission('inventado')).toThrow();
  });

  it('requireAdmin solo deja pasar al administrador', () => {
    expect(run(requireAdmin, { user: { role: 'ADMIN' } }).next).toHaveBeenCalled();
    expect(run(requireAdmin, { user: { role: 'EDITOR', modulePermissions: { equipo: true } } }).res.status).toHaveBeenCalledWith(403);
  });

  it('todoElEquipo deja pasar a cualquier sesión con rol conocido', () => {
    expect(run(todoElEquipo, { user: { role: 'CONSULTOR' } }).next).toHaveBeenCalled();
    expect(run(todoElEquipo, { user: { role: 'OTRO' } }).res.status).toHaveBeenCalledWith(403);
  });
});

describe('catálogo para la pantalla de Equipo', () => {
  it('trae módulos, casillas extra y lo que propone cada rol', () => {
    const catalog = permissionCatalog();
    expect(catalog.modules.map((m) => m.key)).toEqual(MODULES.map((m) => m.key));
    expect(catalog.extras.map((e) => e.key)).toEqual(EXTRAS.map((e) => e.key));
    expect(catalog.presets.CONSULTOR.cotizaciones).toBe(false);
    expect(catalog.presets.ADMIN.cotizaciones).toBe(true);
    expect(presetPermissions('EDITOR')).toEqual(catalog.presets.EDITOR);
  });
});
