import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";

import { descargarQR } from "../ui/qrPrint";

export default function QRView({ slug }: { slug: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/v/${slug}`;

  useEffect(() => {
    if (canvasRef.current) {
      void QRCode.toCanvas(canvasRef.current, url, {
        width: 140,
        margin: 1,
        color: { dark: "#222222", light: "#ffffff" },
      });
    }
  }, [url]);

  async function copiar() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <section className="qr-bloque">
      <canvas ref={canvasRef} aria-label="Código QR de tu página" />
      <div className="col grow" style={{ gap: 9 }}>
        <button className="btn btn--primary" onClick={() => void descargarQR(url, `qr-${slug}.png`)}>Descargar QR</button>
        <button className="btn btn--ghost" onClick={copiar}>{copied ? "¡Copiado!" : "Copiar enlace"}</button>
        <a className="qr-bloque__url" href={url} target="_blank" rel="noreferrer">{url.replace(/^https?:\/\//, "")}</a>
      </div>
    </section>
  );
}
