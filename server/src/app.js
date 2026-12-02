const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const dotenv = require('dotenv');
const path = require('path');
const authRoutes = require('./routes/auth');
const inventoryRoutes = require('./routes/inventory');
const clientRoutes = require('./routes/clients');
const quotationRoutes = require('./routes/quotations');
const userRoutes = require('./routes/users');
const taskRoutes = require('./routes/tasks');
const announcementRoutes = require('./routes/announcements');
const settingRoutes = require('./routes/settings');
const crmRoutes = require('./routes/crm');
const tesoreriaRoutes = require('./routes/tesoreria');
const bootstrapAdmin = require('./bootstrap');
const prisma = require('./db');
const { corsOptions, securityHeaders, errorHandler } = require('./security');

try { dotenv.config(); } catch (e) {}

// Sincronizar todas las fechas en UTC-5 (Bogotá/Colombia)
process.env.TZ = 'America/Bogota';

const app = express();

// Railway atiende detrás de un proxy: la dirección real de quien llama viene en X-Forwarded-For.
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(securityHeaders());
app.use(cors(corsOptions()));
// La carga de la tesorería anterior es un solo archivo grande; el resto de la API conserva el límite normal.
app.use('/api/tesoreria/importar-qoda', express.json({ limit: '40mb' }));
app.use(express.json());
app.use(cookieParser());
app.use('/uploads', express.static('uploads'));

// Servir archivos estáticos del frontend en producción (antes de rutas de API para assets)
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '../../client/dist')));
}

// Rutas de API
app.use('/api/auth', authRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/quotations', quotationRoutes);
app.use('/api/users', userRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/announcements', announcementRoutes);
app.use('/api/settings', settingRoutes);
app.use('/api/tesoreria', tesoreriaRoutes);
app.use('/api/crm', crmRoutes);

// Chequeo de salud: responde bien solo si el servidor puede consultar la base de datos.
// Lo usan Railway (para pasar el tráfico a una versión nueva) y el vigilante externo.
const health = async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok' });
  } catch (error) {
    console.error('[Sunpartners] Chequeo de salud: la base de datos no responde:', error.message);
    res.status(503).json({ status: 'error' });
  }
};
app.get('/api/health', health);
app.get('/health', health);

// Middleware Catch-all para SPA (Bypassing path-to-regexp)
// Debe ir al final de todas las rutas definidas
app.use((req, res) => {
  // Si la ruta empieza por /api y llega aquí, es un 404 real de API
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ error: 'API Endpoint not found' });
  }

  // Para todo lo demás en producción, servimos el frontend
  if (process.env.NODE_ENV === 'production') {
    res.sendFile(path.join(__dirname, '../../client/dist/index.html'));
  } else {
    res.status(404).json({ error: 'Not found' });
  }
});

// Todo error que nadie atrapó queda registrado con una referencia.
app.use(errorHandler());

const PORT = process.env.PORT || 3001;

if (process.env.NODE_ENV !== 'test') {
  bootstrapAdmin().then(() => {
    app.listen(PORT, () => {
      console.log(`Servidor corriendo en puerto ${PORT}`);
    });
  });
}

module.exports = app;
