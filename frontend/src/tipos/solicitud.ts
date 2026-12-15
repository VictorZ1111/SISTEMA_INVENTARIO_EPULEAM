export type TipoSolicitud = "producto" | "cambio";

export type EstadoSolicitud =
  | "pendiente"
  | "parcial"
  | "aprobada"
  | "rechazada"
  | "atendida";

export interface ItemSolicitud {
  id?: string;
  productoId?: string | number;
  productoSolicitado: string;
  marca?: string | null;
  cantidad: number;
  /** Ítem informativo pendiente de revisión; no representa stock. */
  noCatalogado?: boolean;
  unidad?: string;
  observacion?: string | null;
  cantidadEntregada?: number;
  cantidadRechazada?: number;
  cantidadPendiente?: number;
}

export interface EntregaSolicitud {
  cantidadRechazada?: number;
  itemId?: string;
  productoId?: string | number;
  productoSolicitado: string;
  cantidad: number;
}

export interface ResultadoAtencionSolicitud {
  exito: boolean;
  estado?: EstadoSolicitud;
  mensaje: string;
  entregasRealizadas?: number;
}

export interface ProductoNoCatalogadoSolicitud {
  id: string;
  nombreSolicitado: string;
  unidad: string;
  cantidadSolicitada: number;
  observacion: string | null;
  estado: "pendiente" | "rechazado" | "vinculado";
  nombreProductoVinculado?: string | null;
}

export type ModalidadSolicitud = "transferencia" | "prestamo";

export interface Solicitud {
  modalidad?: ModalidadSolicitud;
  id: string | number;
  codigo?: string;
  /** Si existe, esta solicitud de Supervisor abastece un pedido de Responsable. */
  solicitudOrigenId?: string | null;
  /** Referencia de envío; no representa un abastecimiento vinculado. */
  solicitudBaseId?: string;

  tipo: TipoSolicitud;
  solicitante: string;
  bodega: string;

  productoId?: string | number;
  productoSolicitado: string;
  cantidad: number;
  cantidadEntregada?: number;
  unidad: string;

  descripcion: string;
  estado: EstadoSolicitud;
  fecha: string;
  createdAt?: string;
  updatedAt?: string;
  atendidaAt?: string | null;
  reversada?: boolean;

  items?: ItemSolicitud[];
  productosNoCatalogados?: ProductoNoCatalogadoSolicitud[];
  cantidadRechazada?: number;
  pendientesRechazados?: boolean;
  observacionAdmin?: string;
  usuarioAtencionId?: string;
}
