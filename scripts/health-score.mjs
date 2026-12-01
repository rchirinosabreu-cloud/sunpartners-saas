// El medidor del health score de Sunpartners SaaS (EventSuite). Sigue el mismo método que el de Intelligence
// (Brain Studio): la nota deja de ser una opinión. Cada área tiene criterios que se cumplen o no, y lo que se
// puede leer del código se lee del código.
//
//   npm run health           el informe completo, con la nota de cada área y lo que falta
//   npm run health:check     lo corre CI: falla si algo empeoró frente a la línea base
//   npm run health:update    encoge la línea base cuando algo mejoró (nunca la agranda)
//
// Tres cosas se frenan desde hoy, comparando con scripts/health-score-baseline.json:
//   1. un archivo nuevo de más de LINE_LIMIT líneas;
//   2. una ruta nueva de la API que solo pide haber iniciado sesión, sin declarar qué rol puede usarla;
//   3. una ruta pública (sin sesión) que no esté en la lista de rutas públicas de este archivo.
// Lo que ya estaba queda anotado en la línea base y se va sacando por fases. Lo que solo puede confirmar una
// persona (una restauración probada, el chequeo de salud en Railway) se anota con su fecha en
// scripts/health-score-manual.json y algunas confirmaciones vencen. Detalle: docs/HEALTH_SCORE.md.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE_FILE = path.join('scripts', 'health-score-baseline.json');
const MANUAL_FILE = path.join('scripts', 'health-score-manual.json');
const COVERAGE_FILE = path.join('scripts', 'health-score-coverage.json');

export const LINE_LIMIT = 800;
export const AGENTS_CHAR_LIMIT = 40000;
export const COVERAGE_FLOOR = 80;
export const AGENT_FOLDER_LIMIT = 3;

// Las únicas rutas que pueden responder sin sesión: entrar, salir y la cotización que el cliente abre con su enlace.
export const PUBLIC_ROUTES = [/^POST \/api\/auth\/(login|logout)$/, /^(GET|POST) \/api\/quotations\/public\/:hash(\/(approve|formalize|reject))?$/];
// Lo que cuenta como declarar el rol de una ruta. `todoElEquipo` es la forma de decir a propósito «cualquier rol».
const ROLE_GUARD = /checkRole\(|requirePermission\(|requireAdmin|adminMiddleware|checkQuotationPermission|todoElEquipo|userRole\s*[!=]==/;

const SOURCE_EXTENSIONS = new Set(['.js', '.jsx', '.mjs']);
const SOURCE_FOLDERS = ['client/src', 'server/src'];

const walk = (directory, found = []) => {
  if (!fs.existsSync(directory)) return found;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(full, found);
    else if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) found.push(full);
  }
  return found;
};

