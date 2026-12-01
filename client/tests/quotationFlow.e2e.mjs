// Recorrido completo contra el servidor real y una base PostgreSQL real (la de DATABASE_URL, ya migrada):
// entrar, crear una cotización con externo, equipo, composición y personal, guardarla, bajar el PDF y abrir el portal del cliente.
// Necesita el cliente compilado (npm run build). Crea sus propios datos con nombres únicos y no borra nada.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { launchBrowser } from './fixtures/browser.mjs';

const require = createRequire(import.meta.url);
const { testDatabaseName } = require('../../server/src/utils/testDatabase.js');
// Escribe datos: solo corre contra una base de pruebas (nombre terminado en _ci, _test o e2e), nunca producción ni demo.
assert.ok(testDatabaseName(), 'DATABASE_URL debe apuntar a una base de pruebas (nombre terminado en _ci, _test o e2e).');
const root = resolve(fileURLToPath(new URL('..', import.meta.url)), '..');
const outputDir = resolve(root, 'output/e2e');
mkdirSync(outputDir, { recursive: true });
const port = Number(process.env.E2E_PORT || 4310);
const base = `http://localhost:${port}`;
const admin = { user: process.env.ADMIN_USER || 'recorrido@eventsuite.test', password: process.env.ADMIN_PASSWORD || 'Recorrido-2026-seguro' };
const stamp = Date.now().toString(36);
const names = { client: `Cliente Recorrido ${stamp}`, item: `Silla recorrido ${stamp}`, external: `Flores recorrido ${stamp}`, composition: `Sala recorrido ${stamp}`, event: `Evento recorrido ${stamp}` };

const server = spawn(process.execPath, ['src/app.js'], {
  cwd: resolve(root, 'server'),
  env: { ...process.env, PORT: String(port), NODE_ENV: 'production', JWT_SECRET: process.env.JWT_SECRET || 'secreto-solo-para-el-recorrido-0123456789', ADMIN_USER: admin.user, ADMIN_PASSWORD: admin.password },
  stdio: ['ignore', 'pipe', 'pipe']
});
let serverLog = '';
server.stdout.on('data', (chunk) => { serverLog += chunk; });
server.stderr.on('data', (chunk) => { serverLog += chunk; });

const waitForServer = async () => {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`El servidor se cerró al arrancar:\n${serverLog}`);
    try { if ((await fetch(`${base}/api/health`)).ok) return; } catch { /* todavía arrancando */ }
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error(`El servidor no respondió:\n${serverLog}`);
};

