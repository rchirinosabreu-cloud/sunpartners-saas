import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const Login = () => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(identifier, password);
      navigate('/');
    } catch (err) {
      setError('Credenciales incorrectas. Por favor, intenta de nuevo.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-background-light min-h-screen flex font-body">
      {/* Left Side: Brand Panel */}
      <div className="hidden lg:flex lg:w-1/2 bg-background-dark flex-col items-center justify-center p-6 relative overflow-hidden">
        {/* Subtle background pattern */}
        <div
          className="absolute inset-0 opacity-10 pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(#a1a1aa 1px, transparent 1px)',
            backgroundSize: '32px 32px'
          }}
        ></div>

        <div className="z-10 flex flex-col items-center text-center max-w-md">
          {/* Brand Name */}
          <h1 className="font-display text-4xl font-semibold text-brand-cream mb-3">
            Sun Partners
          </h1>

          {/* Subtitle / Version */}
          <p className="text-brand-cream/70 text-base leading-relaxed">
            EventSuite<br/>Cotizaciones, bodega y logística de eventos
          </p>
        </div>

        {/* Footer info on left panel */}
        <div className="absolute bottom-8 left-8 text-brand-cream/50 text-[13px]">
          Sun Partners Global Logistic S.A.S.
        </div>
      </div>

      {/* Right Side: Login Form */}
      <div className="w-full lg:w-1/2 bg-background-light flex flex-col items-center justify-center p-8 sm:p-6 border-l border-border-color">
        {/* Mobile Logo */}
        <div className="lg:hidden flex flex-col items-center mb-6">
          <div className="w-12 h-12 bg-primary rounded flex items-center justify-center mb-4">
            <span className="material-symbols-outlined text-white text-2xl fill">
              architecture
            </span>
          </div>
          <h1 className="text-text-dark text-2xl font-bold tracking-tight">
            Sun Partners
          </h1>
        </div>

        {/* Form Container */}
        <div className="w-full max-w-[320px]">
          <div className="mb-8">
            <h2 className="text-text-dark text-2xl font-semibold mb-2">Iniciar Sesión</h2>
            <p className="text-text-muted text-base">Ingresa tus credenciales para continuar.</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Identifier Input */}
            <div className="space-y-1.5">
              <label className="block text-[13px] font-medium text-text-dark" htmlFor="identifier">
                Usuario o Correo
              </label>
              <input
                id="identifier"
                type="text"
                required
                className="block w-full h-[44px] px-3 py-2 bg-background-light border border-border-color rounded text-base text-text-dark placeholder:text-text-muted transition-colors"
                placeholder="admin o email@ejemplo.com"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
              />
            </div>

            {/* Password Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-[13px] font-medium text-text-dark" htmlFor="password">
                  Contraseña
                </label>
                <a className="text-[13px] font-medium text-text-muted hover:text-primary transition-colors" href="#">
                  ¿Olvidaste tu contraseña?
                </a>
              </div>
              <input
                id="password"
                type="password"
                required
                className="block w-full h-[44px] px-3 py-2 bg-background-light border border-border-color rounded text-base text-text-dark placeholder:text-text-muted transition-colors"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {/* Error Message */}
            {error && (
              <p className="text-[13px] text-alert font-medium mt-1">{error}</p>
            )}

            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full h-[44px] flex items-center justify-center bg-primary hover:bg-primary-hover text-white font-semibold text-sm rounded transition-colors disabled:opacity-50"
              >
                {loading ? 'Ingresando...' : 'Ingresar'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default Login;
