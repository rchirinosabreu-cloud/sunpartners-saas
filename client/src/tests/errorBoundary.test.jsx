import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import ErrorBoundary from '../components/ErrorBoundary';

const Broken = () => { throw new Error('fallo de prueba'); };

describe('aviso de error en pantalla', () => {
  it('muestra la pantalla cuando no hay error', () => {
    render(<ErrorBoundary><p>Contenido</p></ErrorBoundary>);
    expect(screen.getByText('Contenido')).toBeInTheDocument();
  });

  it('si una pantalla falla, muestra un aviso con cómo seguir y no deja la página en blanco', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ErrorBoundary><Broken /></ErrorBoundary>);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Esta pantalla no se pudo mostrar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recargar' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir al inicio' })).toHaveAttribute('href', '/');
    expect(screen.queryByText('fallo de prueba')).not.toBeInTheDocument();
  });
});
