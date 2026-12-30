// Multi-idioma de la vitrina pública.
//
// Dos cosas viven aquí:
//   1) UI: los textos fijos de la app (botones, títulos…) en cada idioma.
//   2) localizeItem / localizeCategoria: toman un platillo/categoría y
//      devuelven su versión traducida usando el campo `i18n` que ya manda el
//      backend, con respaldo (fallback) al texto base en español.
import type { PubCategoria, PubItem, TituloDestacado } from "../api/public";

export type Lang = string;

// Etiqueta legible de cada idioma (para menús/ayuda).
export const LANG_LABELS: Record<string, string> = {
  es: "Español",
  en: "English",
};

interface ItemTr {
  nombre?: string;
  descripcion?: string;
  incluye?: string[];
}
interface CatTr {
  nombre?: string;
}

/** Devuelve el platillo con nombre/descr/incluye en `lang` si hay traducción. */
export function localizeItem(it: PubItem, lang: Lang): PubItem {
  const tr = (it.i18n?.[lang] ?? {}) as ItemTr;
  return {
    ...it,
    grupos: lang !== "en" ? it.grupos : it.grupos.map((g) => ({
      ...g,
      nombre: g.nombre_en || g.nombre,
      opciones: g.opciones.map((o) => ({ ...o, nombre: o.nombre_en || o.nombre })),
    })),
    nombre: tr.nombre ?? it.nombre,
    descripcion: tr.descripcion ?? it.descripcion,
    incluye: tr.incluye ?? it.incluye,
  };
}

/** Devuelve la categoría con su nombre en `lang` si hay traducción. */
export function localizeCategoria(c: PubCategoria, lang: Lang): PubCategoria {
  const tr = c.i18n?.[lang] as CatTr | undefined;
  if (!tr?.nombre) return c;
  return { ...c, nombre: tr.nombre };
}

export interface UIStrings {
  seeMenu: string;
  store: string;
  search: string;
  favorites: string;
  todayOffers: string;
  today: string;
  seeAll: string;
  before: string;
  couponNotOnOffers: string;
  featured: Record<TituloDestacado, string>;
  add: string;
  chooseN: string;
  upTo: string;
  optional: string;
  required: string;
  ready: string;
  extras: string;
  language: string;
  noResultsPre: string;
  emptyMenu: string;
  bundle: string;
  includes: string;
  soldOut: string;
  back: string;
  couponLabel: string;
  couponPh: string;
  apply: string;
  discount: string;
  howVisit: string;
  dineIn: string;
  takeout: string;
  yourName: string;
  yourNamePh: string;
  tableNumber: string;
  tablePh: string;
  cartEmpty: string;
  cartEmptyNote: string;
  yourCart: string;
  table: string;
  kitchenNotes: string;
  notesPh: string;
  whatsappOptional: string;
  categories: string;
  cash: string;
  card: string;
  tip: string;
  noTip: string;
  payment: string;
  subtotal: string;
  total: string;
  sending: string;
  confirmOrder: string;
  payCardNote: string;
  payCashNote: string;
  tracking: string;
  eta: string;
  canceled: string;
  now: string;
  done: string;
  pending: string;
  orderSummary: string;
  paidCard: string;
  paidCash: string;
  orderAgain: string;
  ticketBtn: string;
  whatsappPhone: string;
  whatsappPhonePh: string;
  thanks: string;
  willSendWhatsapp: string;
  options: string;
  ticketNoPhone: string;
  noActiveOrders: string;
  noActiveOrdersNote: string;
  // Solo tienda
  from: string;
  chooseOption: string;
  share: string;
  linkCopied: string;
  onlyLeft: string;
  onlyLeftPost: string;
  delivery: string;
  deliveryOpts: Record<string, string>;
  address: string;
  addressPh: string;
  zone: string;
  zonePh: string;
  meetPoint: string;
  meetPointPh: string;
  payTransfer: string;
  payOnDelivery: string;
  sendOrderWa: string;
  waStepTitle: string;
  waStepText: string;
  waOpen: string;
  waitingShop: string;
  sendError: string;
  notFound: string;
  tabs: { home: string; menu: string; cart: string; order: string };
  steps: Record<string, { label: string; sub: string }>;
  etiquetas: Record<string, string>;
}

