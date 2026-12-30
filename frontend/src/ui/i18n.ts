// Multi-idioma de la vitrina pública.
//
// Dos cosas viven aquí:
//   1) UI: los textos fijos de la app (botones, títulos…) en cada idioma.
//   2) localizeItem / localizeCategoria: toman un platillo/categoría y
//      devuelven su versión traducida usando el campo `i18n` que ya manda el
//      backend, con respaldo (fallback) al texto base en español.
import type { PubCategoria, PubItem } from "../api/public";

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
  const tr = it.i18n?.[lang] as ItemTr | undefined;
  if (!tr) return it;
  return {
    ...it,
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
  menuDigital: string;
  welcomeTo: string;
  heroTag: string;
  seeMenu: string;
  tapCategory: string;
  chooseTitle: string;
  startHere: string;
  favorites: string;
  menu: string;
  store: string;
  seeStore: string;
  searchPlaceholder: string;
  searchStore: string;
  options: string;
  noResultsPre: string;
  emptyMenu: string;
  bundle: string;
  includes: string;
  addToCart: string;
  addBtn: string;
  soldOut: string;
  viewOrder: string;
  stepReview: string;
  stepPay: string;
  stepConfirm: string;
  continueBtn: string;
  back: string;
  step: string;
  couponLabel: string;
  couponPh: string;
  apply: string;
  discount: string;
  addAnother: string;
  hi: string;
  welcomeNote: string;
  howVisit: string;
  dineIn: string;
  atTable: string;
  takeout: string;
  pickupBar: string;
  yourName: string;
  yourNamePh: string;
  tableNumber: string;
  tablePh: string;
  cartEmpty: string;
  cartEmptyNote: string;
  yourCart: string;
  table: string;
  each: string;
  kitchenNotes: string;
  notesPh: string;
  tip: string;
  noTip: string;
  payment: string;
  payNow: string;
  payNowSub: string;
  payCash: string;
  payCashSub: string;
  change: string;
  subtotal: string;
  tableService: string;
  included: string;
  total: string;
  sending: string;
  payConfirm: string;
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
  whatsappSend: string;
  whatsappPhone: string;
  whatsappPhonePh: string;
  thanks: string;
  downloadPdf: string;
  willSendWhatsapp: string;
  ticketNoPhone: string;
  phoneOptional: string;
  noActiveOrders: string;
  noActiveOrdersNote: string;
  // Solo tienda
  from: string;
  choose: string;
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
  menuDigital: "Menú digital",
  welcomeTo: "Bienvenido a",
  heroTag: "Escanea, explora nuestro menú y disfruta. 🍰",
  seeMenu: "Ver el menú",
  tapCategory: "Toca una categoría para ir directo.",
  chooseTitle: "¿Qué se te antoja?",
  startHere: "Empieza aquí",
  favorites: "Favoritos",
  menu: "Menú",
  store: "Tienda",
  seeStore: "Ver la tienda",
  searchPlaceholder: "Buscar en el menú…",
  searchStore: "Buscar productos…",
  options: "opciones",
  noResultsPre: "Sin resultados para",
  emptyMenu: "Este menú aún no tiene platillos.",
  bundle: "Paquete",
  includes: "Incluye",
  addToCart: "Agregar a la orden",
  addBtn: "Pedir",
  soldOut: "Agotado hoy",
  viewOrder: "Ver mi orden",
  stepReview: "Revisa tu orden",
  stepPay: "¿Cómo quieres pagar?",
  stepConfirm: "Confirma y listo",
  continueBtn: "Continuar",
  back: "Volver",
  step: "Paso",
  couponLabel: "¿Tienes un código?",
  couponPh: "Código de descuento",
  apply: "Aplicar",
  discount: "Descuento",
  addAnother: "Agregar otro",
  hi: "¡Hola!",
  welcomeNote: "Un par de datos para preparar tu experiencia.",
  howVisit: "¿Cómo nos visitas?",
  dineIn: "Comer aquí",
  atTable: "En tu mesa",
  takeout: "Para llevar",
  pickupBar: "Recoger en barra",
  yourName: "¿A nombre de quién?",
  yourNamePh: "Tu nombre",
  tableNumber: "Número de mesa",
  tablePh: "Ej. 12",
  cartEmpty: "Tu orden está vacía",
  cartEmptyNote: "Agrega platillos desde el menú.",
  yourCart: "Tu orden",
  table: "Mesa",
  each: "c/u",
  kitchenNotes: "Notas para la cocina",
  notesPh: "Ej. sin azúcar, leche de avena…",
  tip: "Propina",
  noTip: "Sin propina",
  payment: "Forma de pago",
  payNow: "Pagar con tarjeta",
  payNowSub: "Con la terminal en tu mesa",
  payCash: "Pagar en efectivo",
  payCashSub: "Le pagas al mesero en tu mesa",
  change: "Cambiar",
  subtotal: "Subtotal",
  tableService: "Servicio en mesa",
  included: "Incluido",
  total: "Total",
  sending: "Enviando…",
  payConfirm: "Pagar y confirmar",
  confirmOrder: "Confirmar pedido",
  payCardNote: "Pagas con la terminal en tu mesa.",
  payCashNote: "Pagas al recibir tu pedido.",
  tracking: "Seguimiento",
  eta: "Tiempo estimado",
  canceled: "Este pedido fue cancelado.",
  now: "Ahora",
  done: "Hecho",
  pending: "Pendiente",
  orderSummary: "Resumen del pedido",
  paidCard: "Pagado con tarjeta",
  paidCash: "Pago en efectivo",
  orderAgain: "Hacer otro pedido",
  ticketBtn: "Ver / enviar ticket",
  whatsappSend: "Enviar por WhatsApp",
  whatsappPhone: "Tu número de WhatsApp",
  whatsappPhonePh: "Ej. 55 1234 5678",
  thanks: "¡Gracias por tu compra!",
  downloadPdf: "Imprimir / Descargar PDF",
  willSendWhatsapp: "Te enviaremos tu ticket por WhatsApp ✓",
  ticketNoPhone: "Para recibir tu ticket, deja tu WhatsApp al ordenar.",
  phoneOptional: "Opcional — te enviaremos tu ticket por aquí.",
  noActiveOrders: "Sin pedidos activos",
  noActiveOrdersNote: "Cuando hagas un pedido, aquí podrás seguirlo.",
  from: "Desde",
  choose: "Elegir",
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
  menuDigital: "Digital menu",
  welcomeTo: "Welcome to",
  heroTag: "Scan, explore our menu and enjoy. 🍰",
  seeMenu: "See the menu",
  tapCategory: "Tap a category to jump right in.",
  chooseTitle: "What are you craving?",
  startHere: "Start here",
  favorites: "Favorites",
  menu: "Menu",
  store: "Store",
  seeStore: "See the store",
  searchPlaceholder: "Search the menu…",
  searchStore: "Search products…",
  options: "options",
  noResultsPre: "No results for",
  emptyMenu: "This menu has no dishes yet.",
  bundle: "Bundle",
  includes: "Includes",
  addToCart: "Add to order",
  addBtn: "Order",
  soldOut: "Sold out",
  viewOrder: "View my order",
  stepReview: "Review your order",
  stepPay: "How do you want to pay?",
  stepConfirm: "Confirm & done",
  continueBtn: "Continue",
  back: "Back",
  step: "Step",
  couponLabel: "Have a code?",
  couponPh: "Discount code",
  apply: "Apply",
  discount: "Discount",
  addAnother: "Add another",
  hi: "Hi there!",
  welcomeNote: "A couple of details to set up your experience.",
  howVisit: "How are you visiting?",
  dineIn: "Dine in",
  atTable: "At your table",
  takeout: "Takeout",
  pickupBar: "Pick up at counter",
  yourName: "Under what name?",
  yourNamePh: "Your name",
  tableNumber: "Table number",
  tablePh: "e.g. 12",
  cartEmpty: "Your order is empty",
  cartEmptyNote: "Add dishes from the menu.",
  yourCart: "Your order",
  table: "Table",
  each: "ea.",
  kitchenNotes: "Notes for the kitchen",
  notesPh: "e.g. no sugar, oat milk…",
  tip: "Tip",
  noTip: "No tip",
  payment: "Payment method",
  payNow: "Pay with card",
  payNowSub: "With the terminal at your table",
  payCash: "Pay with cash",
  payCashSub: "Pay the server at your table",
  change: "Change",
  subtotal: "Subtotal",
  tableService: "Table service",
  included: "Included",
  total: "Total",
  sending: "Sending…",
  payConfirm: "Pay & confirm",
  confirmOrder: "Confirm order",
  payCardNote: "Pay with the terminal at your table.",
  payCashNote: "You pay when you get your order.",
  tracking: "Tracking",
  eta: "Estimated time",
  canceled: "This order was canceled.",
  now: "Now",
  done: "Done",
  pending: "Pending",
  orderSummary: "Order summary",
  paidCard: "Paid by card",
  paidCash: "Cash payment",
  orderAgain: "Order again",
  ticketBtn: "View / send ticket",
  whatsappSend: "Send via WhatsApp",
  whatsappPhone: "Your WhatsApp number",
  whatsappPhonePh: "e.g. 55 1234 5678",
  thanks: "Thanks for your order!",
  downloadPdf: "Print / Download PDF",
  willSendWhatsapp: "We'll send your ticket via WhatsApp ✓",
  ticketNoPhone: "To get your ticket, leave your WhatsApp when ordering.",
  phoneOptional: "Optional — we'll send your ticket here.",
  noActiveOrders: "No active orders",
  noActiveOrdersNote: "When you place an order, you can track it here.",
  from: "From",
  choose: "Choose",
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
    menuDigital: "Tienda en línea",
    seeMenu: "Ver productos",
    chooseTitle: "¿Qué estás buscando?",
    emptyMenu: "Esta tienda aún no tiene productos.",
    options: "productos",
    addToCart: "Agregar al carrito",
    addBtn: "Agregar",
    soldOut: "Agotado",
    viewOrder: "Ver mi carrito",
    yourCart: "Tu carrito",
    cartEmpty: "Tu carrito está vacío",
    cartEmptyNote: "Agrega productos desde la tienda.",
    kitchenNotes: "Comentarios",
    notesPh: "Ej. horario para entregar, si es regalo…",
    whatsappPhone: "Tu número de WhatsApp",
    takeout: "Pedido de tienda",
    tabs: { home: "Inicio", menu: "Productos", cart: "Carrito", order: "Pedido" },
    steps: {
      nuevo: { label: "Pedido confirmado", sub: "El negocio ya lo tiene" },
      en_proceso: { label: "Empacando", sub: "Están preparando tu pedido" },
      listo: { label: "Listo", sub: "Listo para entregarse" },
      entregado: { label: "Entregado", sub: "¡Que lo disfrutes!" },
    },
  },
  en: {
    menuDigital: "Online store",
    seeMenu: "See products",
    chooseTitle: "What are you looking for?",
    emptyMenu: "This store has no products yet.",
    options: "products",
    addToCart: "Add to cart",
    addBtn: "Add",
    viewOrder: "View my cart",
    yourCart: "Your cart",
    cartEmpty: "Your cart is empty",
    cartEmptyNote: "Add products from the store.",
    kitchenNotes: "Comments",
    notesPh: "e.g. delivery time, if it's a gift…",
    takeout: "Store order",
    tabs: { home: "Home", menu: "Products", cart: "Cart", order: "Order" },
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
