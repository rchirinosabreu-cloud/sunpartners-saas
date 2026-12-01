import { Component } from 'react';

// Si una pantalla falla al dibujarse, React la desmonta entera y deja la página en blanco.
// Este componente atrapa ese error y muestra un aviso con dos salidas. El detalle técnico va a la consola,
// no a la persona. `resetKey` (la dirección actual) limpia el aviso al navegar a otra pantalla.
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false, resetKey: props.resetKey };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  static getDerivedStateFromProps(props, state) {
    if (props.resetKey !== state.resetKey) return { failed: false, resetKey: props.resetKey };
    return null;
  }

  componentDidCatch(error, info) {
    console.error('[EventSuite] Error al mostrar la pantalla:', error, info?.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="flex-1 flex items-center justify-center p-8 min-h-[60vh] font-body">
        <div className="max-w-md w-full bg-white border-2 border-zinc-100 rounded-xl shadow-sm p-8 text-center">
          <span className="material-symbols-outlined text-[40px] text-[#FBAE17]" aria-hidden="true">error</span>
          <h2 className="font-display text-xl font-black tracking-tight text-zinc-900 mt-3">Esta pantalla no se pudo mostrar</h2>
          <p className="text-[13px] text-zinc-500 font-semibold mt-2">
            Tus datos están guardados. Recarga la página; si vuelve a pasar, avísale a quien administra la plataforma y dile en qué pantalla estabas.
          </p>
          <div className="flex justify-center gap-3 mt-6">
            <a href="/" className="px-6 py-3 rounded-lg text-[11px] font-black tracking-widest text-zinc-500 hover:bg-zinc-100">Ir al inicio</a>
            <button type="button" onClick={() => window.location.reload()} className="bg-primary text-white px-8 py-3 rounded-lg text-[11px] font-black tracking-widest hover:opacity-90 shadow-lg">Recargar</button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
