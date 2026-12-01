# Sunpartners SaaS - Reglas del Agente

Este archivo dicta las normas y convenciones para el desarrollo de la plataforma Sunpartners SaaS.

## 1. Infraestructura y Base de Datos
Base de Datos: Usar siempre PostgreSQL en producción (Railway). NUNCA cambiar a SQLite.

Fechas: Todas las fechas deben sincronizarse en UTC-5 (Bogotá/Colombia).

Arquitectura de Inventario: Implementar el sistema de Doble Inventario:

Inventory_Bodega: Fuente de verdad para stock físico y costos internos.

Inventory_Commercial: Catálogo con nombres editables y precios de alquiler sugeridos.

Sincronización: Cualquier cambio en existencia_total o estado en Bodega debe impactar automáticamente a la tabla Comercial.

## 2. Desarrollo y Calidad (Regla de Oro)
Validación Obligatoria: PROHIBIDO realizar un Pull Request (PR) o dar por terminada una tarea sin adjuntar video o captura de pantalla del funcionamiento real.

TDD Estricto: El agente debe aplicar TDD para toda la lógica de datos y cálculos antes de la implementación de la interfaz.

Aprobación Visual: Instrucción obligatoria: El agente debe aplicar TDD y enviar capturas de pantalla de la UI para aprobación del usuario antes de realizar cualquier PR.

Pruebas de Independencia: Para campos de fecha, se debe demostrar en video que el cambio en un input no afecta a los otros 5.

Testing: Usar Vitest y Playwright para verificar la lógica de cálculo y la independencia de estados.

## 3. Seguridad
Autenticación: JWT manejado exclusivamente a través de HttpOnly Cookies para evitar vulnerabilidades XSS.

Hashing: Las contraseñas de usuario deben hasearse siempre con Bcrypt antes de guardarse en la base de datos.

## 4. Sistema de Diseño (Sunpartners Premium Style)
Estética: Estrictamente Clean & Premium. Priorizar el espacio en blanco y sombras sutiles.

Tipografía: Urbanist para toda la interfaz (cuerpo, tablas, cifras y títulos). No usar fuentes serif. La marca va con los archivos del logo (`client/public/logo_sp*.png`), nunca escrita con otra fuente.

Escala: título de pantalla 24px/600 (`.ui-page-title`), título de sección 16px/600 (`.ui-section-title`), texto 14px, etiquetas 12px (`.ui-label`). Peso máximo 700. No inventar tamaños fuera de la escala.

Paleta de Colores (marca 2026, la del sitio sunpartners.com.co):

Primario (Azul petróleo): #003C56 para botones principales y acentos de marca; #122F3F para el menú lateral.

Acento (Naranja): #F26B3A para el elemento activo y avisos puntuales.

Neutros cálidos: crema #F4E7D3, arena #C8A57F, fondo #FBF8F3, tarjetas en blanco con borde #E9E3D9.

Una sola fuente de color: los tokens de `client/src/index.css` (y `client/src/lib/brand.js` para PDF y confeti). Prohibido escribir colores sueltos (`#...`, `bg-[#...]`) en pantallas; `client/tests/designTokens.test.js` lo impide. Las familias azul, cian, ámbar, amarillo y gris de Tailwind ya están reasignadas a la marca. Botón principal siempre `bg-primary`; el naranja queda para avisos y para marcar lo activo. Rojo solo para errores y borrar; verde solo para estados correctos.

Prohibición Visual: no usar negro puro en bloques ni franjas; los fondos oscuros van en azul petróleo.

Componentes: bordes de 1px, radio de 8px y sombras suaves. Toda pantalla de lista se arma con las mismas piezas y no con clases sueltas: contenedor `.ui-page`, cabecera `PageHeader` (título, subtítulo, buscador `SearchInput` y botones `.ui-btn`), tabla `.ui-table-wrap` + `.ui-table`, estados con `StatusBadge` / `.ui-badge-*` y acciones de fila con `.ui-icon-btn`. Un solo botón principal (`.ui-btn-primary`) por pantalla; los demás van en `.ui-btn-secondary`. Texto de botones en minúscula normal, nunca todo en mayúsculas. Los campos de formulario toman su aspecto de la regla global de `client/src/index.css` (borde, radio, foco); no darles bordes ni fondos propios. Etiquetas de campo con `.ui-field-label`. Toda ventana emergente usa `components/ui/Dialog.jsx` (formularios) o `components/ui/Modal.jsx` (mensajes): se cierra con Esc, con clic afuera y con la X; los formularios largos van anchos (`size="lg"` o `"xl"`) y en columnas en vez de una sola columna alta. No armar ventanas a mano con `fixed inset-0`. Nunca usar `window.confirm`, `alert` ni `prompt`: las confirmaciones van con `confirmDialog()` de `components/ui/ConfirmDialog.jsx`.

## 5. Lógica de Negocio y Cálculo
Motor de Cálculo Unificado: Aplicar la fórmula obligatoria para Inventario, Personal y Transporte:
Total = (Cant * Vr.1erDía) + (Cant * (Días - 1) * Vr.DíaAdic)

Independencia de Fechas: Mantener 6 variables de estado únicas para la logística (montaje_inicio/fin, evento_inicio/fin, desmontaje_inicio/fin).

Cero Hardcoding: Todos los valores de la calculadora (Días, Cantidad, Precios) deben ser editables por el usuario en tiempo real.
