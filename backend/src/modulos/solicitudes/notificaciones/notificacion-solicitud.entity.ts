import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from "typeorm";
import { Usuario } from "../../usuarios/entities/usuario.entity";
import { Solicitud } from "../entities/solicitud.entity";

export type EventoNotificacionCuenta =
  | "codigo_actualizado" | "horario_actualizado" | "rol_actualizado" | "cuenta_reactivada"
  | "solicitudes_restringidas" | "solicitudes_habilitadas" | "correo_actualizado";

export type EventoNotificacionSolicitud = EventoNotificacionCuenta
  | "nueva_responsable" | "nueva_supervisor" | "editada_responsable" | "editada_supervisor"
  | "parcial" | "atendida" | "rechazada" | "pendientes_rechazados" | "abastecimiento";

export const EVENTOS_CUENTA: readonly EventoNotificacionCuenta[] = [
  "codigo_actualizado", "horario_actualizado", "rol_actualizado", "cuenta_reactivada",
  "solicitudes_restringidas", "solicitudes_habilitadas", "correo_actualizado",
];

@Entity({ name: "notificaciones_solicitudes" })
@Index("IDX_NOTIF_SOL_DESTINATARIO_FECHA", ["destinatarioId", "createdAt", "id"])
@Index("IDX_NOTIF_CORREO_PENDIENTE", ["correoProximoIntento"], {
  where: '"correo_proximo_intento" IS NOT NULL',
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