const ES: UIStrings = {
  seeMenu: "Ver el menú",
  store: "Tienda",
  search: "Buscar",
  favorites: "Favoritos",
  todayOffers: "Ofertas de hoy",
  today: "Hoy",
  seeAll: "Ver todo el menú",
  before: "antes",
  couponNotOnOffers: "El código no se suma a los productos en oferta.",
  featured: { mes: "Producto del mes", nuevo: "Nuevo", recomendado: "Recomendado" },
  add: "Agregar",
  chooseN: "Elige",
  upTo: "Hasta",
  optional: "Opcional",
  required: "Obligatorio",
  ready: "Listo",
  extras: "Nota, propina o código",
  language: "Cambiar a",
  noResultsPre: "Sin resultados para",
  emptyMenu: "Este menú aún no tiene platillos.",
  bundle: "Paquete",
  includes: "Incluye",
  soldOut: "Agotado",
  back: "Volver",
  couponLabel: "¿Tienes un código?",
  couponPh: "Código de descuento",
  apply: "Aplicar",
  discount: "Descuento",
  howVisit: "¿Cómo nos visitas?",
  dineIn: "Comer aquí",
  takeout: "Para llevar",
  yourName: "Tu nombre",
  yourNamePh: "Ej. Ana",
  tableNumber: "Número de mesa",
  tablePh: "Ej. 12",
  cartEmpty: "Tu pedido está vacío",
  cartEmptyNote: "Agrega platillos desde el menú.",
  yourCart: "Tu pedido",
  table: "Mesa",
  kitchenNotes: "Notas para la cocina",
  notesPh: "Ej. sin azúcar, leche de avena…",
  whatsappOptional: "Tu WhatsApp para recibir el ticket (opcional)",
  categories: "Categorías",
  cash: "Efectivo",
  card: "Tarjeta",
  tip: "Propina",
  noTip: "Sin propina",
  payment: "Forma de pago",
  subtotal: "Subtotal",
  total: "Total",
  sending: "Enviando…",
  confirmOrder: "Confirmar pedido",
  payCardNote: "Pagas con la terminal al recibir tu pedido.",
  payCashNote: "Pagas al recibir tu pedido.",
  tracking: "Seguimiento",
  eta: "Tiempo estimado",
  canceled: "Este pedido fue cancelado.",
  now: "Ahora",
  done: "Hecho",
  pending: "Pendiente",
  orderSummary: "Resumen del pedido",
  paidCard: "Pago con tarjeta",
  paidCash: "Pago en efectivo",
  orderAgain: "Hacer otro pedido",
  ticketBtn: "Ver / enviar ticket",
  whatsappPhone: "Tu número de WhatsApp",
  whatsappPhonePh: "Ej. 55 1234 5678",
  thanks: "¡Gracias por tu compra!",
  willSendWhatsapp: "El negocio puede enviarte tu ticket por WhatsApp.",
  options: "Opciones",
  ticketNoPhone: "Para recibir tu ticket, deja tu WhatsApp al ordenar.",
  noActiveOrders: "Sin pedidos activos",
  noActiveOrdersNote: "Cuando hagas un pedido, aquí podrás seguirlo.",
  from: "Desde",
  chooseOption: "Elige una opción",
  share: "Compartir",
  linkCopied: "Enlace copiado",
  onlyLeft: "Quedan",
  onlyLeftPost: "",
  delivery: "¿Cómo lo recibes?",
  deliveryOpts: { domicilio: "A domicilio", punto: "Punto de encuentro", recoger: "Paso por él" },
  address: "Dirección",
  addressPh: "Calle, número y referencias",
  zone: "Colonia o zona",
  zonePh: "Ej. Centro",
  meetPoint: "Punto de encuentro",
  meetPointPh: "Ej. Metro Hidalgo, plaza…",
  payTransfer: "Transferencia",
  payOnDelivery: "Efectivo al recibir",
  sendOrderWa: "Enviar pedido por WhatsApp",
  waStepTitle: "Falta un paso",
  waStepText: "Abre WhatsApp y toca Enviar para que el negocio reciba tu pedido.",
  waOpen: "Abrir WhatsApp",
  waitingShop: "Cuando el negocio lo confirme, aquí verás el avance.",
  sendError: "No se pudo enviar tu pedido. Revisa tu conexión e intenta de nuevo; no perdiste nada de lo que elegiste.",
  notFound: "Ese producto ya no está disponible.",
  tabs: { home: "Inicio", menu: "Menú", cart: "Orden", order: "Pedido" },
  steps: {
    nuevo: { label: "Pedido recibido", sub: "Confirmamos tu pedido" },
    en_proceso: { label: "En preparación", sub: "Manos a la obra" },
    listo: { label: "Listo", sub: "Pasa por él o te lo llevamos" },
    entregado: { label: "Entregado", sub: "¡Disfrútalo!" },
  },
  etiquetas: { Favorito: "Favorito", Ligero: "Ligero", Nuevo: "Nuevo" },
};

