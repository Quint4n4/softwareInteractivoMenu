# Panel del dueño

El dueño de un negocio entra en **http://localhost:5180** con su usuario y contraseña. Ahí administra todo su negocio. Tiene cuatro secciones, abajo en el celular y a la izquierda en la computadora. Abre en Pedidos; si el negocio aún no tiene productos, abre en Productos.

Cada negocio ve solo lo de su plan: **Catálogo** no tiene Ventas ni Mesas; **Menú digital** tampoco tiene Pedidos; **Restaurante completo** tiene las cuatro secciones. Si el plan vence, arriba aparece un aviso con el día en que la página se pausa.

## Pedidos

Un solo tablero para el restaurante y la tienda. Se refresca solo cada 5 segundos.

```
(Por confirmar) → Nuevos → Preparando → Listos → entregado
```

- Cada pedido tiene **un botón principal** que lo pasa al siguiente estado. Al entregarse sale del tablero y queda en Ventas.
- En el celular los estados son pestañas; en pantallas anchas, columnas.
- **Por confirmar** aparece con el módulo Catálogo: son los pedidos de tienda que llegan por WhatsApp. Al confirmarlos bajan las existencias y cuentan como venta; al cancelarlos, las existencias vuelven.
- **Liberar mesa** pasa a Entregado todos los pedidos activos de esa mesa.
- **Ticket** imprime o guarda como PDF; **WhatsApp** aparece si el cliente dejó su número.

## Productos

- Las categorías son pestañas. El interruptor de cada producto indica si está **disponible**; al apagarlo sale Agotado en la página del cliente.
- Tocar un producto lo abre para editarlo. Foto, nombre, precio, categoría, descripción y **opciones para el cliente** están a la vista; lo demás (más fotos, variantes, paquete, existencias, traducción, límite diario) está en **Más opciones**.
- **Opciones para el cliente**: grupos de preguntas ("¿Qué tan picante?", "Extras"). Cada grupo puede ser obligatorio, tiene un máximo a elegir y cada opción puede sumar al precio. Los **tamaños** con existencias propias siguen en Más opciones.
- **Portada**: lo primero que ve el cliente. Hasta 6 **destacados** (producto del mes, nuevo o recomendado) y, con el módulo Cupones y ofertas, **ofertas** con descuento, días, horario y fecha de término. Lo agotado no sale.
- **Ordenar y categorías**: tocar la imagen de una categoría abre las opciones: subir una, usar la foto de un producto o elegir una de 16 ilustraciones. También crear, renombrar, traducir, mover y borrar categorías, y mover o borrar productos.
- Con el módulo **Catálogo**, arriba se elige entre Menú y Catálogo. Son colecciones distintas (`tipo=menu` / `tipo=catalogo`) con el mismo editor.

## Ventas

- Total, número de pedidos y promedio de hoy, 7 o 30 días. No cuenta los cancelados ni los que están por confirmar.
- Lo más vendido y, en 7 días, pedidos por día.
- Al tocar un pedido se abre completo, con Imprimir y WhatsApp.
- Se calcula con los 200 pedidos más recientes; si no alcanzan para el periodo, la pantalla lo dice.

## Mi negocio

- **QR general** para descargar y enlace para copiar (`/v/<slug>`).
- **Nombre y logo**, **Color** e **Idiomas** (español es la base; inglés es opcional).
- **Tienda y WhatsApp** *(módulo Catálogo)*: el WhatsApp que recibe los pedidos y las formas de entrega. Si el negocio tiene menú y catálogo, también qué ven los clientes.
- **Mesas**: cuántas hay y el QR de cada una (`/v/<slug>?mesa=N`). Aparece solo si el negocio recibe pedidos en restaurante.
- **Cupones** *(módulo Promociones)*.

---

## Nota sobre tickets y WhatsApp

El envío de tickets funciona sin API externa:

- **Imprimir / PDF:** `window.print()` del navegador. El encargado elige "Guardar como PDF" en el diálogo.
- **WhatsApp:** enlace `wa.me` con el texto del ticket. El encargado lo envía desde su propio WhatsApp.

Mandar el PDF automáticamente desde el número de empresa requeriría la **API de WhatsApp Business** (de paga). Se decidió no usarla en esta fase.

---

## Nota de seguridad (tokens del dueño)

El token JWT del dueño vive en `localStorage` (`vd_access` / `vd_refresh`). Antes del despliegue a producción se debe migrar a cookies `httpOnly` para eliminar el vector XSS. Requiere HTTPS y manejo de CSRF. Por ahora es aceptable con las protecciones XSS actuales del proyecto.
