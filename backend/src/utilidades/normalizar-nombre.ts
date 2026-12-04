/**
 * Normaliza nombres de personas, bienes y categorías al registrarlos.
 * No utilizar con códigos, números de serie, modelos, marcas ni credenciales.
 */
export function normalizarNombre(nombre: string): string {
  return nombre
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("es-EC")
    .replace(/(^|[\s\-'/])([\p{L}])/gu, (_coincidencia, prefijo: string, letra: string) =>
      prefijo + letra.toLocaleUpperCase("es-EC"),
    );
}