const readJson = (root, relative, fallback) => {
  try { return JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8')); } catch { return fallback; }
};
const readText = (root, relative) => {
  try { return fs.readFileSync(path.join(root, ...relative.split('/')), 'utf8'); } catch { return ''; }
};

export const countLines = (source) => {
  const text = String(source);
  return text.length ? text.replace(/\n$/, '').split('\n').length : 0;
};

/**
 * Las rutas de un archivo de rutas de Express, leídas del texto: método, dirección y si piden sesión y rol.
 * `prefix` es donde app.js monta el archivo (por ejemplo /api/clients).
 */
export const parseRoutes = (source, prefix = '') => {
  const text = String(source);
  // Los atajos del archivo: `const canWrite = requirePermission('clientes')` (o checkRole) cuenta como declarar el rol donde se use.
  const aliases = [...text.matchAll(/const\s+(\w+)\s*=\s*(?:checkRole|requirePermission)\(/g)].map((match) => match[1]);
  const guard = aliases.length ? new RegExp(`${ROLE_GUARD.source}|\\b(?:${aliases.join('|')})\\b`) : ROLE_GUARD;
  const starts = [...text.matchAll(/^router\.(get|post|put|patch|delete|use)\(\s*(?:(['"`])([^'"`]*)\2)?/gm)];
  const routes = [];
  let sessionForAll = false;
  let roleForAll = false;
  starts.forEach((match, index) => {
    const body = text.slice(match.index, index + 1 < starts.length ? starts[index + 1].index : text.length).split(/^module\.exports/m)[0];
    if (match[1] === 'use') {
      // `router.use(authMiddleware)` protege todo lo que viene después en el archivo.
      if (match[3] === undefined) {
        if (/authMiddleware/.test(body)) sessionForAll = true;
        if (guard.test(body)) roleForAll = true;
      }
      return;
    }
    const route = `${match[1].toUpperCase()} ${`${prefix}${match[3] === '/' ? '' : match[3] || ''}` || '/'}`;
    routes.push({ route, session: sessionForAll || /authMiddleware/.test(body), role: roleForAll || guard.test(body) });
  });
  return routes;
};

/** Todas las rutas de la API: lee en app.js dónde se monta cada archivo de server/src/routes. */
export const readRoutes = (root = ROOT) => {
  const app = readText(root, 'server/src/app.js');
  if (!app) return null;
  const files = Object.fromEntries([...app.matchAll(/const\s+(\w+)\s*=\s*require\(['"]\.\/routes\/([\w-]+)['"]\)/g)].map((match) => [match[1], match[2]]));
  const routes = [];
  for (const [, prefix, name] of app.matchAll(/app\.use\(\s*['"]([^'"]+)['"]\s*,\s*(\w+)\s*\)/g)) {
    if (files[name]) routes.push(...parseRoutes(readText(root, `server/src/routes/${files[name]}.js`), prefix));
  }
  const isPublicAllowed = (route) => PUBLIC_ROUTES.some((pattern) => pattern.test(route));
  return {
    total: routes.length,
    sessionOnly: routes.filter((item) => item.session && !item.role).map((item) => item.route).sort(),
    publicOutsideList: routes.filter((item) => !item.session && !isPublicAllowed(item.route)).map((item) => item.route).sort(),
    public: routes.filter((item) => !item.session).length
  };
};

/** Lo que se lee del repositorio sin red ni base de datos. Las vulnerabilidades las añade el informe completo. */
export const collectFacts = (root = ROOT) => {
  const files = SOURCE_FOLDERS.flatMap((folder) => walk(path.join(root, ...folder.split('/'))));
  const oversized = {};
  for (const file of files) {
    const lines = countLines(fs.readFileSync(file, 'utf8'));
    if (lines > LINE_LIMIT) oversized[path.relative(root, file).split(path.sep).join('/')] = lines;
  }
  const has = (relative) => fs.existsSync(path.join(root, ...relative.split('/')));
  const source = (folder) => walk(path.join(root, ...folder.split('/'))).map((file) => fs.readFileSync(file, 'utf8')).join('\n');
  const server = source('server/src');
  const client = source('client/src');
  const ci = readText(root, '.github/workflows/ci.yml');
  const rootScripts = readJson(root, 'package.json', {}).scripts || {};
  const serverPackage = readJson(root, 'server/package.json', {});
  const serverDependencies = { ...serverPackage.dependencies };
  // Todo lo que decide cómo arranca producción: el arranque de npm y los archivos de configuración de despliegue.
  const startup = [rootScripts.prestart, rootScripts.start, serverPackage.scripts?.prestart, serverPackage.scripts?.start,
    readText(root, 'nixpacks.toml'), readText(root, 'railpack.json'), readText(root, 'railway.json'), readText(root, 'railway.toml'), readText(root, 'Procfile')].filter(Boolean).join('\n');
  const topLevel = fs.readdirSync(root, { withFileTypes: true });
  // Carpetas ocultas que dejan las herramientas de IA (.adal, .kiro, .windsurf…): se cuentan todas menos las del propio repositorio.
  const agentFolders = topLevel.filter((entry) => entry.isDirectory() && entry.name.startsWith('.') && !['.git', '.github', '.claude', '.husky', '.vscode'].includes(entry.name)).map((entry) => entry.name).sort();
  const dataFiles = topLevel.filter((entry) => entry.isFile() && /\.(csv|xlsx?|sql|dump)$/i.test(entry.name)).map((entry) => entry.name).sort();
  const coverage = readJson(root, COVERAGE_FILE, null);
  const e2eFiles = has('client/tests') ? fs.readdirSync(path.join(root, 'client', 'tests')).filter((name) => name.endsWith('.e2e.mjs')) : [];
  return {
    files: files.length,
    oversized: Object.fromEntries(Object.entries(oversized).sort(([a], [b]) => a.localeCompare(b))),
    routes: readRoutes(root),
    agentsChars: readText(root, 'AGENTS.md').length,
    agentFolders,
    dataFiles,
    coverage: Number.isFinite(coverage?.porcentaje) ? coverage.porcentaje : null,
    schemaPushOnDeploy: /prisma\s+db\s+push/.test(startup),
    migrateOnDeploy: /prisma\s+migrate\s+deploy|npm run db:deploy/.test(startup) && has('server/prisma/migrations'),
    schemaFixesOnBoot: (readText(root, 'server/src/bootstrap.js').match(/\$executeRaw(Unsafe)?\s*[`(]\s*[`'"]?\s*(ALTER|CREATE|DROP|UPDATE|DELETE)/gi) || []).length,
    permissionMatrix: has('docs/MATRIZ_DE_PERMISOS.md'),
    permissionTests: has('server/tests/routePermissions.test.js'),
    userGuide: has('docs/GUIA_DE_USO.md'),
    designFont: /--font-(sans|body):\s*["']?Plus Jakarta Sans/.test(readText(root, 'client/src/index.css')),
    lazyRoutes: /\blazy\(\s*\(\)\s*=>\s*import\(/.test(readText(root, 'client/src/App.jsx')),
    errorBoundary: /componentDidCatch|ErrorBoundary/.test(client),
    e2eFiles: e2eFiles.length,
    present: {
      docs: ['README.md', 'docs/ARCHITECTURE.md', 'docs/DEPLOYMENT.md', 'docs/ENVIRONMENT.md', 'docs/RISKS.md'].every(has),
      roleCheck: /const checkRole\b/.test(readText(root, 'server/src/middleware/auth.js')),
      ownerCheck: has('server/src/middleware/checkQuotationPermission.js'),
      bcrypt: /bcrypt\.hash\(/.test(server) && /bcrypt\.compare\(/.test(server),
      httpOnlyCookie: /httpOnly:\s*true/.test(server) && /sameSite:\s*['"]strict['"]/.test(server),
      randomPublicLink: /randomBytes\(32\)/.test(readText(root, 'server/src/controllers/quotationController.js')),
      signedUrls: /getSignedUrl/.test(readText(root, 'server/src/utils/s3Client.js')),
      softDelete: /deletedAt\s+DateTime\?/.test(readText(root, 'server/prisma/schema.prisma')),
      activityLog: /^model EventLog\b/m.test(readText(root, 'server/prisma/schema.prisma')),
      rateLimit: Boolean(serverDependencies['express-rate-limit']) && /rateLimit\(/.test(server),
      securityHeaders: Boolean(serverDependencies.helmet) && /helmet\(/.test(server),
      // Un origen comodín como /\.railway\.app$/ deja entrar con credenciales a cualquier app publicada en Railway.
      corsOwnDomainsOnly: Boolean(readText(root, 'server/src/app.js')) && /cors\(/.test(server) && !/railway\\?\.app/.test(server),
      healthChecksDatabase: /['"`]\/(api\/)?health['"`]/.test(readText(root, 'server/src/app.js')) && /\$queryRaw`\s*SELECT 1/.test(readText(root, 'server/src/app.js')),
      serverErrorHandler: /app\.use\(\s*(errorHandler\(|\(\s*err\w*\s*,\s*req\s*,\s*res\s*,\s*next\s*\))/.test(readText(root, 'server/src/app.js')),
      uptimeWatcher: has('.github/workflows/uptime.yml')
    },
    ci: {
      tests: /npm (run )?test\b/.test(ci),
      build: /npm run build\b/.test(ci),
      lint: /npm run lint\b/.test(ci),
      health: /npm run health:check\b/.test(ci),
      audit: /npm audit\b|npm run audit:security\b/.test(ci),
      postgres: /^\s*image:\s*postgres/m.test(ci),
      browser: /\.e2e\.mjs\b|npm run test:e2e\b/.test(ci)
    },
    vulnerabilities: null
  };
};

/** Qué empeoró (frena), qué creció (avisa) y qué mejoró frente a la línea base guardada. */
export const compareToBaseline = (current, baseline) => {
  const failures = [];
  const warnings = [];
  const improvements = [];
  const known = baseline.oversized || {};
  for (const [file, lines] of Object.entries(current.oversized || {})) {
    if (!(file in known)) failures.push(`${file} tiene ${lines} líneas: un archivo nuevo no pasa de ${LINE_LIMIT}. Pártelo en piezas más pequeñas.`);
    else if (lines > known[file]) warnings.push(`${file} creció de ${known[file]} a ${lines} líneas: está en la lista de archivos por partir.`);
  }
  const knownRoutes = baseline.sessionOnlyRoutes || [];
  const currentRoutes = current.routes?.sessionOnly || [];
  for (const route of currentRoutes) {
    if (!knownRoutes.includes(route)) failures.push(`${route} solo pide haber iniciado sesión: declara qué rol puede usarla (checkRole, adminMiddleware o todoElEquipo).`);
  }
  for (const route of current.routes?.publicOutsideList || []) {
    failures.push(`${route} responde sin sesión y no está en la lista de rutas públicas del medidor.`);
  }
  const smaller = Object.entries(known).filter(([file, lines]) => !(file in (current.oversized || {})) || current.oversized[file] < lines).length;
  if (smaller) improvements.push(`${smaller} archivo(s) grande(s) se redujeron o ya caben en ${LINE_LIMIT} líneas.`);
  const declared = knownRoutes.filter((route) => !currentRoutes.includes(route)).length;
  if (declared) improvements.push(`${declared} ruta(s) ya declaran qué rol puede usarlas.`);
  return { failures, warnings, improvements };
};

/** La línea base nueva: lo que salió, sale, y lo que bajó, baja. Nada nuevo entra por aquí. */
export const shrinkBaseline = (current, baseline) => ({
  oversized: Object.fromEntries(Object.entries(baseline.oversized || {})
    .filter(([file]) => file in (current.oversized || {}))
    .map(([file, lines]) => [file, Math.min(lines, current.oversized[file])])),
  sessionOnlyRoutes: (baseline.sessionOnlyRoutes || []).filter((route) => (current.routes?.sessionOnly || []).includes(route))
});

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (day, days) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

/** Un criterio que solo puede confirmar una persona: vale desde su fecha y, si tiene vigencia, hasta que vence. */
export const manualCriterionState = (rule, entry, today) => {
  if (!entry) return { met: false, detail: 'Todavía no se ha confirmado.' };
  if (!ISO_DAY.test(String(entry.fecha || '')) || Number.isNaN(Date.parse(`${entry.fecha}T00:00:00Z`))) {
    return { met: false, detail: 'La fecha anotada no se entiende (AAAA-MM-DD).' };
  }
  if (entry.fecha > today) return { met: false, detail: `La fecha anotada (${entry.fecha}) todavía no ha llegado.` };
  if (rule.validDays) {
    const until = addDays(entry.fecha, rule.validDays);
    if (until < today) return { met: false, detail: `Se confirmó el ${entry.fecha} y venció el ${until}: hay que repetirlo.` };
    return { met: true, detail: `Confirmado el ${entry.fecha}; vale hasta el ${until}.` };
  }
  return { met: true, detail: `Confirmado el ${entry.fecha}.` };
};

const auto = (id, label, check) => ({ id, label, kind: 'auto', check });
const manual = (id, label, validDays) => ({ id, label, kind: 'manual', validDays });
const count = (value) => (Array.isArray(value) ? value.length : Object.keys(value || {}).length);
const yes = (met, pending, done = 'Cumplido.') => ({ met: Boolean(met), detail: met ? done : pending });

// Una pieza que la plataforma ya tiene: cuenta mientras siga en el código o en la revisión automática.
const piece = (id, label, read) => auto(id, label, (f) => yes(read(f), 'Ya no está: la pieza que lo daba se quitó del código o de la revisión automática.'));

export const AREAS = [
  { id: 'producto', name: 'Producto', criteria: [
    piece('documentacion-tecnica', 'Arquitectura, despliegue, variables y riesgos están documentados', (f) => f.present?.docs),
    auto('diseno-segun-las-reglas', 'La interfaz usa la tipografía que piden las reglas (Plus Jakarta Sans)', (f) => yes(f.designFont, 'La hoja de estilos usa otra tipografía como base (DM Sans): las reglas del proyecto piden Plus Jakarta Sans.')),
    auto('carga-por-partes', 'Cada pantalla se descarga cuando se abre, no todas al entrar', (f) => yes(f.lazyRoutes, 'Toda la aplicación viaja en un solo archivo al entrar: falta cargar las pantallas bajo demanda.')),
    auto('errores-de-pantalla-controlados', 'Un error en una pantalla muestra un aviso y no deja la página en blanco', (f) => yes(f.errorBoundary, 'No hay un componente que atrape los errores de pantalla.')),
    auto('guia-de-uso', 'Guía de uso por módulo para el equipo de Sun Partners', (f) => yes(f.userGuide, 'Falta docs/GUIA_DE_USO.md.')),
    manual('revision-movil-y-accesibilidad', 'Las pantallas clave se revisaron en móvil, con teclado y contraste AA', 180)
  ] },
  { id: 'pruebas', name: 'Pruebas', criteria: [
    auto('suite-en-cada-cambio', 'Las pruebas corren solas en cada cambio', (f) => yes(f.ci?.tests, 'No hay revisión automática que corra las pruebas.')),
    auto('base-real-en-cada-cambio', 'Las pruebas de datos corren contra una base de datos real', (f) => yes(f.ci?.postgres, 'La revisión automática no levanta PostgreSQL: las pruebas no tocan una base real.')),
    piece('recorridos-de-navegador', 'Hay recorridos reales en navegador de las pantallas', (f) => f.e2eFiles > 0),
    auto('recorridos-en-cada-cambio', 'Los recorridos clave en navegador corren solos en cada cambio', (f) => yes(f.ci?.browser, 'Los recorridos de navegador solo se corren a mano.')),
    auto('cobertura-minima', `Las pruebas cubren al menos el ${COVERAGE_FLOOR} % del código`, (f) => (f.coverage == null
      ? { met: false, detail: 'Sin medir: todavía no se calcula la cobertura.' }
      : yes(f.coverage >= COVERAGE_FLOOR, `La cobertura es del ${f.coverage} %.`, `Cobertura del ${f.coverage} %.`)))
  ] },
  { id: 'permisos', name: 'Permisos', criteria: [
    piece('rol-revisado-en-el-servidor', 'El rol se revisa en el servidor, no solo en la pantalla', (f) => f.present?.roleCheck),
    piece('cotizacion-de-su-dueno', 'Una cotización solo la modifica su consultor o un administrador', (f) => f.present?.ownerCheck),
    auto('rutas-publicas-en-lista', 'Solo responden sin sesión las rutas de la lista pública', (f) => (f.routes == null
      ? { met: false, detail: 'Sin medir: no se pudieron leer las rutas.' }
      : yes(count(f.routes.publicOutsideList) === 0, `${count(f.routes.publicOutsideList)} ruta(s) responden sin sesión fuera de la lista: ${f.routes.publicOutsideList.join(', ')}.`))),
    auto('rol-por-ruta', 'Cada ruta declara qué rol puede usarla', (f) => (f.routes == null
      ? { met: false, detail: 'Sin medir: no se pudieron leer las rutas.' }
      : yes(count(f.routes.sessionOnly) === 0, `${count(f.routes.sessionOnly)} de ${f.routes.total} rutas solo piden haber iniciado sesión: falta declarar cuáles son de todo el equipo.`))),
    auto('matriz-de-permisos', 'Matriz de permisos documentada', (f) => yes(f.permissionMatrix, 'Falta docs/MATRIZ_DE_PERMISOS.md.')),
    auto('prueba-de-permiso-por-ruta', 'Cada ruta tiene una prueba que demuestra que sin permiso responde «no»', (f) => yes(f.permissionTests && f.ci?.tests, 'Falta server/tests/routePermissions.test.js corriendo en cada cambio.'))
  ] },
  { id: 'seguridad', name: 'Seguridad', criteria: [
    piece('contrasenas-con-hash', 'Las contraseñas se guardan con hash (bcrypt)', (f) => f.present?.bcrypt),
    piece('sesion-en-cookie-protegida', 'La sesión viaja en una cookie HttpOnly y SameSite estricta', (f) => f.present?.httpOnlyCookie),
    piece('enlace-publico-aleatorio', 'El enlace público de una cotización es un código aleatorio de 256 bits', (f) => f.present?.randomPublicLink),
    auto('limite-de-intentos', 'Límite de intentos de ingreso y de uso de los enlaces públicos', (f) => yes(f.present?.rateLimit, 'No hay límite de intentos: el ingreso y los enlaces públicos aceptan peticiones sin tope.')),
    auto('cabeceras-de-seguridad', 'El servidor envía cabeceras de seguridad (helmet)', (f) => yes(f.present?.securityHeaders, 'El servidor no envía cabeceras de seguridad.')),
    auto('cors-solo-dominios-propios', 'Solo los dominios propios pueden llamar a la API con la sesión', (f) => yes(f.present?.corsOwnDomainsOnly, 'CORS acepta cualquier dirección *.railway.app: cualquier app publicada en Railway entra en la lista.')),
    auto('puerta-de-vulnerabilidades', 'Cada cambio pasa por la revisión de vulnerabilidades', (f) => yes(f.ci?.audit, 'La revisión automática no corre npm audit.')),
    auto('sin-vulnerabilidades-altas', 'Cero vulnerabilidades altas o críticas en producción', (f) => (f.vulnerabilities == null
      ? { met: false, detail: 'Sin medir: no se pudo consultar npm audit.' }
      : yes(f.vulnerabilities.high + f.vulnerabilities.critical === 0, `${f.vulnerabilities.critical} críticas y ${f.vulnerabilities.high} altas (paquetes afectados).`))),
    manual('repositorio-privado', 'El repositorio es privado y no guarda datos del cliente', 180),
    manual('revision-externa', 'Revisión de seguridad externa sin hallazgos graves', 365)
  ] },
  { id: 'codigo', name: 'Organización del código', criteria: [
    auto('estilo-en-cada-cambio', 'Cada cambio pasa la revisión de estilo y compila', (f) => yes(f.ci?.lint && f.ci?.build, f.ci?.build ? 'La revisión automática compila pero no corre la revisión de estilo.' : 'No hay revisión automática de estilo ni de compilación.')),
    auto('medidor-en-cada-cambio', 'Cada cambio pasa por este medidor', (f) => yes(f.ci?.health, 'La revisión automática no corre npm run health:check.')),
    auto('sin-archivos-gigantes', `Ningún archivo pasa de ${LINE_LIMIT} líneas`, (f) => yes(count(f.oversized) === 0, `${count(f.oversized)} archivo(s) pasan de ${LINE_LIMIT} líneas.`)),
    auto('repositorio-sin-sobrantes', 'El repositorio no guarda carpetas de herramientas ni archivos de datos sueltos', (f) => yes(count(f.agentFolders) <= AGENT_FOLDER_LIMIT && count(f.dataFiles) === 0 && f.agentsChars <= AGENTS_CHAR_LIMIT,
      `${count(f.agentFolders)} carpetas ocultas de herramientas y ${count(f.dataFiles)} archivo(s) de datos en la raíz.`)),
    auto('migraciones-con-version', 'Los cambios de la base van en migraciones con versión', (f) => yes(f.migrateOnDeploy && !f.schemaPushOnDeploy, f.schemaPushOnDeploy
      ? 'La configuración de despliegue todavía escribe prisma db push --accept-data-loss.'
      : 'El despliegue no aplica las migraciones (prisma migrate deploy).')),
    auto('sin-ajustes-al-arrancar', 'El servidor no cambia la base de datos al arrancar', (f) => yes(f.schemaFixesOnBoot === 0, `${f.schemaFixesOnBoot} sentencia(s) SQL de ajuste corren en cada arranque (server/src/bootstrap.js).`))
  ] },
  { id: 'operacion', name: 'Operación', criteria: [
    manual('despliegue-automatico', 'El despliegue sale solo al fusionar, sin pasos a mano'),
    auto('chequeo-de-salud-real', 'El chequeo de salud comprueba también la base de datos', (f) => yes(f.present?.healthChecksDatabase, '/health responde «ok» sin consultar la base de datos.')),
    // Lo confirma una persona: el chequeo vive en los ajustes del servicio en Railway, no en el código.
    manual('chequeo-de-salud-en-railway', 'Una versión nueva solo recibe a la gente cuando responde bien (chequeo de salud en Railway)'),
    auto('vigilante-externo', 'Un vigilante externo avisa si la plataforma se cae', (f) => yes(f.present?.uptimeWatcher, 'Nadie avisa si la plataforma se cae: falta el vigilante externo.')),
    auto('errores-del-servidor-registrados', 'Cada error del servidor queda registrado en un solo sitio', (f) => yes(f.present?.serverErrorHandler, 'El servidor no tiene un manejador general de errores.')),
    manual('entorno-de-pruebas', 'Hay un entorno de pruebas aparte de producción'),
    manual('rama-principal-protegida', 'Nada entra a la rama principal sin pasar la revisión automática', 365)
  ] },
  { id: 'datos', name: 'Datos y respaldo', criteria: [
    manual('copia-continua', 'La base de datos guarda copia continua (recuperación a un momento dado)', 90),
    manual('copias-programadas', 'Hay copias programadas de la base de datos', 90),
    manual('restauracion-probada', 'La copia de la base se restauró con éxito', 90),
    piece('archivos-privados-con-enlace-firmado', 'Los archivos privados se entregan con enlaces firmados que vencen', (f) => f.present?.signedUrls),
    piece('borrado-con-rastro', 'Lo que se borra queda marcado y se puede recuperar', (f) => f.present?.softDelete),
    piece('historial-de-cotizaciones', 'Cada cotización guarda el historial de lo que pasó', (f) => f.present?.activityLog)
  ] }
];

/** La nota de cada área: criterios cumplidos sobre el total, de 0 a 10. Lo que no se pudo medir no cuenta como cumplido. */
export const evaluateAreas = (facts, manualEntries = {}, today) => AREAS.map((area) => {
  const criteria = area.criteria.map((rule) => {
    const state = rule.kind === 'manual' ? manualCriterionState(rule, manualEntries[rule.id], today) : rule.check(facts);
    return { id: rule.id, label: rule.label, kind: rule.kind, met: state.met, detail: state.detail };
  });
  const met = criteria.filter((criterion) => criterion.met).length;
  return { id: area.id, name: area.name, criteria, met, total: criteria.length, score: Math.round((met / criteria.length) * 100) / 10 };
});

/** El promedio de las áreas, con un decimal: la cifra que encabeza el informe. */
export const averageScore = (areas) => (areas.length ? Math.round((areas.reduce((sum, area) => sum + area.score, 0) / areas.length) * 10) / 10 : 0);

const bogotaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());

const readVulnerabilities = () => {
  let output;
  try {
    output = execSync('npm audit --omit=dev --json', { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (error) {
    // npm audit sale con código 1 cuando encuentra vulnerabilidades: el JSON sigue en stdout.
    output = error.stdout;
  }
  try {
    const counts = JSON.parse(output).metadata?.vulnerabilities;
    return counts ? { high: counts.high || 0, critical: counts.critical || 0 } : null;
  } catch { return null; }
};

const printReport = (areas, facts) => {
  const met = areas.reduce((sum, area) => sum + area.met, 0);
  const total = areas.reduce((sum, area) => sum + area.total, 0);
  console.log(`Health score de la plataforma: ${averageScore(areas)} de 10 (promedio de ${areas.length} áreas, ${met} de ${total} criterios, ${facts.files} archivos leídos)\n`);
  for (const area of areas) {
    console.log(`${area.name}: ${area.score} de 10 (${area.met} de ${area.total} criterios)`);
    for (const criterion of area.criteria) {
      console.log(`  ${criterion.met ? '[x]' : '[ ]'} ${criterion.label}${criterion.kind === 'manual' ? ' (lo confirma una persona)' : ''}`);
      if (!criterion.met) console.log(`      ${criterion.detail}`);
    }
    console.log('');
  }
};

const main = () => {
  const args = new Set(process.argv.slice(2));
  const facts = collectFacts(ROOT);
  const baseline = readJson(ROOT, BASELINE_FILE, null);

  if (args.has('--update')) {
    const next = baseline ? shrinkBaseline(facts, baseline) : { oversized: facts.oversized, sessionOnlyRoutes: facts.routes?.sessionOnly || [] };
    const comment = baseline?.$comentario || 'Lo que ya existía cuando se creó el medidor (1 de diciembre de 2026). Lo lee scripts/health-score.mjs: un archivo que no esté aquí no puede pasar del límite de líneas, y una ruta que no esté aquí no puede pedir solo la sesión sin declarar su rol. Solo se encoge, con npm run health:update; nunca se le añade a mano para que un cambio pase.';
    fs.writeFileSync(path.join(ROOT, BASELINE_FILE), `${JSON.stringify({ $comentario: comment, ...next }, null, 2)}\n`);
    console.log(`Línea base guardada: ${count(next.oversized)} archivos grandes y ${next.sessionOnlyRoutes.length} rutas que solo piden sesión.`);
    return;
  }

  if (args.has('--check')) {
    if (!baseline) { console.error(`Falta ${BASELINE_FILE}.`); process.exitCode = 1; return; }
    const { failures, warnings, improvements } = compareToBaseline(facts, baseline);
    for (const warning of warnings) console.log(`::warning::${warning}`);
    for (const improvement of improvements) console.log(`::notice::${improvement} Corre npm run health:update para anotarlo.`);
    if (failures.length) {
      console.error(`El health score empeoró en ${failures.length} punto(s):`);
      for (const failure of failures) console.error(`  - ${failure}`);
      process.exitCode = 1;
      return;
    }
    console.log(`Health score: nada empeoró (${count(facts.oversized)} archivos grandes, ${count(facts.routes?.sessionOnly)} rutas que solo piden sesión).`);
    return;
  }

  if (!args.has('--rapido')) facts.vulnerabilities = readVulnerabilities();
  const areas = evaluateAreas(facts, readJson(ROOT, MANUAL_FILE, {}), bogotaToday());
  if (args.has('--json')) console.log(JSON.stringify({ score: averageScore(areas), areas, facts }, null, 2));
  else printReport(areas, facts);
};

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();