const EN: UIStrings = {
  seeMenu: "See the menu",
  store: "Store",
  search: "Search",
  favorites: "Favorites",
  todayOffers: "Today's deals",
  today: "Today",
  seeAll: "See the full menu",
  before: "was",
  couponNotOnOffers: "The code can't be combined with items on sale.",
  featured: { mes: "Product of the month", nuevo: "New", recomendado: "Recommended" },
  add: "Add",
  chooseN: "Choose",
  upTo: "Up to",
  optional: "Optional",
  required: "Required",
  ready: "Done",
  extras: "Note, tip or code",
  language: "Switch to",
  noResultsPre: "No results for",
  emptyMenu: "This menu has no dishes yet.",
  bundle: "Bundle",
  includes: "Includes",
  soldOut: "Sold out",
  back: "Back",
  couponLabel: "Have a code?",
  couponPh: "Discount code",
  apply: "Apply",
  discount: "Discount",
  howVisit: "How are you visiting?",
  dineIn: "Dine in",
  takeout: "Takeout",
  yourName: "Your name",
  yourNamePh: "e.g. Ana",
  tableNumber: "Table number",
  tablePh: "e.g. 12",
  cartEmpty: "Your order is empty",
  cartEmptyNote: "Add dishes from the menu.",
  yourCart: "Your order",
  table: "Table",
  kitchenNotes: "Notes for the kitchen",
  notesPh: "e.g. no sugar, oat milk…",
  whatsappOptional: "Your WhatsApp to get the ticket (optional)",
  categories: "Categories",
  cash: "Cash",
  card: "Card",
  tip: "Tip",
  noTip: "No tip",
  payment: "Payment method",
  subtotal: "Subtotal",
  total: "Total",
  sending: "Sending…",
  confirmOrder: "Confirm order",
  payCardNote: "You pay with the card terminal when you get your order.",
  payCashNote: "You pay when you get your order.",
  tracking: "Tracking",
  eta: "Estimated time",
  canceled: "This order was canceled.",
  now: "Now",
  done: "Done",
  pending: "Pending",
  orderSummary: "Order summary",
  paidCard: "Card payment",
  paidCash: "Cash payment",
  orderAgain: "Order again",
  ticketBtn: "View / send ticket",
  whatsappPhone: "Your WhatsApp number",
  whatsappPhonePh: "e.g. 55 1234 5678",
  thanks: "Thanks for your order!",
  willSendWhatsapp: "The business can send you the ticket via WhatsApp.",
  options: "Options",
  ticketNoPhone: "To get your ticket, leave your WhatsApp when ordering.",
  noActiveOrders: "No active orders",
  noActiveOrdersNote: "When you place an order, you can track it here.",
  from: "From",
  chooseOption: "Choose an option",
  share: "Share",
  linkCopied: "Link copied",
  onlyLeft: "Only",
  onlyLeftPost: "left",
  delivery: "How will you get it?",
  deliveryOpts: { domicilio: "Delivery", punto: "Meeting point", recoger: "I'll pick it up" },
  address: "Address",
  addressPh: "Street, number and directions",
  zone: "Neighborhood or area",
  zonePh: "e.g. Downtown",
  meetPoint: "Meeting point",
  meetPointPh: "e.g. subway station, mall…",
  payTransfer: "Bank transfer",
  payOnDelivery: "Cash on delivery",
  sendOrderWa: "Send order on WhatsApp",
  waStepTitle: "One step left",
  waStepText: "Open WhatsApp and tap Send so the shop gets your order.",
  waOpen: "Open WhatsApp",
  waitingShop: "Once the shop confirms it, you can follow it here.",
  sendError: "We couldn't send your order. Check your connection and try again; your selection is still here.",
  notFound: "That product is no longer available.",
  tabs: { home: "Home", menu: "Menu", cart: "Order", order: "Track" },
  steps: {
    nuevo: { label: "Order received", sub: "We confirmed your order" },
    en_proceso: { label: "Preparing", sub: "On it!" },
    listo: { label: "Ready", sub: "Pick it up or we'll bring it" },
    entregado: { label: "Delivered", sub: "Enjoy!" },
  },
  etiquetas: { Favorito: "Favorite", Ligero: "Light", Nuevo: "New" },
};

