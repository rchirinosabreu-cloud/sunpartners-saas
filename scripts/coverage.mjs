// Mide qué parte del código ejecutan las pruebas (servidor y cliente, por líneas, contando también los archivos
// que ninguna prueba toca) y lo anota en scripts/health-score-coverage.json, que es lo que lee el health score.
// Uso: npm run cobertura            mide y guarda
//      npm run cobertura -- --check mide y falla si bajó más de un punto frente a lo guardado
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const file = resolve(root, 'scripts/health-score-coverage.json');
const check = process.argv.includes('--check');
const TOLERANCE = 1;

const measure = (workspace) => {
  const cwd = resolve(root, workspace);
  const run = spawnSync('npx', ['vitest', 'run', '--coverage', '--coverage.reporter=json-summary', '--coverage.all',
    '--coverage.include=src/**', '--coverage.exclude=src/tests/**', '--testTimeout=60000'], { cwd, stdio: ['ignore', 'ignore', 'inherit'] });
  if (run.status !== 0) { console.error(`Las pruebas de ${workspace} fallaron; no se mide la cobertura.`); process.exit(1); }
  const { lines } = JSON.parse(readFileSync(resolve(cwd, 'coverage/coverage-summary.json'), 'utf8')).total;
  return { lineas: lines.total, cubiertas: lines.covered, porcentaje: lines.pct };
};

const servidor = measure('server');
const cliente = measure('client');
const lineas = servidor.lineas + cliente.lineas;
const cubiertas = servidor.cubiertas + cliente.cubiertas;
const result = { porcentaje: Math.round((cubiertas / lineas) * 1000) / 10, lineas, cubiertas, servidor, cliente };
console.log(`Cobertura: ${result.porcentaje} % (servidor ${servidor.porcentaje} %, cliente ${cliente.porcentaje} %).`);

if (check) {
  const saved = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  if (saved && result.porcentaje < saved.porcentaje - TOLERANCE) {
    console.error(`La cobertura bajó de ${saved.porcentaje} % a ${result.porcentaje} %. Añade pruebas a lo nuevo.`);
    process.exit(1);
  }
  console.log(saved ? `No bajó frente a lo guardado (${saved.porcentaje} %).` : 'No hay medida guardada todavía.');
} else {
  writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
  console.log('Guardado en scripts/health-score-coverage.json.');
}
