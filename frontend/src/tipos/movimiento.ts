export type TipoMovimiento =
  | "entrada"
  | "transferencia"
  | "modificacion"
  | "baja"
  | "salida"
  | "ajuste"
  | "devolucion"
  | "prestamo"
  | "devolucion_prestamo";

export interface Movimiento {
  id: string | number;
  tipo: TipoMovimiento;
  producto: string;
  marca?: string | null;
  productoId?: string;
  codigoProducto?: string;
  origen: string;
  destino: string;
  cantidad: number;
  unidad?: string;
  cantidadAnterior?: number | null;
  cantidadNueva?: number | null;
  documento: string;
  fecha: string;
  createdAt?: string;
  usuario: string;
  observacion: string;
  solicitudId?: string | null;
  solicitudDetalleId?: string | null;
  movimientoOriginalId?: string | null;
  modulo?: string | null;
  accion?: string | null;
  registroId?: string | null;
}
