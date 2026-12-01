import React from 'react';
import { createPortal } from 'react-dom';
import { useDialogDismiss, useBackdropClose } from './Dialog';

const Modal = ({ isOpen, onClose, title, children, type = 'info', action = null, showFooter = true, zIndexClass = "z-[100]", maxWidthClass = "max-w-md" }) => {
  useDialogDismiss(isOpen, onClose);
  const backdrop = useBackdropClose(onClose);
  if (!isOpen) return null;

  const typeStyles = {
    info: 'border-primary',
    error: 'border-red-500',
    success: 'border-green-500',
    warning: 'border-brand-alert'
  };

  const iconMap = {
    info: 'info',
    error: 'error',
    success: 'check_circle',
    warning: 'warning'
  };

  return createPortal(
    <div
      className={`fixed inset-0 ${zIndexClass} flex items-center justify-center p-4 bg-zinc-900/60 backdrop-blur-sm animate-in fade-in duration-200 font-body`}
      {...backdrop}
    >
      <div
        className={`bg-white border border-border-color border-t-2 ${typeStyles[type]} w-full ${maxWidthClass} rounded-lg shadow-xl overflow-hidden animate-in zoom-in-95 duration-200`}
        role="dialog"
        aria-modal="true"
      >
        <div className="p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${type === 'error' ? 'bg-red-50' : type === 'success' ? 'bg-green-50' : type === 'warning' ? 'bg-amber-50' : 'bg-blue-50'}`}>
              <span className={`material-symbols-outlined text-[22px] ${type === 'error' ? 'text-red-500' : type === 'success' ? 'text-green-500' : type === 'warning' ? 'text-brand-alert' : 'text-primary'}`}>
                {iconMap[type]}
              </span>
            </div>
            <h3 className="ui-section-title">{title}</h3>
          </div>
          <div className="text-sm text-zinc-600 leading-relaxed">
            {children}
          </div>
        </div>
        {showFooter && (
        <div className="bg-zinc-50 px-6 py-4 flex items-center justify-end gap-2 border-t border-border-color">
          {action ? (
            <>
              <button
                onClick={onClose}
                className="ui-btn ui-btn-secondary"
              >
                Cancelar
              </button>
              <button
                disabled={action.disabled}
                onClick={action.onClick}
                className={`ui-btn text-white ${action.color === 'danger' ? 'bg-red-600 hover:bg-red-700 shadow-red-200' : 'bg-primary hover:opacity-90 shadow-primary/20'}`}
              >
                {action.label}
              </button>
            </>
          ) : (
            <button
              onClick={onClose}
              className="ui-btn ui-btn-primary"
            >
              Entendido
            </button>
          )}
        </div>
        )}
      </div>
    </div>,
    document.body
  );
};

export default Modal;
