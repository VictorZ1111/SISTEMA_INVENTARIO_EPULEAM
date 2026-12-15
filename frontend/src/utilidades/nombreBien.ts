export function nombreConMarca(nombre: string, marca?: string | null): string {
  const texto = marca?.trim();
  return `${nombre} ${texto && !/^(?:no especificad[ao]|sin marca|-|s\/m)$/i.test(texto) ? texto : "S/M"}`;
}
