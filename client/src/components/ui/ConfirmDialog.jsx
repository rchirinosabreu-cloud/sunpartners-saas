import { useEffect, useState } from 'react';
import Modal from './Modal';

// Confirmaciones dentro de la plataforma. Reemplaza a window.confirm: nunca usar las cajas
// nativas del navegador. Uso: if (!(await confirmDialog({ title, message }))) return;
let showRequest = null;

// eslint-disable-next-line react-refresh/only-export-components
export const confirmDialog = ({ title = 'Confirmar', message, confirmLabel = 'Eliminar', danger = true } = {}) =>
  new Promise((resolve) => {
    if (!showRequest) { resolve(false); return; }
    showRequest({ title, message, confirmLabel, danger, resolve });
  });

export const ConfirmHost = () => {
  const [request, setRequest] = useState(null);

  useEffect(() => {
    showRequest = setRequest;
    return () => { showRequest = null; };
  }, []);

  const answer = (value) => {
    request?.resolve(value);
    setRequest(null);
  };

  return (
    <Modal
      isOpen={Boolean(request)}
      onClose={() => answer(false)}
      title={request?.title}
      type={request?.danger ? 'warning' : 'info'}
      zIndexClass="z-[130]"
      action={{ label: request?.confirmLabel, color: request?.danger ? 'danger' : 'primary', onClick: () => answer(true) }}
    >
      {request?.message}
    </Modal>
  );
};
