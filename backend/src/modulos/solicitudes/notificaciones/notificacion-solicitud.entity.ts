import { Bodega } from "../../bodegas/entities/bodega.entity";
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from "typeorm";
import { Producto } from "../../productos/entities/producto.entity";
import { Usuario } from "../../usuarios/entities/usuario.entity";
import { Solicitud } from "../entities/solicitud.entity";

export type EventoNotificacionCuenta =
  | "codigo_actualizado" | "horario_actualizado" | "rol_actualizado" | "cuenta_reactivada"
  | "solicitudes_restringidas" | "solicitudes_habilitadas" | "correo_actualizado";

export type EventoNotificacionInventario = "stock_bajo" | "stock_critico" | "stock_agotado";

export type EventoNotificacionSolicitud = EventoNotificacionCuenta
  | EventoNotificacionInventario
  | "stock_resumen_semanal" | "prestamo_entregado" | "prestamo_devuelto_parcial" | "prestamo_devuelto"
  | "prestamo_revertido" | "prestamo_vence_hoy" | "prestamo_vencido"
  | "nueva_responsable" | "nueva_supervisor" | "editada_responsable" | "editada_supervisor"
  | "solicitud_revertida" | "parcial" | "atendida" | "rechazada" | "pendientes_rechazados" | "abastecimiento";

export const EVENTOS_CUENTA: readonly EventoNotificacionCuenta[] = [
  "codigo_actualizado", "horario_actualizado", "rol_actualizado", "cuenta_reactivada",
  "solicitudes_restringidas", "solicitudes_habilitadas", "correo_actualizado",
];

export const EVENTOS_INVENTARIO: readonly EventoNotificacionInventario[] = [
  "stock_bajo", "stock_critico", "stock_agotado",
];

@Entity({ name: "notificaciones_solicitudes" })
@Index("IDX_NOTIF_SOL_DESTINATARIO_FECHA", ["destinatarioId", "createdAt", "id"])
@Index("IDX_NOTIF_CORREO_PENDIENTE", ["correoProximoIntento"], {
  where: '"correo_proximo_intento" IS NOT NULL',
})
@Index("IDX_NOTIF_SOL_PRODUCTO", ["productoId"], {
  where: '"producto_id" IS NOT NULL',
})
export class NotificacionSolicitud {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "destinatario_id", type: "uuid" })
  destinatarioId!: string;

  @ManyToOne(() => Usuario, { nullable: false, onDelete: "CASCADE" })
  @JoinColumn({ name: "destinatario_id" })
  destinatario!: Usuario;

  @Column({ name: "solicitud_id", type: "uuid", nullable: true })
  solicitudId!: string | null;

  @ManyToOne(() => Solicitud, { nullable: true, onDelete: "CASCADE" })
  @JoinColumn({ name: "solicitud_id" })
  solicitud!: Solicitud | null;

  @Column({ name: "prestamo_id", type: "uuid", nullable: true })
  prestamoId!: string | null;

  @Column({ name: "detalle_aviso", type: "text", nullable: true })
  detalleAviso!: string | null;

  @Column({ name: "bodega_id", type: "uuid", nullable: true })
  bodegaId!: string | null;

  @ManyToOne(() => Bodega, { nullable: true })
  @JoinColumn({ name: "bodega_id" })
  bodega!: Bodega | null;

  @Column({ name: "producto_id", type: "uuid", nullable: true })
  productoId!: string | null;

  @ManyToOne(() => Producto, { nullable: true, onDelete: "CASCADE" })
  @JoinColumn({ name: "producto_id" })
  producto!: Producto | null;

  @Column({
    name: "stock_actual",
    type: "numeric",
    precision: 15,
    scale: 3,
    nullable: true,
    transformer: {
      to: (valor: number | null | undefined) => valor ?? null,
      from: (valor: string | number | null) =>
        valor === null || valor === undefined ? null : Number(valor),
    },
  })
  stockActual!: number | null;

  @Column({
    name: "stock_minimo",
    type: "numeric",
    precision: 15,
    scale: 3,
    nullable: true,
    transformer: {
      to: (valor: number | null | undefined) => valor ?? null,
      from: (valor: string | number | null) =>
        valor === null || valor === undefined ? null : Number(valor),
    },
  })
  stockMinimo!: number | null;

  @Column({ type: "varchar", length: 32 })
  evento!: EventoNotificacionSolicitud;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;

  @Column({ name: "leida_at", type: "timestamptz", nullable: true })
  leidaAt!: Date | null;

  @Column({ name: "correo_proximo_intento", type: "timestamptz", nullable: true, select: false })
  correoProximoIntento!: Date | null;

  @Column({ name: "correo_intentos", type: "smallint", default: 0, select: false })
  correoIntentos!: number;

  @Column({ name: "correo_aceptado_at", type: "timestamptz", nullable: true, select: false })
  correoAceptadoAt!: Date | null;

  @Column({ name: "correo_resultado", type: "varchar", length: 32, nullable: true, select: false })
  correoResultado!: string | null;
}
