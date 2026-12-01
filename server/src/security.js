// Seguridad transversal del servidor (fase 1 del health score, docs/HEALTH_SCORE.md):
// quién puede llamar a la API desde un navegador, cabeceras de seguridad, límite de intentos y manejo de errores.
const crypto = require('crypto');
const helmet = require('helmet');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const OWN_ORIGIN = 'https://eventsuite.sunpartners.com.co';
const LOCALHOST = /^http:\/\/localhost:\d+$/;

/**
 * Los orígenes que pueden llamar a la API con la sesión. En producción, solo el dominio propio y los que se
 * declaren en CORS_ORIGINS (separados por coma). Un entorno que sirve la app desde su misma dirección
 * (como el demo) no necesita declarar nada: esas peticiones no son de origen cruzado.
 */
const allowedOrigins = (env = process.env) => [
  OWN_ORIGIN,
  ...String(env.CORS_ORIGINS || '').split(',').map((origin) => origin.trim().replace(/\/$/, '')).filter(Boolean)
];

const corsOptions = (env = process.env) => {
  const origins = allowedOrigins(env);
  const allowLocalhost = env.NODE_ENV !== 'production';
  return {
    // Un origen desconocido no recibe permiso (el navegador bloquea la respuesta), pero no se responde con error:
    // una petición de la propia página también trae la cabecera Origin.
    origin: (origin, callback) => callback(null, !origin || origins.includes(origin) || (allowLocalhost && LOCALHOST.test(origin))),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
  };
};

/** Cabeceras de seguridad. La política de contenido permite solo lo que la app usa: fuentes de Google y archivos del bucket. */
const securityHeaders = () => helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      connectSrc: ["'self'", 'https:'],
      frameSrc: ["'self'", 'blob:'],
      workerSrc: ["'self'", 'blob:'],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'self'"]
    }
  },
  // Las fotos y los PDF se leen del bucket desde el navegador: no se exige aislamiento de origen cruzado.
  crossOriginEmbedderPolicy: false
});

// Railway pone la dirección real de quien llama en X-Real-IP; la que ve Express es la de su proxy, que cambia
// de una petición a otra. Sin esto cada persona tendría varios contadores y el límite no frenaría.
const clientKey = (req) => {
  const realIp = String(req.headers['x-real-ip'] || '').trim();
  return ipKeyGenerator(require('net').isIP(realIp) ? realIp : req.ip);
};

const limiter = ({ windowMs, max, body, ...rest }) => rateLimit({
  windowMs,
  keyGenerator: clientKey,
  limit: max,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => {
    res.set('Retry-After', String(Math.ceil(windowMs / 1000)));
    res.status(429).json(body);
  },
  ...rest
});

const TOO_MANY = 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.';

/** Ingreso: 20 intentos fallidos por dirección cada 15 minutos. Los ingresos correctos no cuentan. */
const createLoginLimiter = ({ max = 20, windowMs = 15 * 60 * 1000 } = {}) => limiter({ windowMs, max, skipSuccessfulRequests: true, body: { message: TOO_MANY } });

/** Enlaces públicos de cotización: 120 peticiones por dirección cada 15 minutos. */
const createPublicLimiter = ({ max = 120, windowMs = 15 * 60 * 1000 } = {}) => limiter({ windowMs, max, body: { error: TOO_MANY } });

/** Subida pública de la orden de compra: 10 por dirección cada hora. */
const createUploadLimiter = ({ max = 10, windowMs = 60 * 60 * 1000 } = {}) => limiter({ windowMs, max, body: { error: TOO_MANY } });

const UPLOAD_REJECTION = /^Solo se permiten archivos/;

/**
 * El último manejador de la aplicación: todo error que nadie atrapó queda registrado con una referencia
 * y la persona recibe esa referencia, nunca el detalle interno.
 */
const errorHandler = ({ log = console.error } = {}) => (err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err?.name === 'MulterError') {
    return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'El archivo supera el tamaño máximo de 5 MB.' : 'No se pudo recibir el archivo.' });
  }
  if (UPLOAD_REJECTION.test(err?.message || '')) return res.status(400).json({ error: err.message });
  if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') return res.status(err.status || 400).json({ error: 'La petición no se pudo leer.' });
  const referencia = crypto.randomBytes(4).toString('hex');
  log(`[Sunpartners] Error no controlado ${referencia} en ${req.method} ${req.originalUrl}:`, err?.stack || err);
  return res.status(500).json({ error: 'Error interno del servidor', referencia });
};

module.exports = { allowedOrigins, corsOptions, securityHeaders, createLoginLimiter, createPublicLimiter, createUploadLimiter, errorHandler };
