// Ticket (recibo) compartido entre la vitrina (cliente) y el panel (admin).
// Genera el ticket en texto (para WhatsApp) y lo imprime / guarda como PDF
// usando la impresión del navegador (sin librerías ni APIs externas).
import type { Pedido } from "../api/public";

function money(n: number): string {
  return "$" + (Number.isInteger(n) ? n.toString() : n.toFixed(2));
}

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => {
    if (c === "&") return "&amp;";
    if (c === "<") return "&lt;";
    if (c === ">") return "&gt;";
    return "&quot;";
  });
}

/** "Mesa 4", "Para llevar" o, en tienda, la forma de entrega. */
export function tipoLabel(order: Pedido): string {
  if (order.entrega) return order.entrega_label;
  if (order.origen === "catalogo") return "Pedido de tienda";
  return order.tipo === "mesa" ? `Mesa ${order.mesa_texto || "—"}` : "Para llevar";
}

/** Renglones entre los artículos y el total: descuento y propina solo si los hay. */
export function extrasTicket(order: Pedido): { label: string; valor: string }[] {
  const out = [{ label: "Subtotal", valor: money(Number(order.subtotal)) }];
  if (Number(order.descuento) > 0) {
    out.push({ label: `Descuento (${order.cupon_codigo})`, valor: "-" + money(Number(order.descuento)) });
  }
  if (Number(order.propina) > 0) out.push({ label: "Propina", valor: money(Number(order.propina)) });
  return out;
}

/** Ticket como texto plano (para enviarlo por WhatsApp). */
export function ticketText(order: Pedido, negocio: string): string {
  const items = order.lineas
    .map((l) => `${l.cantidad}x ${l.nombre}  ${money(Number(l.precio_unitario) * l.cantidad)}`)
    .join("\n");
  return [
    `🧾 ${negocio}`,
    `${order.numero} · ${tipoLabel(order)} · ${order.nombre_cliente}`,
    "————————————————",
    items,
    "————————————————",
    ...extrasTicket(order).map((x) => `${x.label}: ${x.valor}`),
    `Total: ${money(Number(order.total))}`,
    `Pago: ${order.metodo_pago_label}`,
    "",
    "¡Gracias por tu compra!",
  ].join("\n");
}

/** Enlace que abre WhatsApp con el pedido escrito, dirigido al negocio. */
export function waPedidoUrl(order: Pedido, negocio: string, whatsapp: string): string {
  const lineas = [
    `Hola, quiero hacer este pedido en ${negocio}:`,
    "",
    `*Pedido ${order.numero}*`,
    ...order.lineas.map((l) => `• ${l.cantidad} × ${l.nombre}: ${money(Number(l.precio_unitario) * l.cantidad)}`),
    "",
  ];
  if (Number(order.descuento) > 0) lineas.push(...extrasTicket(order).map((x) => `${x.label}: ${x.valor}`));
  lineas.push(`*Total: ${money(Number(order.total))}*`, "", `Nombre: ${order.nombre_cliente}`);
  if (order.entrega) lineas.push(`Entrega: ${order.entrega_label}`);
  if (order.entrega_direccion) {
    lineas.push(`${order.entrega === "punto" ? "Lugar" : "Dirección"}: ${order.entrega_direccion}`);
  }
  if (order.entrega_zona) lineas.push(`Zona: ${order.entrega_zona}`);
  lineas.push(`Pago: ${order.metodo_pago_label}`);
  if (order.nota) lineas.push(`Comentarios: ${order.nota}`);
  return `https://wa.me/${whatsapp}?text=${encodeURIComponent(lineas.join("\n"))}`;
}

/** Enlace de WhatsApp (sin API) con el ticket pre-escrito. Antepone 52 (México) a números de 10 dígitos. */
export function waTicketUrl(order: Pedido, negocio: string, phone: string): string {
  const d = phone.replace(/\D/g, "");
  const num = d.length === 10 ? "52" + d : d;
  return `https://wa.me/${num}?text=${encodeURIComponent(ticketText(order, negocio))}`;
}

/** Abre el ticket en una ventana e invoca imprimir (el navegador permite "Guardar como PDF"). */
export function printTicket(order: Pedido, negocio: string): void {
  const rows = order.lineas
    .map((l) => `<tr><td>${l.cantidad}× ${esc(l.nombre)}</td><td class="r">${money(Number(l.precio_unitario) * l.cantidad)}</td></tr>`)
    .join("");
  const html =
    `<!doctype html><html><head><meta charset="utf-8"><title>Ticket ${esc(order.numero)}</title>` +
    `<style>*{font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif}` +
    `body{width:280px;margin:0 auto;padding:14px;color:#1f2430}` +
    `h1{font-size:18px;text-align:center;margin:0 0 2px}` +
    `.m{text-align:center;font-size:12px;color:#777;margin-bottom:10px}` +
    `table{width:100%;border-collapse:collapse;font-size:13px}td{padding:3px 0}` +
    `.r{text-align:right}.rule{border-top:1px dashed #bbb;margin:8px 0}` +
    `.t{display:flex;justify-content:space-between;font-size:13px;margin:2px 0}` +
    `.t.b{font-weight:800;font-size:15px}.thx{text-align:center;font-size:12px;color:#777;margin-top:10px}</style>` +
    `</head><body onload="window.print()">` +
    `<h1>${esc(negocio)}</h1>` +
    `<div class="m">${esc(order.numero)} · ${esc(tipoLabel(order))} · ${esc(order.nombre_cliente)}</div>` +
    `<div class="rule"></div><table>${rows}</table><div class="rule"></div>` +
    extrasTicket(order).map((x) => `<div class="t"><span>${esc(x.label)}</span><span>${x.valor}</span></div>`).join("") +
    `<div class="t b"><span>Total</span><span>${money(Number(order.total))}</span></div>` +
    `<div class="t"><span>Pago</span><span>${esc(order.metodo_pago_label)}</span></div>` +
    `<div class="thx">¡Gracias por tu compra!</div></body></html>`;
  const w = window.open("", "_blank", "width=360,height=640");
  if (!w) return;
  w.document.write(html);
  w.document.close();
}
