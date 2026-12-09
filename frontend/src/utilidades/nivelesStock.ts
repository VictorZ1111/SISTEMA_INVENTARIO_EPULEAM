/** Rangos institucionales aplicados a la cantidad de cada ubicación. */
export function nivelStock(cantidad: number) {
  if (cantidad === 0) return "agotado";
  if (cantidad >= 1 && cantidad <= 3) return "critico";
  if (cantidad >= 10 && cantidad <= 15) return "bajo";
  return null;
}
