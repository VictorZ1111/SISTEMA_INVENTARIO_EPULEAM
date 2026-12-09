const CANAL = "epuleam:inventario";

export function anunciarCambioInventario() {
  window.dispatchEvent(new Event(CANAL));
  if (typeof BroadcastChannel !== "undefined") {
    const canal = new BroadcastChannel(CANAL);
    canal.postMessage("actualizar");
    canal.close();
  }
}

export function escucharCambiosInventario(actualizar: () => void) {
  const enPantalla = () => { if (!document.hidden) actualizar(); };
  const canal = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CANAL);
  canal?.addEventListener("message", enPantalla);
  window.addEventListener(CANAL, enPantalla);
  window.addEventListener("focus", enPantalla);
  document.addEventListener("visibilitychange", enPantalla);
  const intervalo = window.setInterval(enPantalla, 12_000);

  return () => {
    canal?.close();
    window.removeEventListener(CANAL, enPantalla);
    window.removeEventListener("focus", enPantalla);
    document.removeEventListener("visibilitychange", enPantalla);
    window.clearInterval(intervalo);
  };
}
