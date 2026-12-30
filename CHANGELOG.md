# Changelog — GER

Formato basado en [Keep a Changelog](https://keepachangelog.com/es/1.0.0/).

---

## [Sin publicar]

### Añadido — Portada, ofertas e imagen de categoría
- **Portada del menú**: al entrar ya no salen todos los productos, sino los destacados (producto del mes, nuevo o recomendado), las ofertas de hoy y el botón "Ver todo el menú".
- **Ofertas por producto** (módulo Cupones y ofertas): porcentaje o precio, por días y horas, con fecha de término. Cada negocio puede elegir su horario.
- **El precio lo decide el servidor**: si una oferta termina con el pedido abierto, el cliente ve el precio nuevo antes de confirmar. Los cupones no se suman a productos en oferta. El pedido guarda también el precio normal.
- **Imagen de categoría a elección del dueño**: su foto, la de un producto o una de 16 ilustraciones.
- Migraciones `accounts/0011`, `accounts/0012`, `catalog/0006`, `orders/0010` y `promociones/0002`.

### Cambiado — Planes, módulos y cobros
- **Tres planes**: Catálogo (vendedores), Menú digital (restaurantes, solo ver) y Restaurante completo (pedidos a la pantalla, ventas, ticket y cupones). Cada uno muestra al dueño y al cliente solo lo suyo.
- **Cuatro módulos reales**; se quitaron los que no tenían función. Existencias, ventas e idiomas ya no aparecen como extras.
- **El menú de solo ver no acepta pedidos**, tampoco por la API, y un catálogo oculto tampoco.
- **Editar un plan** llega a los negocios que ya lo tienen, y **cambiarlo** conserva los extras.
- **Pagos con historial**: monto, forma de pago y nota. Los totales cuentan los extras.
- **Pausa automática** 7 días después de vencer; registrar el pago la quita. El dueño ve el aviso en su panel.
- **Prueba gratis** de 30 días para cualquier plan, y **paquete** de plan con tarjetas NFC a un solo precio.
- **Lo agotado se queda en el menú** con la palabra "Agotado", en vez de desaparecer.
- Migraciones `accounts`: `0010_prueba_y_paquete_tarjetas`, `0008_planes_reales_y_pagos` y `0009_datos_planes_reales`, que pasa los negocios existentes sin quitarles nada.

### Añadido — Menú con fotos
- **El menú del cliente se ve con imágenes**: categorías ilustradas y productos con foto, precio y nombre. La descripción y la configuración aparecen al abrir el producto.
- **Grupos de opciones** por producto, obligatorios u opcionales, con extras que se cobran. La cocina, el ticket y WhatsApp muestran lo elegido.
- **Imagen por categoría**, que el dueño puede cambiar en Productos → Ordenar y categorías.
- El botón "atrás" del celular cierra el producto o el pedido sin salir del menú.

### Añadido — Catálogo con pedidos por WhatsApp
- **Qué ven tus clientes**: el dueño elige menú, catálogo o los dos en **Marca**. Activar el módulo Catálogo ya lo muestra.
- **WhatsApp del negocio**: el pedido de tienda se guarda en GER y abre WhatsApp con el mensaje escrito, dirigido al negocio. Entra como **Por confirmar** y no cuenta como venta hasta que el dueño lo confirma.
- **Compra de tienda** en una sola pantalla: sin mesa, propina ni tiempo estimado; con entrega a domicilio, punto de encuentro o recoger, y pago en efectivo o transferencia.
- **Variantes**: el cliente elige tono, talla o tamaño, y se cobra su precio. Cada una puede llevar sus existencias.
- **Existencias**: bajan al confirmarse el pedido, vuelven si se cancela y en cero el producto sale **Agotado**.
- **Buscador**, **enlace directo** por producto (`/v/<slug>?p=<id>`) y hasta **5 fotos adicionales**.
- **Cupones** de descuento (módulo Promociones).
- Configuración para publicar: ver [docs/publicar.md](docs/publicar.md).

### Cambiado — Pantallas más simples
- **Panel del dueño con 4 secciones** en vez de 9: Pedidos, Productos, Ventas y Mi negocio. En el celular van abajo. Cocina y pedidos de tienda comparten tablero; Métricas pasa a Ventas; Marca, QR, Mesas y Promociones pasan a Mi negocio.
- **El cliente entra directo al menú**, sin pantalla de bienvenida: una sola página con categorías arriba y una barra con su pedido.
- **El pedido se hace en una sola hoja**, sin pasos. Con el QR general y "Comer aquí" se pide el número de mesa.
- La propina ya no viene marcada (antes 10 %) y el pago inicia en efectivo.
- En Productos, el interruptor ahora significa **Disponible** (antes "Agotado").

### Cambiado — Marca GER
- El producto pasa de **Qarta** a **GER**: nombre, logo, ícono de la pestaña y pie "Hecho con GER".
- Colores **blanco y carbón**; el naranja solo aparece en el logo y para marcar la sección activa. Ver [docs/marca.md](docs/marca.md).
- El panel del dueño usa siempre los colores de GER. El color que elige cada negocio se ve en su vitrina y en las vistas previas.
- El logo completo sale solo en el login; en lo demás va el círculo. Se retira la mascota Qito.
- Nuevo color **Carbón** en la paleta de los negocios.

### Corregido
- Los errores al enviar un pedido, guardar un producto o cambiar un estado ahora se muestran.
- El panel ya carga más de 50 productos, categorías o negocios.
- Borrar un producto ya vendido explica por qué no se puede, en vez de fallar.
- La mesa del QR manda sobre la de una visita anterior; el editor ya no encima precio y nombre en el celular; las métricas usan pedidos reales; el QR se descarga para imprenta.
- El descuento del cupón aparece en el ticket y en el seguimiento.

### Técnico
- Migraciones `accounts/0007`, `catalog/0004`, `orders/0007`, `orders/0008` y `promociones/0001`.

---

## [0.7.0] — 2026-06-22

### Añadido — Capacidad operativa (configurable por el dueño)
- **Tiempo de preparación por platillo**: el dueño lo define en cada platillo; el **ETA del pedido** que ve el cliente ahora se **calcula** según lo que pidió (antes era fijo "18–22 min").
- **Límite diario por platillo**: el dueño pone un máximo por día. Al llegar al tope, el platillo se muestra **"Agotado hoy"** en el menú (no se puede pedir) y el checkout lo **rechaza** con un mensaje claro. Se reinicia solo cada día (se cuenta por fecha, sin cron).

### Técnico
- Campos `tiempo_preparacion` y `limite_diario` en `catalog.Item`; `eta_min` en `orders.Pedido`. Migraciones `catalog/0003` y `orders/0006`.
- `agotado_hoy` calculado en el menú público con una sola query agregada (sin N+1).
- `conftest.py`: limpia el cache de throttling entre tests (evita 429 falsos por acumulación); seguimiento de pedido ahora se testea por token.
- Guía para correr en otra máquina con copia exacta de datos (dump + `media/`) en [docs/desarrollo.md](docs/desarrollo.md).

---

## [0.6.0] — 2026-06-15

### Mejorado — UX del menú del cliente (pruebas con usuarios reales)
- **Bienvenida**: si el QR ya trae la mesa, solo pide el nombre (la mesa viene del QR; ya no se escribe a mano).
- **Categorías** más grandes y legibles; se quitó el "X opciones".
- **Tarjetas de producto** más grandes; íconos de la barra inferior más grandes.
- Botón **"Pedir"** en lugar del "+".
- **Botón flotante "Ver mi orden"** que aparece al agregar algo, con conteo y total.
- **Checkout en 3 pasos** guiados (Revisa tu orden → ¿Cómo pagar? → Confirma) en vez de un formulario largo.
- Botón **"Volver"** visible (con texto) en todo el flujo, no solo una flecha.
- Pago con tarjeta = **con la terminal en la mesa** (se quitó el pago en línea y la tarjeta guardada).

### Seguridad
- **Rate limiting** en toda la API (DRF throttling): login **8/min con bloqueo** anti-fuerza-bruta, registro 6/hora, y límites por audiencia (cliente / dueño / super-admin).
- **Token de pedido opaco**: el seguimiento público ya no usa el número secuencial `A-001`. Antes cualquiera podía enumerar pedidos y ver el nombre y teléfono de otros clientes; ahora se requiere un token no adivinable.
- **Throttle de pedidos POR RESTAURANTE** (no por IP): inmune a WiFi compartido, datos móviles y CGNAT.

### Técnico
- Migración `orders/0005_pedido_token`; `apps/orders/throttles.py` (throttles por slug).
- Nueva guía: [docs/seguridad.md](docs/seguridad.md) con el checklist de seguridad pendiente para el despliegue.

---

## [0.5.0] — 2026-06-12

### Marca — nace "Qarta"

El producto se renombra de **"Vitrina Digital"** a **Qarta** (de QR + carta; *"tu carta, en un QR"*).

**Identidad**
- **Logo**: una lupa sonriente naranja (buscar/ver la carta). Archivos transparentes en `frontend/public/`: `QartaLogo.png` (logo completo), `qarta-icon.png` (solo ícono).
- **Mascota "Qito"**: la misma lupa convertida en personaje amigable (`qito.png`, optimizada de 917 KB a ~70 KB).
- A los PNG con fondo blanco se les quitó el fondo con flood-fill (Pillow) conservando el blanco interior (la carita).

**Integración en el menú del cliente**
- **Splash** con el logo Qarta mientras carga el menú.
- **Qito** en la bienvenida (saludando), en la orden vacía y en un banner de "¡Gracias por tu compra!" al pedir.
- Pie **"Hecho con Qarta"** en todas las pantallas. La marca del restaurante sigue siendo la protagonista; Qarta aparece discreto.

**Rebrand de la plataforma**
- Login con el **ícono del logo** + "Qarta", botón de **ver contraseña** e inputs tipo píldora (estilo glass).
- Headers del panel del dueño y del super-admin con Qito + "Qarta".
- Título de la pestaña "Qarta — Panel" y **favicon** de Qito.

**Docs**
- Nueva guía de marca: [docs/marca.md](docs/marca.md).

---

## [0.4.0] — 2026-06-11

### Añadido

**Super-admin — Planes con módulos y ciclo de cobro**
- Los **planes** ahora son paquetes de **módulos ** a un precio. Botón **"Planes"** para crear/editar/borrar planes, marcando con casillas qué módulos incluye cada uno.
- Cada plan tiene un **ciclo de cobro**: **Prueba (3 meses)** o **Anual (12 meses)**. Ya no hay planes mensuales.
- Al **asignar un plan** a un negocio se activan **exactamente** sus módulos y se fija el próximo cobro a hoy + el ciclo.
- **"Registrar pago"** avanza el próximo cobro según el ciclo (3 o 12 meses), no un mes fijo.
- El **MRR** se calcula como ingreso mensual equivalente (precio anual ÷ 12; la prueba aporta $0).
- Cuatro planes de ejemplo (`seed_planes`): Prueba, Básico, Pro, Premium.

**Super-admin — Más módulos**
- Se amplió el catálogo de módulos.
- **Extras à la carte**: además de los del plan, se pueden activar módulos sueltos por negocio (botón "Gestionar").

**Super-admin — Rediseño glass y tarjeta de negocio**
- Rediseño visual **glassmorphism** (acento naranja, tarjetas esmeriladas, fondo de imagen) en el tablero, con **gráfica de ventas** (6 meses), **4ª tarjeta "Por cobrar este mes"** y **calendario de cobros**.
- La tarjeta de cada negocio se reorganizó en secciones (**Plan · Cobro · Módulos**) con los **módulos activos visibles como chips** y una barra de acciones aparte.

**Login — Rediseño glass**
- Login con estilo **glassmorphism** (tarjeta traslúcida, inputs tipo píldora), **botón para ver la contraseña**, y **fondo de imagen** tanto en el login como en el dashboard.

**Interfaz**
- Todas las confirmaciones nativas del navegador (`confirm`) se reemplazaron por **modales** propios (`ConfirmProvider` / `useConfirm`).

### Técnico
- Migraciones `accounts`: `0004_plan_modulos` (M2M plan↔módulos), `0005_alter_modulo_clave` (nuevos módulos), `0006_plan_ciclo`.
- `AdminTenantOutput` incluye `modulos_activos` (con prefetch, sin N+1).

---

## [0.3.0] — 2026-06-11

### Añadido

**Panel del dueño — QR y Mesas (fusionado)**
- La sección lateral **"Mesas"** desaparece; queda una sola sección **"QR y Mesas"** que agrupa en pantalla el QR general arriba y los QR por mesa abajo.
- El QR general se reetiqueta como **"QR general (para llevar y compartir)"**: sirve para pedidos para llevar, publicarlo en redes sociales o ponerlo en la puerta/mostrador (antes el texto decía "ponlo en tus mesas", lo que era incorrecto).
- Los QR de mesa siguen generándose igual: uno por cada mesa, apuntando a `/v/<slug>?mesa=N`.

**Panel del dueño — Ventas**
- Cada pedido en la lista de Ventas tiene ahora un botón **"Ver"** que abre un modal con la **orden completa**: platillos (cantidad, nota, importe), subtotal, propina, total, y los botones Imprimir y WhatsApp dentro del propio modal.

**Super-admin — Tablero de plataforma**
- Tres tarjetas de resumen al inicio del panel de plataforma:
  - **Negocios**: total de negocios · activos · vencidos.
  - **Ingreso mensual (MRR)**: suma de los precios de planes y módulos de los negocios activos.
  - **Ventas de la plataforma**: suma de todos los pedidos no cancelados de todos los negocios + número de pedidos.
- Alimentado por el nuevo endpoint `GET /api/admin/stats/`.

**Super-admin — Cobros / Suscripciones**
- Cada tarjeta de negocio muestra ahora una fila de suscripción con:
  - **Estado de pago** (chip): `Prueba` (sin fecha registrada), `Al corriente` (fecha futura), `Vencido` (fecha ya pasada).
  - **Próximo cobro**: campo de fecha editable (calendario); se guarda vía `PATCH /api/admin/negocios/<id>/`.
  - **Botón "Registrar pago"**: adelanta `proximo_cobro` exactamente un mes y reactiva el negocio si estaba suspendido; llama a `POST /api/admin/negocios/<id>/pago/`.

**Super-admin — Soporte / Reset de contraseña**
- Botón **"Contraseña"** en cada tarjeta de negocio: genera una contraseña temporal segura para el dueño y la muestra al super-admin en un modal con botón "Copiar". El dueño puede cambiarla al entrar. Llama a `POST /api/admin/negocios/<id>/reset-password/`.

**Backend**
- Campo `Tenant.proximo_cobro` (`DateField`, opcional/nulo): fecha del próximo cobro de la suscripción. Migración `accounts/0003_tenant_proximo_cobro`.
- `AdminTenantOutput` expone `proximo_cobro` y el campo derivado `estado_pago` (`prueba` / `al_corriente` / `vencido`).
- `AdminTenantUpdateInput` acepta `proximo_cobro` en el `PATCH`.
- Endpoint `GET /api/admin/stats/` (`IsPlatformAdmin`): devuelve `{ negocios_total, negocios_activos, negocios_suspendidos, negocios_vencidos, mrr, ventas_total, pedidos_total }`.
- Endpoint `POST /api/admin/negocios/<id>/pago/` (`IsPlatformAdmin`): registra pago, adelanta `proximo_cobro` un mes, reactiva el negocio y devuelve el negocio actualizado.
- Endpoint `POST /api/admin/negocios/<id>/reset-password/` (`IsPlatformAdmin`): genera contraseña temporal y devuelve `{ password }`.

### Cambiado

- La entrada lateral "QR" y "Mesas" son ahora una sola entrada **"QR y Mesas"** en el menú lateral del panel del dueño.
- El título de la sección QR cambia de "Código QR de tu vitrina" a "QR general (para llevar y compartir)" para distinguirlo de los QR por mesa.

### Pendiente conocido

- **Suspensión automática de negocios vencidos**: el campo `proximo_cobro` y el estado `vencido` ya existen, pero la suspensión automática requiere una tarea programada (cron/Celery beat). Se implementará en el despliegue a producción.
- **Token JWT del dueño en `localStorage`**: pendiente de migrar a cookies `httpOnly` al desplegar con HTTPS (ver entrada [0.2.0] para contexto).

---

## [0.2.0] — 2026-06-10

### Añadido

**Vitrina pública (cliente)**
- Pantalla de inicio con categorías en tarjetas grandes con imagen; el logo del negocio aparece en la cabecera.
- Navegación por categoría: el cliente toca una tarjeta, ve solo los productos de esa categoría y usa un botón "Atrás" para volver. Ya no existe la lista larga de todas las categorías juntas ni el buscador.
- Paleta de color viva inspirada en comida (Tomate, Mandarina, Mango, Aguacate, Pistache, Fresa, Mora, Arándano); el acento usa el color del negocio.
- El carrito ahora persiste en `localStorage` con la clave `vd_cart_<slug>`; no se pierde al recargar la página.
- Pantalla de seguimiento: botón "Ver / enviar ticket" que muestra el recibo al cliente (solo lectura).
- Campo WhatsApp en el checkout (opcional); se guarda en el pedido para que el negocio le envíe el ticket.
- QR por mesa: si la URL incluye `?mesa=N` (ej. `/v/prueba?mesa=5`), la pantalla de bienvenida llega con la mesa prellenada; el cliente solo escribe su nombre.

**Panel del dueño (admin)**
- Sección nueva **Ventas**: tarjetas de resumen (ventas totales, número de pedidos, ticket promedio) y lista de pedidos con botones "Imprimir" y "WhatsApp".
- Botón **Imprimir** en Ventas y Cocina: usa `window.print()` del navegador; desde el diálogo de impresión se puede guardar como PDF.
- Botón **WhatsApp** en Ventas y Cocina: abre `wa.me` con el ticket pre-escrito en el cuerpo; el encargado lo envía desde su cuenta de WhatsApp. Se deshabilita si el pedido no tiene teléfono.
- Barra **Mesas ocupadas** en Cocina: muestra un botón "Liberar mesa" por cada mesa con pedidos activos; al confirmar, marca esos pedidos como entregados.
- Sección nueva **Mesas**: el dueño registra cuántas mesas tiene el negocio (`num_mesas`) y la app genera un QR descargable por cada una, apuntando a `/v/<slug>?mesa=N`.

**Backend**
- Campo `Pedido.telefono` (`CharField`, opcional): WhatsApp del cliente; se acepta al crear el pedido y se devuelve en la respuesta. Migración `orders/0004_pedido_telefono`.
- Campo `Tenant.num_mesas` (`PositiveIntegerField`, default `0`): número de mesas del negocio; editable vía `PATCH /auth/branding/`. Migración `accounts/0002_tenant_num_mesas`.

### Cambiado

**Vitrina pública (cliente)**
- La pestaña inferior "Menú" se elimina; las pestañas quedan: **Inicio · Orden · Pedido**.
- El término "Carrito" se renombra a **"Orden"** en toda la interfaz de la vitrina.
- Tipografía limpia tipo sistema (sans-serif); se quitaron la fuente serif Playfair Display y la cursiva Sacramento.
- Los productos se muestran en cuadrícula (imagen arriba, nombre y precio abajo).

**Panel del dueño (admin)**
- La sección Branding ya no tiene selector de tipografía; la fuente del admin es fija.

### Pendiente conocido (trabajo futuro)

- El token JWT del dueño vive en `localStorage` (`vd_access` / `vd_refresh`). Antes del despliegue a producción se debe migrar a cookies `httpOnly` para eliminar el vector XSS. Requiere HTTPS + manejo de CSRF. Por ahora es aceptable con las protecciones XSS actuales.
- El envío automático del ticket PDF al cliente por WhatsApp (desde el número de la empresa) requeriría la API de WhatsApp Business (de paga); se decidió no usarla en esta fase. El flujo actual es manual: el encargado descarga el PDF y lo adjunta a mano si lo necesita.

---

## [0.1.0] — 2026-06-04 *(commit 1914d89)*

### Añadido

- Arquitectura base: Django + DRF + PostgreSQL + React/Vite/TypeScript, dockerizado.
- Multi-tenant con modelo `Tenant`; cada negocio tiene su propio slug y vitrina en `/v/<slug>`.
- Panel del dueño: editor de menú (categorías, platillos, fotos, variantes, arrastrar para reordenar), sección Marca (logo, color de acento), QR descargable, tablero Cocina.
- Vitrina pública: menú por QR, multi-idioma ES/EN, modo tienda (catálogo).
- Plataforma super-admin: alta/suspensión de negocios, planes y módulos.
- Módulo Catálogo: el dueño crea productos; el cliente compra desde la vitrina; el dueño gestiona los pedidos.
