import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    rules: {
      // Un `catch (err)` que no usa el error es normal en este código: se avisa a la persona con un mensaje fijo.
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]', argsIgnorePattern: '^_', caughtErrors: 'none' }],
      // Regla nueva de React 19 que pide reescribir seis efectos que hoy funcionan. Queda como aviso
      // hasta que esos efectos se reescriban con sus pruebas; no frena la revisión automática.
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
  {
    // Archivos que exportan a propósito algo más que componentes (variantes de estilo, el contexto de sesión).
    files: ['src/components/ui/**', 'src/context/**'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  {
    // Configuración y pruebas que corren en Node, no en el navegador.
    files: ['vite.config.js', 'vitest.config.js', 'tests/**', 'src/tests/**'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
])