export const UI: Record<string, UIStrings> = { es: ES, en: EN };

// Textos que cambian cuando el cliente está en la tienda y no en el restaurante.
const TIENDA: Record<string, Partial<UIStrings>> = {
  es: {
    seeMenu: "Ver productos",
    seeAll: "Ver todos los productos",
    extras: "Comentarios o código",
    emptyMenu: "Esta tienda aún no tiene productos.",
    yourCart: "Tu carrito",
    cartEmpty: "Tu carrito está vacío",
    cartEmptyNote: "Agrega productos desde la tienda.",
    kitchenNotes: "Comentarios",
    notesPh: "Ej. horario para entregar, si es regalo…",
    whatsappPhone: "Tu número de WhatsApp",
    takeout: "Pedido de tienda",
    tabs: { home: "Inicio", menu: "Menú", cart: "Carrito", order: "Pedido" },
    steps: {
      nuevo: { label: "Pedido confirmado", sub: "El negocio ya lo tiene" },
      en_proceso: { label: "Empacando", sub: "Están preparando tu pedido" },
      listo: { label: "Listo", sub: "Listo para entregarse" },
      entregado: { label: "Entregado", sub: "¡Que lo disfrutes!" },
    },
  },
  en: {
    seeMenu: "See products",
    seeAll: "See all products",
    extras: "Comments or code",
    emptyMenu: "This store has no products yet.",
    yourCart: "Your cart",
    cartEmpty: "Your cart is empty",
    cartEmptyNote: "Add products from the store.",
    kitchenNotes: "Comments",
    notesPh: "e.g. delivery time, if it's a gift…",
    takeout: "Store order",
    tabs: { home: "Home", menu: "Menu", cart: "Cart", order: "Order" },
    steps: {
      nuevo: { label: "Order confirmed", sub: "The shop has it" },
      en_proceso: { label: "Packing", sub: "They're getting it ready" },
      listo: { label: "Ready", sub: "Ready to hand over" },
      entregado: { label: "Delivered", sub: "Enjoy!" },
    },
  },
};

/** Textos del idioma pedido (respaldo: español), con vocabulario de tienda si aplica. */
export function uiFor(lang: Lang, tienda = false): UIStrings {
  const base = UI[lang] ?? ES;
  return tienda ? { ...base, ...(TIENDA[lang] ?? TIENDA.es) } : base;
}
