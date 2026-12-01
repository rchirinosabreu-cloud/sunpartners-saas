// Corre uno tras otro todos los recorridos de navegador (client/tests/*.e2e.mjs). Si uno falla, falla todo.
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const dir = resolve(root, 'client/tests');
const tours = readdirSync(dir).filter((name) => name.endsWith('.e2e.mjs')).sort();
let failed = 0;
for (const tour of tours) {
  console.log(`\n▶ ${tour}`);
  const result = spawnSync(process.execPath, [resolve(dir, tour)], { cwd: root, stdio: 'inherit', timeout: 5 * 60 * 1000 });
  if (result.status !== 0) { failed += 1; console.error(`✖ ${tour} falló`); }
}
console.log(`\n${tours.length - failed} de ${tours.length} recorridos pasaron.`);
process.exit(failed ? 1 : 0);
