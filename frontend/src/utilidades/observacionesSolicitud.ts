/** El pedido basado en otro es independiente. La referencia histórica se guarda
 *  como prefijo por compatibilidad con 5F.02A, no como abastecimiento vinculado. */
export function separarObservacionSolicitud(valor?: string | null) {
  const texto = valor?.trim() || "";
  const coincidencia = /^Solicitud basada en (SOL-[A-Z0-9-]+)\.(?:\s+|$)/i.exec(texto);
  return coincidencia
    ? { referencia: coincidencia[1], texto: texto.slice(coincidencia[0].length).trim() }
    : { referencia: null, texto };
}

export function prefijoSolicitudBase(referencia?: string | null) {
  return referencia ? `Solicitud basada en ${referencia}.` : "";
}

export function tituloObservacionRespuesta(usuarioActualId?: string, autorId?: string) {
  return autorId && autorId === usuarioActualId ? "Observación" : "Observación de respuesta";
}
