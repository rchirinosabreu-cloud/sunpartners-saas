// Regenera docs/MATRIZ_DE_PERMISOS.md. Uso: npm run permisos:matriz
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.DATABASE_URL ||= 'postgresql://nadie:nadie@127.0.0.1:1/ninguna';
const require = createRequire(path.join(root, 'server/src/'));
const { renderMatrix } = require('./permissionMatrix.js');
fs.writeFileSync(path.join(root, 'docs/MATRIZ_DE_PERMISOS.md'), renderMatrix());
console.log('docs/MATRIZ_DE_PERMISOS.md actualizado.');
process.exit(0);
