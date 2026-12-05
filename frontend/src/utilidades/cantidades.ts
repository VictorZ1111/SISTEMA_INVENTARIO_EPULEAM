import type { UnidadMedida } from "../api/unidadesApi";
export const redondearCantidad = (n: number) => Math.round(n * 1000) / 1000;
export const cantidadValida = (n: number, decimales: boolean) => Number.isFinite(n) && n >= 0 && n <= 999999999999.999 && Math.abs(n - redondearCantidad(n)) < 0.0000001 && (decimales || Number.isInteger(n));
export const opcionesUnidad = (unidades: UnidadMedida[], _actual?: string) => unidades.map(u => ({ valor: u.codigo, texto: `${u.nombre} (${u.abreviatura})` }));

/** Nunca suma kilos, litros y unidades como una sola cantidad. */
export function resumenPorUnidad(items: Array<{ unidad?: string | null; cantidad: number }>, abreviar: (u?: string) => string = u => u || "Unidad") {
  const totales = new Map<string, number>();
  for (const item of items) { const u = item.unidad || "Unidad"; totales.set(u, redondearCantidad((totales.get(u) || 0) + item.cantidad)); }
  return [...totales].filter(([, n]) => n !== 0).map(([u,n]) => `${n} ${abreviar(u)}`).join(" · ") || "0";
}

/** Las flechas usan décimas (o enteros); no redondea los datos guardados. */
export function siguienteCantidad(valor: string | number, decimales: boolean, direccion: 1 | -1, minimo = 0, maximo = Infinity): number {
  const numero = Number(valor);
  const actual = Number.isFinite(numero) ? numero : 0;
  if (maximo < minimo) return actual;
  const escala = decimales ? 10 : 1;
  const escalado = actual * escala;
  const entero = Math.round(escalado);
  const alineado = Math.abs(escalado - entero) < 1e-7;
  const siguiente = (alineado ? entero + direccion : direccion === 1 ? Math.ceil(escalado) : Math.floor(escalado)) / escala;
  if (siguiente < minimo && actual >= minimo && actual <= maximo) return actual;
  return Math.min(maximo, Math.max(minimo, siguiente));
}
