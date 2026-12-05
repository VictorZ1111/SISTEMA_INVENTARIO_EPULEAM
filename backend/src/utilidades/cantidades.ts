import { ConflictException } from "@nestjs/common";
import type { EntityManager } from "typeorm";

export const redondearCantidad = (n: number) => Math.round(n * 1000) / 1000;
export const cantidadValida = (n: number, decimales: boolean) => Number.isFinite(n) && n >= 0 && n <= 999999999999.999 &&
  Math.abs(n - redondearCantidad(n)) < 0.0000001 && (decimales || Number.isInteger(n));
export async function validarCantidadUnidad(m: EntityManager, unidad: string, cantidad: number) {
  const [u] = await m.query("SELECT decimales, abreviatura FROM unidades_medida WHERE codigo=$1 FOR SHARE", [unidad]);
  if (!u) throw new ConflictException("Selecciona una unidad de medida válida.");
  if (!cantidadValida(cantidad, u.decimales)) throw new ConflictException(`La cantidad para ${u.abreviatura} debe ser ${u.decimales ? "un número con hasta tres decimales" : "un número entero"}.`);
  return u.decimales as boolean;
}
export const cantidadNumerica = { to: (n: number | null) => n, from: (n: string | number | null) => n === null ? null : Number(n) };
