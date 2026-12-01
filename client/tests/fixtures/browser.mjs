// Un solo sitio para abrir el navegador de los recorridos. E2E_BROWSER_PATH apunta a un Chromium ya instalado
// cuando la versión de Playwright del repositorio no trae el suyo (por ejemplo, en un contenedor de trabajo).
import { chromium } from 'playwright';

export const launchBrowser = (channel) => chromium.launch({
  headless: true,
  channel: channel || undefined,
  executablePath: process.env.E2E_BROWSER_PATH || undefined
});
