/** Formato oración para nombres escritos manualmente, no para códigos ni bienes del inventario. */
export function normalizarNombreBienSolicitado(nombre: string): string {
  const limpio = nombre.trim().replace(/\s+/g, " ").toLocaleLowerCase("es");
  return limpio.charAt(0).toLocaleUpperCase("es") + limpio.slice(1);
}
