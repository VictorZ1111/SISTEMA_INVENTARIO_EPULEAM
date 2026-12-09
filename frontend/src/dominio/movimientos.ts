import type { TipoMovimiento } from "../tipos/movimiento";

export type TipoMovimientoNormalizado =
  | "entrada"
  | "transferencia"
  | "modificacion"
  | "baja"
  | "devolucion"
  | "prestamo"
  | "devolucion_prestamo";

export function normalizarTipoMovimiento(
  tipo: TipoMovimiento,
): TipoMovimientoNormalizado {
  if (tipo === "salida") return "transferencia";
  if (tipo === "ajuste") return "modificacion";
  if (tipo === "entrada") return "entrada";
  if (tipo === "modificacion") return "modificacion";
  if (tipo === "baja") return "baja";
  if (tipo === "transferencia") return "transferencia";
  if (tipo === "devolucion" || tipo === "prestamo" || tipo === "devolucion_prestamo") return tipo;
  return "transferencia";
}

export function obtenerTextoMovimiento(tipo: TipoMovimiento) {
  const tipoNormalizado = normalizarTipoMovimiento(tipo);

  if (tipoNormalizado === "transferencia") return "Transferencia";
  if (tipoNormalizado === "entrada") return "Entrada";
  if (tipoNormalizado === "baja") return "Baja";
  if (tipoNormalizado === "modificacion") return "Modificación";
  if (tipoNormalizado === "prestamo") return "Préstamo";
  if (tipoNormalizado === "devolucion_prestamo") return "Devolución de préstamo";
  if (tipoNormalizado === "devolucion") return "Devolución";
  return "Movimiento";
}
