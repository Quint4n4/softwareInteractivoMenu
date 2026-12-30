import QRCode from "qrcode";

// Lado del PNG que se descarga: 2000 px son unos 17 cm a 300 ppp, suficiente para imprenta.
const LADO_IMPRENTA = 2000;

// Genera el QR en grande y lo descarga. El margen de 4 módulos es el que pide el estándar
// para que los lectores lo reconozcan ya impreso.
export async function descargarQR(url: string, nombre: string): Promise<void> {
  const a = document.createElement("a");
  a.href = await QRCode.toDataURL(url, {
    width: LADO_IMPRENTA,
    margin: 4,
    color: { dark: "#1f1813", light: "#ffffff" },
  });
  a.download = nombre;
  a.click();
}
