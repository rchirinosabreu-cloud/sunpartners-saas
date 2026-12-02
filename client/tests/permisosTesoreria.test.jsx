// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

const sesion = vi.hoisted(() => ({ user: null }));
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: sesion.user }) }));

import { permisosTesoreria, SiRegistra, SiAnula } from '../src/components/tesoreria/permisos';

const persona = (permisos) => ({ role: 'CONSULTOR', permissions: { tesoreria: true, ...permisos } });

describe('permisos dentro de Tesorería', () => {
  it('quien solo tiene Tesorería consulta: ni registra ni anula', () => {
    expect(permisosTesoreria(persona({}))).toEqual({ registra: false, anula: false, soloConsulta: true });
  });

  it('registrar y anular son casillas separadas', () => {
    expect(permisosTesoreria(persona({ 'tesoreria-registrar': true }))).toEqual({ registra: true, anula: false, soloConsulta: false });
    expect(permisosTesoreria(persona({ 'tesoreria-anular': true }))).toEqual({ registra: false, anula: true, soloConsulta: false });
  });

  it('el administrador puede todo y sin sesión no se puede nada', () => {
    expect(permisosTesoreria({ role: 'ADMIN' })).toEqual({ registra: true, anula: true, soloConsulta: false });
    expect(permisosTesoreria(null)).toEqual({ registra: false, anula: false, soloConsulta: true });
  });

  it('los botones de registrar y de anular solo se pintan a quien tiene su casilla', () => {
    const pintar = (permisos) => {
      sesion.user = persona(permisos);
      return render(<><SiRegistra><button type="button">Nuevo documento</button></SiRegistra><SiAnula><button type="button">Anular</button></SiAnula></>);
    };
    let pantalla = pintar({});
    expect(screen.queryByText('Nuevo documento')).toBeNull();
    expect(screen.queryByText('Anular')).toBeNull();
    pantalla.unmount();
    pantalla = pintar({ 'tesoreria-registrar': true });
    expect(screen.getByText('Nuevo documento')).toBeInTheDocument();
    expect(screen.queryByText('Anular')).toBeNull();
    pantalla.unmount();
    pintar({ 'tesoreria-registrar': true, 'tesoreria-anular': true });
    expect(screen.getByText('Anular')).toBeInTheDocument();
  });
});
