# Panel de plataforma (super-admin)

El **super-admin** es el dueño de la plataforma (tú): administra **todos** los negocios
clientes, define los planes y registra los cobros. Es distinto del dueño de un negocio.

## Acceso

- Es un **super-usuario de Django** (`is_superuser`). Se crea con:
  ```bash
  docker compose exec backend python manage.py createsuperuser
  ```
- Al entrar en **http://localhost:5180** con ese usuario, el sistema muestra el **panel de
  plataforma** (no el panel de negocio). La decisión la toma `/auth/me/` con el campo
  `is_platform_admin`.

## Tablero de plataforma

Al cargar el panel, arriba de la lista de negocios aparecen cuatro tarjetas de resumen:

| Tarjeta | Qué muestra |
|---------|-------------|
| **Negocios** | total · activos · vencidos |
| **Ingreso mensual** | planes + extras de los negocios en línea, precio anual ÷ 12 (la prueba aporta $0) |
| **Ventas de la plataforma** | suma de todos los pedidos no cancelados de todos los negocios + número de pedidos |
| **Por cobrar este mes** | planes + extras de negocios vencidos o que vencen este mes; abajo, lo ya cobrado en el mes |

Estos datos los devuelve el endpoint `GET /api/admin/stats/`. Debajo de las tarjetas hay una **gráfica de ventas** (últimos 6 meses) y un **calendario de cobros** que resalta los días en que vence algún negocio.

## Qué puede hacer

Desde el panel verás la lista de todos los negocios, y por cada uno:

| Acción | Cómo |
|--------|------|
| **Ver** nombre, estado, enlace de vitrina y correo del dueño | en la tarjeta |
| **Suspender / Activar** | botón (la vitrina lo respeta al instante) |
| **Asignar plan** | menú desplegable (activa los módulos del plan y fija el próximo cobro) |
| **Ver módulos activos** | en la propia tarjeta |
| **Agregar extras** | botón "Gestionar" → interruptor y precio al año |
| **Registrar un pago y ver los anteriores** | botón "Registrar pago" |
| **Crear/editar planes** | botón **"Planes"** (ver sección "Planes") |
| **Dar de alta un negocio** | botón "Nuevo negocio" (crea el negocio + su dueño) |
| **Resetear contraseña del dueño** | botón "Contraseña" → se genera y muestra una contraseña temporal |

## Cobros

Lo que se cobra es **plan + extras**; el total aparece en la tarjeta del negocio.

| Estado | Condición |
|--------|-----------|
| `Sin fecha de cobro` | No tiene próximo cobro; no se pausa |
| `Prueba gratis` | Está probando su plan |
| `Por cobrar` | El cobro es hoy |
| `Al corriente` | El próximo cobro está en el futuro |
| `Vencido` | Ya pasó la fecha; la página sigue en línea **7 días** (`DIAS_GRACIA`) |
| `Pausado por falta de pago` | Se acabaron los 7 días; los clientes no ven la página ni pueden pedir |

- **Asignar un plan anual** pone el cobro para ese mismo día: el primer pago abre el año. Si el negocio ya tenía una fecha futura, se respeta.
- **Registrar pago** guarda monto, forma de pago y nota, adelanta el próximo cobro un año y vuelve a poner la página en línea. Los pagos anteriores se ven en la misma ventana.
- **Prueba gratis**: con el plan ya asignado, el botón "Dar 30 días de prueba gratis" mueve el cobro 30 días (la fecha se puede cambiar). Solo para negocios sin pagos registrados. No cuenta en el ingreso mensual. Al terminar toca cobrar, con los mismos 7 días de gracia.
- **Paquete con tarjetas NFC**: si el plan tiene paquete, se marca en el negocio y el siguiente cobro es ese precio. Al registrar el pago queda anotado cuántas tarjetas incluyó, y la renovación vuelve al precio anual.
- **La pausa es automática** y se calcula al consultar el negocio: no necesita ninguna tarea programada y no borra nada. El dueño puede seguir entrando a su panel, donde ve el aviso.
- **Suspender** es aparte y manual.

## Soporte — Reset de contraseña

El botón **"Contraseña"** en cada tarjeta llama a `POST /api/admin/negocios/<id>/reset-password/`. El backend genera una contraseña temporal segura y la devuelve en un modal con botón "Copiar". El super-admin se la comparte al dueño por el canal que prefiera; el dueño puede cambiarla al entrar desde su perfil.

## Planes

Se gestionan con el botón **"Planes"** (crear, editar, borrar). Solo el super-admin los ve.

| Plan inicial | Para quién | Qué incluye |
|---|---|---|
| **Catálogo** | Vendedores | Catálogo con carrito, pedido por WhatsApp, existencias y lista de pedidos |
| **Menú digital** | Restaurantes que solo muestran su carta | Menú de solo ver; el dueño cambia platillos, precios, fotos y agotados |
| **Restaurante completo** | Restaurantes que reciben pedidos | Menú, pedidos desde la mesa a la pantalla del negocio, ventas, ticket por WhatsApp y cupones |

- Los planes son anuales y necesitan al menos el Menú o el Catálogo.
- Un plan puede tener un **paquete**: cuántas tarjetas NFC trae y el precio total del primer año.
- **Editar un plan** aplica el cambio a los negocios que ya lo tienen.
- **Cambiar o borrar el plan** de un negocio conserva sus extras. Sin plan, el negocio muestra su menú de solo ver.

`seed_planes` crea estos tres solo si no hay ningún plan: no revive los borrados ni pisa precios editados.

## Módulos

Son lo que un plan puede incluir, y lo que se puede agregar como **extra** con "Gestionar":

| Módulo | Qué enciende |
|---|---|
| **Menú digital** | La carta del restaurante |
| **Pedidos en restaurante** | Botón de pedir en el menú, y en el panel Pedidos, Ventas y Mesas. Necesita el Menú |
| **Catálogo con WhatsApp** | La tienda con carrito, y en el panel Pedidos y "Tienda y WhatsApp" |
| **Cupones y ofertas** | Códigos de descuento, y ofertas por producto con días y horario |

Existencias, agotados, idiomas y QR vienen incluidos: no son módulos. Lo que trae el plan no se apaga suelto.

## Seguridad

- Todas las rutas `/api/admin/` exigen `IsPlatformAdmin`. Un **dueño normal recibe 403**;
  sin sesión, **401**. Hay pruebas automatizadas que lo verifican.
- El control en el frontend (mostrar el panel solo a super-admins) es **solo UX**: la
  autoridad real es el backend.
