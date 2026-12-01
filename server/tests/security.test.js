// Fase 1 del health score: límite de intentos, cabeceras de seguridad, CORS y manejo de errores.
const express = require('express');
const request = require('supertest');
const {
  allowedOrigins, corsOptions, securityHeaders, createLoginLimiter, createPublicLimiter, createUploadLimiter, errorHandler
} = require('../src/security');

const appWith = (...middleware) => {
  const app = express();
  app.use(express.json());
  app.use(...middleware);
  return app;
};

describe('CORS', () => {
  it('en producción solo acepta el dominio propio y los que se declaren en CORS_ORIGINS', () => {
    expect(allowedOrigins({ NODE_ENV: 'production' })).toEqual(['https://eventsuite.sunpartners.com.co']);
    expect(allowedOrigins({ NODE_ENV: 'production', CORS_ORIGINS: 'https://a.example.com, https://b.example.com/' }))
      .toEqual(['https://eventsuite.sunpartners.com.co', 'https://a.example.com', 'https://b.example.com']);
  });

  it('fuera de producción acepta además localhost', async () => {
    const app = appWith(require('cors')(corsOptions({ NODE_ENV: 'development' })), (req, res) => res.json({}));
    const res = await request(app).get('/').set('Origin', 'http://localhost:5173');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('no da permiso a otra app de Railway ni a otros dominios, y no rompe la petición', async () => {
    const app = appWith(require('cors')(corsOptions({ NODE_ENV: 'production' })), (req, res) => res.json({ ok: true }));
    for (const origin of ['https://otra-app.up.railway.app', 'https://x.brainstudioagencia.com', 'http://localhost:5173', 'https://eventsuite.sunpartners.com.co.evil.com']) {
      const res = await request(app).get('/').set('Origin', origin);
      expect(res.status).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    }
    const own = await request(app).get('/').set('Origin', 'https://eventsuite.sunpartners.com.co');
    expect(own.headers['access-control-allow-origin']).toBe('https://eventsuite.sunpartners.com.co');
    expect(own.headers['access-control-allow-credentials']).toBe('true');
  });
});

describe('cabeceras de seguridad', () => {
  it('envía las cabeceras básicas y una política de contenido que permite lo que la app usa', async () => {
    const res = await request(appWith(securityHeaders(), (req, res) => res.send('ok'))).get('/');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['x-powered-by']).toBeUndefined();
    const csp = res.headers['content-security-policy'];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain('https://fonts.googleapis.com');
    expect(csp).toContain('https://fonts.gstatic.com');
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });
});

describe('límite de intentos', () => {
  it('frena el ingreso después de los intentos fallidos permitidos y no cuenta los aciertos', async () => {
    const app = appWith(createLoginLimiter({ max: 3 }), (req, res) => res.status(req.body.ok ? 200 : 401).json({}));
    for (let i = 0; i < 5; i += 1) expect((await request(app).post('/').send({ ok: true })).status).toBe(200);
    for (let i = 0; i < 3; i += 1) expect((await request(app).post('/').send({})).status).toBe(401);
    const blocked = await request(app).post('/').send({});
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toMatch(/intentos/i);
    expect(blocked.headers['retry-after']).toBeDefined();
  });

  it('cuenta por la dirección real de quien llama (X-Real-IP de Railway), no por la del proxy', async () => {
    const app = appWith(createPublicLimiter({ max: 2 }), (req, res) => res.json({}));
    app.set('trust proxy', 1);
    const from = (realIp, proxyIp) => request(app).get('/').set('X-Real-IP', realIp).set('X-Forwarded-For', proxyIp);
    expect((await from('203.0.113.7', '10.0.0.1')).status).toBe(200);
    expect((await from('203.0.113.7', '10.0.0.2')).status).toBe(200);
    expect((await from('203.0.113.7', '10.0.0.3')).status).toBe(429);
    expect((await from('203.0.113.8', '10.0.0.3')).status).toBe(200);
  });

  it('frena el uso repetido de los enlaces públicos y de la subida de archivos', async () => {
    const pub = appWith(createPublicLimiter({ max: 2 }), (req, res) => res.json({}));
    expect((await request(pub).get('/')).status).toBe(200);
    expect((await request(pub).get('/')).status).toBe(200);
    expect((await request(pub).get('/')).status).toBe(429);
    const upload = appWith(createUploadLimiter({ max: 1 }), (req, res) => res.json({}));
    expect((await request(upload).post('/')).status).toBe(200);
    const blocked = await request(upload).post('/');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBeDefined();
  });
});

describe('manejo de errores', () => {
  it('responde 500 con una referencia y sin filtrar el detalle del error', async () => {
    const logged = [];
    const app = express();
    app.get('/', () => { throw new Error('clave secreta de la base'); });
    app.use(errorHandler({ log: (...args) => logged.push(args) }));
    const res = await request(app).get('/');
    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Error interno del servidor');
    expect(res.body.referencia).toMatch(/^[a-f0-9]{8}$/);
    expect(JSON.stringify(res.body)).not.toContain('clave secreta');
    expect(logged[0].join(' ')).toContain(res.body.referencia);
  });

  it('un archivo demasiado grande o de tipo no permitido responde 400, no 500', async () => {
    const app = express();
    app.get('/grande', (req, res, next) => next(Object.assign(new Error('File too large'), { name: 'MulterError', code: 'LIMIT_FILE_SIZE' })));
    app.get('/tipo', (req, res, next) => next(new Error('Solo se permiten archivos PDF, JPG, JPEG o PNG.')));
    app.use(errorHandler({ log: () => {} }));
    expect((await request(app).get('/grande')).status).toBe(400);
    const tipo = await request(app).get('/tipo');
    expect(tipo.status).toBe(400);
    expect(tipo.body.error).toMatch(/Solo se permiten/);
  });
});
