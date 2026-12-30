# Vitrina pública (lo que ve el cliente)

Es la página que el comensal abre al **escanear el QR** del negocio:

```
http://localhost:5180/v/<slug>
```

Ejemplo de la demo: `http://localhost:5180/v/prueba`. En producción sería el subdominio o dominio propio del negocio.

## Flujo del cliente

```
Menú → Tu pedido → Seguimiento
```

1. **Menú:** abre directo, sin preguntas y con el menor texto posible. Arriba van el buscador y las categorías como imágenes; abajo, la **portada**: los destacados en grande, las **Ofertas de hoy** y el botón **Ver todo el menú**, que abre los favoritos y cada categoría en filas que se deslizan. Sin destacados ni ofertas se ven los favoritos y, si tampoco hay, el menú completo. Cada producto muestra solo foto, precio y nombre.
   - Tocar una categoría la abre en cuadrícula.
   - El **+** agrega directo. Si el producto tiene algo obligatorio por elegir, lo abre.
2. **Producto:** foto grande, descripción y configuración (tamaño, opciones y extras). El botón muestra el precio ya con extras.
3. **Tu pedido:** se abre con la canasta. Pide nombre y forma de pago; nota, propina (ninguna por omisión), WhatsApp y cupón están en un renglón plegado.
4. **Seguimiento:** estado en vivo y ticket (solo lectura). Al volver al menú, una franja arriba lleva de regreso al pedido.

El nombre se recuerda para el siguiente pedido. Categoría, producto, pedido y seguimiento son capas sobre el menú: el botón "atrás" del celular las cierra sin salir de la página.

## Imágenes de las categorías

Se usa, en este orden: la que eligió el dueño (una foto suya, la de un producto o una ilustración), una ilustración según el nombre (ver `src/ui/categorias.ts`) o la foto del primer producto.

## Ofertas

El precio de oferta sale con el normal tachado en la portada, las tarjetas, el producto y el pedido. Aparecen y desaparecen solas según el día y la hora del negocio. Si una termina mientras el cliente arma su pedido, no se le cobra otro precio sin avisar: ve el nuevo y decide. En un menú de solo ver también se muestran.

## QR por mesa

Cada mesa tiene su QR, que se descarga en **Mi negocio → Mesas**: `/v/<slug>?mesa=N`. La mesa llega puesta y el cliente no la escribe.

Con el QR general, el cliente elige "Comer aquí" (y escribe su mesa) o "Para llevar". La mesa del QR que se acaba de escanear manda sobre la de una visita anterior.

## Persistencia de la orden

La orden del cliente **no desaparece al recargar**. Se guarda en `localStorage` con la clave `vd_cart_<slug>`. Si el cliente cierra la pestaña y vuelve al mismo negocio, sus artículos siguen ahí.

## Tipografía y colores

La vitrina usa **Figtree**, incluida en la app. La paleta de acento la define el dueño del negocio y se elige entre tonos inspirados en comida: Tomate, Mandarina, Mango, Aguacate, Pistache, Fresa, Mora, Arándano.

> Las fuentes serif (Playfair Display) y cursiva (Sacramento) se quitaron en esta versión.

## Multi-idioma (ES / EN)

Si el negocio activó el inglés, aparece arriba un botón con el otro idioma (**EN** o **ES**). Al cambiar:

- El **menú se traduce** (nombres, descripciones, lo que incluye cada paquete) y también los textos de la app.
- Si un platillo no tiene traducción, se muestra en español (respaldo).
- El idioma elegido se **recuerda** para la próxima visita.

## Ticket del cliente

El cliente puede ver su recibo en la pantalla de seguimiento con el botón **"Ver / enviar ticket"**. El recibo muestra los artículos, precios y total. No hay opción de imprimir ni descargar desde la vitrina; esa acción la hace el negocio desde su panel.

Si el cliente dejó su WhatsApp en el checkout, el encargado del negocio le puede enviar el ticket desde **Pedidos** o **Ventas** en su panel.

## Negocio no disponible

Si el super-admin **suspende** el negocio, la vitrina muestra "Este negocio no está disponible por el momento" en lugar del menú.

## Pedidos y pago

El cliente confirma su pedido y obtiene un número para darle seguimiento. El estado lo actualiza el negocio desde su panel (Pedidos).

> El **pago en línea real** (Mercado Pago/Conekta) está **fuera del MVP**: hoy el flujo de pago es simulado.

## Tienda (catálogo)

El carrito es una sola pantalla (nombre, forma de entrega, pago y comentarios), sin mesa, propina ni tiempo estimado.

- **Con WhatsApp del negocio:** el pedido se guarda como *Por confirmar* y se abre WhatsApp con el mensaje escrito. El cliente debe tocar **Enviar**. Si vuelve sin hacerlo, su pedido le ofrece abrir WhatsApp otra vez.
- **Sin WhatsApp:** el pedido entra directo al panel y se pide el teléfono del cliente.
- Un carrito que mezcla menú y tienda sigue el flujo de restaurante.
- `/v/<slug>?p=<id>` abre la ficha de un producto.
