import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Dialog from '../components/ui/Dialog';
import Modal from '../components/ui/Modal';

describe('ventanas emergentes', () => {
  it('la ventana compartida cierra con Esc, con clic afuera y con la X, y no al hacer clic dentro', () => {
    const onClose = vi.fn();
    render(<Dialog onClose={onClose} title="Prueba"><p>Contenido</p></Dialog>);

    fireEvent.click(screen.getByText('Contenido'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    const backdrop = screen.getByRole('dialog').parentElement;
    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('con dos ventanas abiertas, Esc cierra solo la de arriba', () => {
    const closeBelow = vi.fn();
    const closeAbove = vi.fn();
    render(
      <>
        <Dialog onClose={closeBelow} title="Abajo">a</Dialog>
        <Modal isOpen onClose={closeAbove} title="Arriba">b</Modal>
      </>
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(closeAbove).toHaveBeenCalledTimes(1);
    expect(closeBelow).not.toHaveBeenCalled();
  });

  it('el aviso común también cierra con Esc', () => {
    const onClose = vi.fn();
    render(<Modal isOpen onClose={onClose} title="Aviso">texto</Modal>);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
