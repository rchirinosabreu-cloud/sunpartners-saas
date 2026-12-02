import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';

vi.mock('axios');
const sesion = vi.hoisted(() => ({ user: null }));
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: sesion.user }) }));

import Avisos from '../src/components/Avisos';

const pintar = () => render(<MemoryRouter><Avisos /></MemoryRouter>);
const campana = () => screen.getByRole('button', { name: /Avisos/ });

beforeEach(() => { axios.get.mockReset(); });

describe('campana de avisos', () => {
  it('a quien no tiene Tesorería no le pide ni le muestra avisos de Tesorería', async () => {
    sesion.user = { role: 'CONSULTOR', permissions: { cotizaciones: true } };
    pintar();
    expect(axios.get).not.toHaveBeenCalled();
    expect(screen.queryByTestId('avisos-punto')).toBeNull();
    fireEvent.click(campana());
    expect(screen.getByText('No tienes avisos pendientes.')).toBeInTheDocument();
  });

  it('a quien tiene Tesorería le marca el punto y lista cada aviso con su enlace', async () => {
    sesion.user = { role: 'CONSULTOR', permissions: { tesoreria: true } };
    axios.get.mockResolvedValue({ data: { avisos: [{ clave: 'cartera', titulo: 'Cartera vencida', detalle: '2 clientes tienen cartera de más de 60 días.', destino: '/tesoreria?seccion=cobrar' }] } });
    pintar();
    await waitFor(() => expect(screen.getByTestId('avisos-punto')).toBeInTheDocument());
    expect(axios.get).toHaveBeenCalledWith('/api/tesoreria/avisos', { withCredentials: true });
    expect(campana()).toHaveAccessibleName('Avisos: 1 pendiente');
    fireEvent.click(campana());
    expect(screen.getByText('2 clientes tienen cartera de más de 60 días.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Cartera vencida/ })).toHaveAttribute('href', '/tesoreria?seccion=cobrar');
  });

  it('si la consulta falla, la campana queda sin avisos y no rompe la pantalla', async () => {
    sesion.user = { role: 'ADMIN' };
    axios.get.mockRejectedValue(new Error('sin red'));
    pintar();
    await waitFor(() => expect(axios.get).toHaveBeenCalled());
    fireEvent.click(campana());
    expect(screen.getByText('No tienes avisos pendientes.')).toBeInTheDocument();
  });
});
