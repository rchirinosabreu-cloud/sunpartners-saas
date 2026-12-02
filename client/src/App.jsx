import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import AppLayout from './components/AppLayout';
import { can } from './lib/permissions';
import ErrorBoundary from './components/ErrorBoundary';
import { ConfirmHost } from './components/ui/ConfirmDialog';

// Cada pantalla viaja en su propio archivo y se descarga cuando se abre.
const Login = lazy(() => import('./pages/Login'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Inventory = lazy(() => import('./pages/Inventory'));
const InventoryCommercial = lazy(() => import('./pages/InventoryCommercial'));
const Clients = lazy(() => import('./pages/Clients'));
const Tesoreria = lazy(() => import('./pages/Tesoreria'));
const Crm = lazy(() => import('./pages/Crm'));
const QuotationList = lazy(() => import('./pages/QuotationList'));
const QuotationDetail = lazy(() => import('./pages/QuotationDetail'));
const Planner = lazy(() => import('./pages/Planner'));
const NewQuotation = lazy(() => import('./pages/NewQuotation'));
const PublicQuotation = lazy(() => import('./pages/PublicQuotation'));
const Profile = lazy(() => import('./pages/Profile'));
const TeamSettings = lazy(() => import('./pages/TeamSettings'));
const Kanban = lazy(() => import('./pages/Kanban'));

const ScreenLoading = () => (
  <div className="flex items-center justify-center min-h-screen font-body text-zinc-400" role="status">Cargando…</div>
);

// Un error en una pantalla muestra un aviso; al cambiar de dirección el aviso se limpia.
const Screens = ({ children }) => {
  const location = useLocation();
  return (
    <ErrorBoundary resetKey={location.pathname}>
      <Suspense fallback={<ScreenLoading />}>{children}</Suspense>
    </ErrorBoundary>
  );
};

const ProtectedRoute = ({ children, permission, redirectPath = "/" }) => {
  const { user, loading } = useAuth();

  if (loading) return <div className="flex items-center justify-center min-h-screen font-body text-zinc-400">Autenticando sesión...</div>;
  if (!user) return <Navigate to="/login" />;

  if (permission && !can(user, permission)) {
    return <Navigate to={redirectPath} state={{ accessDenied: true }} replace />;
  }

  return children;
};

const App = () => {
  return (
    <AuthProvider>
      <ConfirmHost />
      <BrowserRouter>
        <Screens>
        <Routes>
          <Route path="/login" element={<Login />} />

          {/* Public Routes */}
          <Route path="/q/:hash" element={<PublicQuotation />} />

          {/* Protected Internal Routes */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="inventario" element={<ProtectedRoute permission="inventario"><Inventory /></ProtectedRoute>} />
            <Route path="comercial" element={<ProtectedRoute permission="comercial"><InventoryCommercial /></ProtectedRoute>} />
            <Route path="clientes" element={<ProtectedRoute permission="clientes"><Clients /></ProtectedRoute>} />
            <Route path="tesoreria" element={<ProtectedRoute permission="tesoreria"><Tesoreria /></ProtectedRoute>} />
            <Route path="crm" element={<ProtectedRoute permission="crm"><Crm /></ProtectedRoute>} />
            <Route
              path="cotizaciones"
              element={
                <ProtectedRoute permission="cotizaciones">
                  <QuotationList />
                </ProtectedRoute>
              }
            />
            <Route
              path="cotizaciones/nueva"
              element={
                <ProtectedRoute permission="cotizaciones">
                  <NewQuotation />
                </ProtectedRoute>
              }
            />
            <Route
              path="cotizaciones/editar/:id"
              element={
                <ProtectedRoute permission="cotizaciones">
                  <NewQuotation />
                </ProtectedRoute>
              }
            />
            <Route
              path="cotizaciones/:id"
              element={
                <ProtectedRoute permission="cotizaciones">
                  <QuotationDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="cotizaciones/:id/planeador"
              element={
                <ProtectedRoute permission="cotizaciones">
                  <Planner />
                </ProtectedRoute>
              }
            />
            <Route path="tasks" element={<ProtectedRoute permission="tareas"><Kanban /></ProtectedRoute>} />
            <Route path="perfil" element={<Profile />} />
            <Route
              path="equipo"
              element={
                <ProtectedRoute permission="equipo">
                  <TeamSettings />
                </ProtectedRoute>
              }
            />
          </Route>
        </Routes>
        </Screens>
      </BrowserRouter>
    </AuthProvider>
  );
};

export default App;
