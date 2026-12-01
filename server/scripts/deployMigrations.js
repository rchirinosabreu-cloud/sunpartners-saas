// Paso de despliegue: aplica las migraciones pendientes antes de que arranque la versión nueva.
// Nunca usa `db push`: solo `migrate resolve` (una vez, en bases que nacieron sin historial) y `migrate deploy`.
// Detalle: docs/PRISMA.md.
const path = require('path');
const { execFileSync } = require('child_process');

// La migración que describe la base tal como estaba cuando se adoptaron las migraciones (2026-12-01).
const BASELINE = '0_init';
const SCHEMA = '--schema=prisma/schema.prisma';

const planMigration = ({ hasMigrationsTable, tableCount }) => {
  // Una base con tablas y sin historial se creó con `db push`: ya contiene lo que describe la migración base.
  if (!hasMigrationsTable && tableCount > 0) return ['baseline', 'deploy'];
  return ['deploy'];
};

const inspectDatabase = async () => {
  const prisma = require('../src/db');
  try {
    const [row] = await prisma.$queryRaw`
      SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS "hasMigrationsTable",
             (SELECT count(*)::int FROM information_schema.tables
               WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations') AS "tableCount"`;
    return row;
  } finally {
    await prisma.$disconnect();
  }
};

const runPrisma = (args) => {
  execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), ...args], {
    cwd: path.join(__dirname, '..'),
    stdio: 'inherit'
  });
};

const deployMigrations = async ({ inspect = inspectDatabase, run = runPrisma, log = console.log } = {}) => {
  const state = await inspect();
  for (const step of planMigration(state)) {
    if (step === 'baseline') {
      log(`[migraciones] La base tiene ${state.tableCount} tablas y no tiene historial: se marca ${BASELINE} como aplicada.`);
      run(['migrate', 'resolve', '--applied', BASELINE, SCHEMA]);
    } else {
      log('[migraciones] Aplicando migraciones pendientes.');
      run(['migrate', 'deploy', SCHEMA]);
    }
  }
};

if (require.main === module) {
  deployMigrations().catch((error) => {
    console.error(`[migraciones] Falló: ${error.message}`);
    process.exit(1);
  });
}

module.exports = { BASELINE, planMigration, deployMigrations };
