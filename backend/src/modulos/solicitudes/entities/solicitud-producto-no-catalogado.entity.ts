import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";

import { SolicitudDetalle } from "./solicitud-detalle.entity";
import { Solicitud } from "./solicitud.entity";

/**
 * Requerimiento escrito por el Responsable que todavía no existe en el catálogo.
 * Nunca representa existencias ni genera movimientos de inventario.
 */
@Entity({ name: "solicitud_productos_no_catalogados" })
@Index("IDX_SOLICITUD_PRODUCTOS_NO_CATALOGO_SOLICITUD", ["solicitudId"])
@Check("CHK_SOLICITUD_PRODUCTOS_NO_CATALOGO_CANTIDAD", `"cantidad_solicitada" > 0`)
@Check("CHK_SOLICITUD_PRODUCTOS_NO_CATALOGO_ESTADO", `"estado" IN ('pendiente', 'rechazado', 'vinculado')`)
export class SolicitudProductoNoCatalogado {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "solicitud_id", type: "uuid" })
  solicitudId!: string;

  @ManyToOne(() => Solicitud, (solicitud) => solicitud.productosNoCatalogados, {
    nullable: false,
    onDelete: "RESTRICT",
  })
  @JoinColumn({ name: "solicitud_id" })
  solicitud!: Solicitud;

  @Column({ name: "detalle_vinculado_id", type: "uuid", nullable: true })
  detalleVinculadoId!: string | null;

  @ManyToOne(() => SolicitudDetalle, { nullable: true, onDelete: "RESTRICT" })
  @JoinColumn({ name: "detalle_vinculado_id", foreignKeyConstraintName: "FK_SOLICITUD_MANUAL_DETALLE_VINCULADO" })
  detalleVinculado!: SolicitudDetalle | null;

  @Column({ name: "nombre_solicitado", type: "varchar", length: 160 })
  nombreSolicitado!: string;

  @Column({ name: "unidad", type: "varchar", length: 60 })
  unidad!: string;

  @Column({
    name: "cantidad_solicitada",
    type: "numeric",
    precision: 12,
    scale: 3,
    transformer: {
      to: (valor: number) => valor,
      from: (valor: string | number) => Number(valor),
    },
  })
  cantidadSolicitada!: number;

  @Column({ name: "observacion", type: "varchar", length: 600, nullable: true })
  observacion!: string | null;

  @Column({ type: "varchar", length: 16, default: "pendiente" })
  estado!: "pendiente" | "rechazado" | "vinculado";
}