let browser;
try {
  await waitForServer();
  assert.equal((await fetch(`${base}/api/quotations`)).status, 401, 'Sin sesión la API debe responder 401');

  browser = await launchBrowser(process.env.FLOW_BROWSER_CHANNEL);
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: 'America/Bogota', acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => { if (response.status() >= 500) errors.push(`${response.status()} ${response.url()}`); });

  // 1. Ingreso por la pantalla.
  await page.goto(`${base}/login`);
  await page.locator('input').nth(0).fill(admin.user);
  await page.locator('input').nth(1).fill(admin.password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL(`${base}/`);

  // 2. Datos propios del recorrido: un cliente sin contactos y un ítem de catálogo.
  const seeded = await page.evaluate(async (n) => {
    const post = async (url, body) => {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return { status: res.status, body: await res.json().catch(() => null) };
    };
    return {
      client: await post('/api/clients', { razon_social: n.client, ciudad: 'Cartagena', responsable: 'Persona de prueba', telefono: '3000000000' }),
      item: await post('/api/inventory/commercial', { nombre_comercial: n.item, valor_alquiler: 12000, claseA: 50, claseB: 10, claseC: 0 })
    };
  }, names);
  assert.equal(seeded.client.status, 201, JSON.stringify(seeded.client.body));
  assert.equal(seeded.item.status, 201, JSON.stringify(seeded.item.body));

  // 3. Constructor: cliente, evento e ítems.
  await page.goto(`${base}/cotizaciones/nueva`);
  await page.waitForLoadState('networkidle');
  await page.locator('select').first().selectOption({ label: names.client });
  await page.getByText('03. Inventario').click();

  await page.getByRole('button', { name: '+ Externo', exact: true }).click();
  await page.getByPlaceholder('Ej: Arreglos florales mesa principal').fill(names.external);
  const modalNumbers = page.locator('input[type=number]:visible');
  await modalNumbers.nth(0).fill('2');
  await modalNumbers.nth(1).fill('150000');
  await page.getByPlaceholder('Ej: JPL Logística').fill('Proveedor de prueba');
  await modalNumbers.nth(2).fill('90000');
  await page.getByRole('button', { name: /Añadir servicio/i }).click();

  await page.getByRole('button', { name: '+ Equipo', exact: true }).click();
  await page.getByText('Seleccionar equipo...').last().click();
  await page.getByText(names.item).last().click();
  const rows = page.locator('table tbody tr');
  const itemRow = rows.filter({ hasText: names.item }).first();
  await itemRow.locator('input[type=number]').nth(0).fill('20');

  await page.getByRole('button', { name: '+ Personal', exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll('table tbody tr').length === 3);

  await page.getByRole('button', { name: '+ Personalizado', exact: true }).click();
  await page.getByPlaceholder('Ej: Set Lounge Francia-Teca').fill(names.composition);
  await page.getByPlaceholder('Buscar en catálogo...').fill(names.item);
  await page.locator('.fixed, [role=dialog]').getByText(names.item).last().click();
  await page.locator('label', { hasText: 'Vr. 1er Día' }).locator('..').locator('input').fill('100000');
  await page.getByRole('button', { name: 'Guardar Composición' }).click();
  await page.waitForFunction(() => document.querySelectorAll('table tbody tr').length === 4);

  // 2 × 150.000 + 20 × 12.000 + 100.000 = 640.000; con IVA del 19 %, 761.600.
  await page.getByText('$ 761,600').first().waitFor();

  // 4. Guardar: lleva al detalle.
  await page.getByText('04. Cierre').click();
  await page.getByRole('button', { name: /Finalizar Propuesta/ }).click();
  await page.waitForURL(/\/cotizaciones\/[0-9a-f-]{36}$/);
  const id = page.url().split('/').pop();
  await page.getByText(names.external).first().waitFor();
  await page.getByText('$ 761,600').first().waitFor();
  await page.screenshot({ path: resolve(outputDir, 'detalle.png') });

  // 5. PDF.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('button').filter({ hasText: /pdf/i }).first().click()
  ]);
  const pdfPath = resolve(outputDir, 'cotizacion.pdf');
  await download.saveAs(pdfPath);
  const pdfBytes = statSync(pdfPath).size;
  assert.ok(pdfBytes > 5000, `El PDF pesa ${pdfBytes} bytes`);

  // 6. Editar: la cotización vuelve con sus cuatro filas.
  await page.goto(`${base}/cotizaciones/editar/${id}`);
  await page.waitForLoadState('networkidle');
  await page.getByText('03. Inventario').click();
  await page.waitForFunction(() => document.querySelectorAll('table tbody tr').length === 4);

  // 7. Portal del cliente, sin sesión.
  const link = await page.evaluate(async (quotationId) => {
    const res = await fetch(`/api/quotations/${quotationId}/secure-link`, { method: 'POST' });
    return { status: res.status, body: await res.json() };
  }, id);
  assert.equal(link.status, 200);
  assert.match(link.body.hash, /^[0-9a-f]{64}$/);
  const visitor = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  visitor.on('pageerror', (error) => errors.push(`portal: ${error.message}`));
  await visitor.goto(`${base}/q/${link.body.hash}`);
  await visitor.getByText(names.client).first().waitFor();
  await visitor.getByText(names.external).first().waitFor();
  await visitor.screenshot({ path: resolve(outputDir, 'portal.png') });
  assert.equal((await fetch(`${base}/api/quotations/public/${'0'.repeat(64)}`)).status, 404, 'Un enlace inventado no abre nada');

  // 8. En un teléfono el menú es un cajón: cerrado no tapa la pantalla, se abre con su botón y lleva a otra pantalla.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: await context.storageState() });
  const mobile = await phone.newPage();
  mobile.on('pageerror', (error) => errors.push(`móvil: ${error.message}`));
  await mobile.goto(`${base}/`);
  const menu = mobile.getByRole('complementary', { name: 'Menú principal' });
  await mobile.getByRole('button', { name: 'Abrir menú' }).waitFor();
  assert.equal(await menu.isVisible(), false, 'En móvil el menú empieza cerrado');
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2), 'El inicio no debe desbordar a lo ancho');
  await mobile.getByRole('button', { name: 'Abrir menú' }).click();
  await menu.getByRole('link', { name: /Cotizaciones/ }).click();
  await mobile.waitForURL(`${base}/cotizaciones`);
  await mobile.getByRole('button', { name: /Nueva cotización/i }).waitFor();
  assert.equal(await menu.isVisible(), false, 'Al navegar el menú se cierra');
  await mobile.screenshot({ path: resolve(outputDir, 'movil-cotizaciones.png') });

  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ quotationSaved: true, total: '761,600', pdfBytes, editReloadsFourRows: true, portalOpensWithoutSession: true, mobileMenuIsDrawer: true, apiNeedsSession: true }));
} catch (error) {
  console.error(serverLog.split('\n').slice(-30).join('\n'));
  throw error;
} finally {
  await browser?.close();
  server.kill();
}
