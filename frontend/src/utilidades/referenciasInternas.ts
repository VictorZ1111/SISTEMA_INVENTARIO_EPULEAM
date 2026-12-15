// Las referencias de solicitudes se conservan para trazabilidad interna.
export function ocultarReferenciaSolicitud(texto: string): string {
  return texto
    .replace(/\bSolicitud basada en SOL-[A-Z0-9-]+\./gi, "Solicitud basada en un pedido recibido.")
    .replace(/\b(?:REV-)?SOL-[A-Z0-9-]+\b/gi, "")
    .replace(/ {2,}/g, " ")
    .trim();
}
