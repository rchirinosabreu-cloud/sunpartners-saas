# Guía de uso de EventSuite

Para el equipo de Sun Partners. Explica qué se hace en cada parte del menú, en el orden en que aparece. Lo que cada persona ve depende de sus permisos: si un módulo no aparece en tu menú, pídele a un administrador que te lo marque en Equipo.

Se entra en https://eventsuite.sunpartners.com.co con usuario y contraseña. Tras varios intentos fallidos el ingreso se bloquea unos minutos.

## Ojo al Dato (inicio)

Es el tablero del día. Muestra el progreso de tareas del mes, el total de eventos realizados, los anuncios del equipo, las alertas de inventario comprometido y los logros recientes.

- **Cartelera Digital.** Con «Nuevo Anuncio» se publica un mensaje para todo el equipo. Los anuncios se pueden editar y borrar.
- **Alertas de inventario comprometido.** Aparecen cuando una cotización se aprobó con más unidades de las que hay disponibles. Sirven para saber qué hay que conseguir antes del evento.
- **Campana** (arriba a la derecha). Avisa de las novedades que te tocan.

## Cotizaciones

La lista muestra cada cotización con su evento, cliente, consultor, fecha, estado y total. Se puede buscar y filtrar por estado. Un consultor ve las suyas; quien tiene la casilla «Ver y gestionar las de todo el equipo» ve todas.

### Crear una cotización

El constructor tiene cuatro pasos. El total se actualiza arriba mientras se llena.

1. **Cliente.** Se elige un cliente guardado y sus datos se llenan solos, o se crea uno con «Nuevo Cliente». Si el cliente tiene varios contactos, se elige a cuál va dirigida. Aquí también van los datos del evento: nombre, lugar, tipo y duración.
2. **Logística.** Fechas y horas de montaje, evento y desmontaje. De estas fechas depende el cálculo de disponibilidad de la bodega.
3. **Inventario.** La tabla de lo que se cobra. Cada botón agrega un tipo de fila:
   - **+ Equipo**: un artículo del catálogo. Trae su precio de alquiler y el del día adicional; ambos se pueden ajustar.
   - **+ Personalizado**: una composición, es decir, un paquete armado con varios artículos de bodega que se cobra como uno solo. Se puede guardar en el catálogo para reutilizarla.
   - **+ Externo**: un servicio de un proveedor. Se anota el precio de venta, el proveedor y su costo, y la ventana muestra el margen.
   - **+ Personal**: transporte, cargue o personal.
   
   En cada fila se ajustan cantidad, días, valor del primer día y valor del día adicional. El lápiz edita una composición o un externo; la caneca borra la fila.
4. **Cierre.** «Finalizar Propuesta Maestro» guarda la cotización como borrador y abre su detalle.

### Detalle de una cotización

- **PDF interno**: descarga la cotización en PDF.
- **Enviar portal**: genera el enlace privado para el cliente. El enlace es largo y aleatorio; solo lo abre quien lo tiene.
- **Editar**: vuelve al constructor con los datos cargados.
- **Estado**: Borrador, Enviada, Aprobada, Cambios solicitados, Pendiente OC o Cancelada. Al aprobar, la plataforma revisa la bodega. Si falta inventario muestra el déficit y pregunta si se aprueba con sobreventa; si se acepta, quedan alertas en Ojo al Dato.
- **Pestañas**: Cotizador (lo cobrado y los costos), Logística Fechas (línea de tiempo), Bitácora Interna (notas que el cliente no ve) e Historial (quién hizo qué y cuándo).
- **Planeador**: en una cotización aprobada abre la mesa de trabajo logística, con el inventario asignado, el personal, los viáticos, las observaciones y el presupuesto. Se puede imprimir.

### Lo que ve el cliente en el portal

El cliente abre el enlace sin usuario ni contraseña y ve la propuesta completa. Puede aceptarla, cargando la orden de compra o indicando que la envía por correo, o pedir ajustes explicando el motivo (cantidades, fechas, lugar, productos u otros). Lo que pida aparece en el detalle como «Ajustes solicitados por el cliente» y la cotización pasa a Cambios solicitados.

## Tasks

Tablero de pendientes por columnas. Las tarjetas se arrastran de una columna a otra según avanzan. Se crean con el botón de nueva tarea, se asignan a un responsable y se pueden ligar a un cliente. El filtro «Todos los responsables» deja ver las de una sola persona. Borrar tareas pide la casilla «Borrar tareas».

## Bodega

El inventario físico. Cada artículo tiene nombre, bodega, sección, valor unitario, estado operacional (activo, mantenimiento o dañado) y las unidades por clase: A (VIP), B (operación) y C (taller). La existencia total es la suma de las tres clases.

Se crea, se edita y se archiva desde esta pantalla. Archivar pide confirmación y la casilla «Archivar o borrar ítems»; lo archivado no se pierde y un administrador puede recuperarlo.

## Catálogo

Lo que se vende. Cada ítem del catálogo tiene su nombre comercial y su precio de alquiler, y puede ser de tres tipos:

- **Ligado a bodega**: toma sus existencias del artículo de bodega al que apunta. Cambiar cantidades aquí cambia la bodega.
- **Composición**: un paquete de varios artículos de bodega.
- **Externo**: un servicio de un proveedor, con su costo base.

Lo que se elige con «+ Equipo» en una cotización sale de aquí.

## Clientes

Directorio de clientes con empresa, NIT o identificación, contacto principal y estado. Cada cliente puede tener varios contactos. La plataforma no deja repetir un NIT ni un correo. Borrar un cliente pide confirmación y la casilla «Borrar clientes».

## CRM

