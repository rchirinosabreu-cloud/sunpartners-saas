import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { confirmDialog } from './ConfirmDialog';

// Ventana única de la plataforma. Todas las ventanas emergentes pasan por aquí para que
// se comporten igual: cierran con Esc, con clic afuera y con la X, y comparten ancho y cabecera.
const openDialogs = [];
let overflowBeforeDialogs = '';

export const useDialogDismiss = (isOpen, onClose) => {
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    if (!isOpen) return undefined;
    const token = {};
    openDialogs.push(token);
    const onKey = (event) => {
      // Solo responde la ventana de más arriba cuando hay varias abiertas.
      if (event.key === 'Escape' && openDialogs[openDialogs.length - 1] === token) {
        event.stopPropagation();
        closeRef.current?.();
      }
    };
    document.addEventListener('keydown', onKey);
    // El valor original se guarda una sola vez, al abrir la primera ventana.
    if (openDialogs.length === 1) overflowBeforeDialogs = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      openDialogs.splice(openDialogs.indexOf(token), 1);
      if (openDialogs.length === 0) document.body.style.overflow = overflowBeforeDialogs;
    };
  }, [isOpen]);
};

// Cierra solo si el clic empezó y terminó en el fondo (no al soltar una selección de texto afuera).
export const useBackdropClose = (onClose) => {
  const startedOnBackdrop = useRef(false);
  return {
    onMouseDown: (event) => { startedOnBackdrop.current = event.target === event.currentTarget; },
    onClick: (event) => {
      if (startedOnBackdrop.current && event.target === event.currentTarget) onClose?.();
      startedOnBackdrop.current = false;
    },
  };
};

// Para formularios: si se escribió algo, cerrar sin guardar pide confirmación. Devuelve el cierre con aviso
// y lo que la ventana necesita para enterarse de que se escribió (prop onEdit de Dialog).
export const useCierreConAviso = (onClose) => {
  const tocado = useRef(false);
  const cerrar = async () => {
    if (tocado.current && !(await confirmDialog({ title: 'Datos sin guardar', message: 'Hay datos sin guardar. ¿Cerrar de todas formas?', confirmLabel: 'Cerrar', danger: false }))) return;
    onClose?.();
  };
  return { cerrar, alEditar: () => { tocado.current = true; } };
};

const SIZES = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' };

const Dialog = ({ isOpen = true, onClose, title, subtitle, icon, size = 'lg', zIndexClass = 'z-[110]', footer, onEdit, children }) => {
  useDialogDismiss(isOpen, onClose);
  const backdrop = useBackdropClose(onClose);
  if (!isOpen) return null;

  return createPortal(
    <div
      className={`fixed inset-0 ${zIndexClass} flex items-center justify-center p-4 bg-zinc-900/50 backdrop-blur-sm animate-in fade-in duration-200 font-body`}
      {...backdrop}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        className={`flex max-h-[90vh] w-full ${SIZES[size] || SIZES.lg} flex-col overflow-hidden rounded-lg border border-border-color bg-white shadow-xl animate-in zoom-in-95 duration-200`}
      >
        <header className="flex items-start justify-between gap-4 border-b border-border-color px-6 py-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {icon && <span className="material-symbols-outlined text-primary text-[22px]" aria-hidden="true">{icon}</span>}
            <div className="min-w-0">
              <h3 className="ui-section-title">{title}</h3>
              {subtitle && <p className="ui-page-subtitle" style={{ marginTop: 2 }}>{subtitle}</p>}
            </div>
          </div>
          <button type="button" onClick={onClose} className="ui-icon-btn shrink-0" aria-label="Cerrar">
            <span className="material-symbols-outlined">close</span>
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-5" onInput={onEdit} onChange={onEdit}>{children}</div>
        {footer && <footer className="flex items-center justify-end gap-2 border-t border-border-color bg-zinc-50 px-6 py-4 shrink-0">{footer}</footer>}
      </div>
    </div>,
    document.body
  );
};

export default Dialog;