Aquí se anota a cada persona o empresa que pregunta por un evento, desde el primer mensaje hasta que su cotización queda aprobada. Lo ve quien tenga la casilla «CRM» en Equipo.

- **Nueva oportunidad.** Basta el nombre del contacto o de la empresa. Lo demás (teléfono, tipo de evento, fecha, valor estimado) se completa cuando se sepa.
- **Tablero.** Los números del día y una columna por etapa. Una tarjeta se arrastra a otra columna para cambiarla de etapa, o a «Ganado», «Perdido» o «Descartado» para cerrarla. Perder pide escribir el motivo.
- **Ficha.** Se abre al tocar una oportunidad. En «Registrar gestión» se anota cada llamada, mensaje o visita, y qué sigue y para cuándo. Todo queda en la bitácora y no se borra.
- **Semáforo.** Se calcula solo: rojo si el seguimiento lleva más de 7 días vencido, si pasan 21 días sin gestión o si van 3 gestiones seguidas sin respuesta; verde si el cliente respondió en la última semana; amarillo en lo demás. Se puede fijar a mano escribiendo el motivo.
- **Seguimientos.** La lista de trabajo del día: vencidos, hoy, esta semana y sin fecha.
- **Convertir en cliente.** Crea la ficha en Clientes con los datos de la oportunidad, sin volver a escribirlos y sin exigir NIT. Si el correo ya es de un cliente, ofrece enlazarla a ese cliente.
- **Crear cotización.** Abre el constructor con el cliente y el nombre del evento ya puestos. Al guardar, la cotización queda enlazada y la oportunidad avanza sola: a «Cotización enviada» cuando se envía al portal, a «Aprobada» cuando el cliente la aprueba y a «Ganado» cuando queda confirmada.
- **Archivar.** Saca la oportunidad del tablero sin borrarla. En Oportunidades, «Ver archivadas» las muestra y permite recuperarlas.

## Tesorería

Las cifras de Tesorería son confidenciales: solo las ve quien tenga marcada la casilla «Tesorería» en Equipo, y no aparecen en el inicio ni en pantallas de todo el equipo. Dentro hay tres niveles:

- **Solo consultar**: con la casilla «Tesorería» sola, la persona ve órdenes, documentos, carteras, bancos, caja menor e informes, pero no encuentra botones para registrar ni anular. Un aviso arriba se lo recuerda.
- **Registrar y editar**: la casilla «Registrar y editar en Tesorería» deja crear y corregir documentos, órdenes, terceros y cuentas, recaudar, pagar, cargar extractos y conciliar.
- **Anular, cerrar y deshacer**: la casilla «Anular, cerrar y deshacer en Tesorería» deja anular o reactivar documentos y órdenes, cerrar o reabrir órdenes, deshacer conciliaciones y eliminar un mes cargado.

El servidor aplica lo mismo: aunque alguien llegue a un botón que no le corresponde, la operación se rechaza. Un administrador puede todo.

Una cotización aprobada aparece sola en la lista de Eventos como orden **Contratado**, con su número, cliente, evento y fechas, sin digitarla otra vez. Mientras no tenga documentos lleva la marca «sin documentos». Por eso la lista tiene más órdenes que la tesorería anterior.

El detalle de cada orden trae además una sección de **Logística**: el renglón «Remisión» dice cuántos renglones y unidades salen al evento según su Mesa de trabajo, y al abrirlo muestra la lista por bloques, igual que la remisión impresa, sin costos. Desde ahí se salta a la Mesa de trabajo. Las órdenes viejas traídas de la tesorería anterior no tienen esta sección.

La **campana** de arriba avisa, solo a quien tiene Tesorería, tres pendientes: clientes con cartera de más de 60 días, órdenes de meses vencidos que siguen abiertas y el reembolso de caja menor cuando venció su plazo o el fondo llegó al tope. Los avisos cuentan y no muestran valores; cada uno lleva a la vista donde se resuelve. A quien no tiene Tesorería la campana no le muestra nada de esto.

En el detalle de una cotización con orden, quien tiene Tesorería ve una tarjeta con lo facturado, lo que falta por cobrar, los costos y el resultado. Si además puede registrar y queda valor por facturar, la tarjeta ofrece «Registrar factura de venta» con los datos ya puestos.

## Equipo

Solo para quien tiene el módulo Equipo. Aquí se crean las personas, se les asigna rol y se activan o desactivan.

- **Rol de permisos**: Administrador, Editor o Consultor. Al elegirlo, las casillas se marcan con lo que ese rol propone.
- **Permisos por módulo**: las casillas deciden qué módulos ve esa persona y qué acciones delicadas puede hacer. Se pueden marcar y desmarcar una por una. Un administrador entra a todo y sus casillas no se pueden desmarcar.
- Los cambios valen de inmediato, sin que la persona tenga que volver a entrar.

La lista completa de qué permite cada casilla está en [MATRIZ_DE_PERMISOS.md](MATRIZ_DE_PERMISOS.md).

## Mi perfil

Se abre desde tu nombre, abajo en el menú. Ahí cambias tu foto, tus datos y tu contraseña (mínimo 8 caracteres; pide la contraseña actual).

## Si algo falla

- **«Esta pantalla no se pudo mostrar».** Una pantalla tuvo un error. El menú sigue funcionando: usa «Recargar» o «Ir al inicio». Si se repite, avisa qué estabas haciendo.
- **Un módulo no aparece o dice «Acceso denegado».** Falta el permiso. Lo marca un administrador en Equipo.
- **Te sacó de la sesión.** La sesión vence al día por seguridad. Vuelve a entrar.
- **Se borró algo por error.** Lo archivado o borrado queda marcado y un administrador puede recuperarlo.
