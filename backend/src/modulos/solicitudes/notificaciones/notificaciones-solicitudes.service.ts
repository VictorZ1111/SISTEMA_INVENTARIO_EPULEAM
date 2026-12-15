import { TipoProducto } from "../../productos/enums/tipo-producto.enum";
import { obtenerResumenStockVisible } from "./resumen-stock";
import { EstadoBienProducto } from "../../productos/enums/estado-bien-producto.enum";
import { EstadoProducto } from "../../productos/enums/estado-producto.enum";
import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, IsNull, Repository } from "typeorm";
import { UsuarioBodega } from "../../asignaciones/entities/usuario-bodega.entity";
import { TipoAsignacion } from "../../asignaciones/enums/tipo-asignacion.enum";
import type { UsuarioAutenticado } from "../../auth/interfaces/usuario-autenticado.interface";
import { EstadoBodega } from "../../bodegas/enums/estado-bodega.enum";
import { TipoBodega } from "../../bodegas/enums/tipo-bodega.enum";
import { Usuario } from "../../usuarios/entities/usuario.entity";
import { EstadoUsuario } from "../../usuarios/enums/estado-usuario.enum";
import { RolUsuario } from "../../usuarios/enums/rol-usuario.enum";
import { Solicitud } from "../entities/solicitud.entity";
import { EstadoSolicitud } from "../enums/estado-solicitud.enum";
import {
  EVENTOS_CUENTA,
  EVENTOS_INVENTARIO,
  NotificacionSolicitud,
  type EventoNotificacionCuenta,
  type EventoNotificacionSolicitud,
} from "./notificacion-solicitud.entity";

const AVISOS_ADMINISTRACION = ["nueva_supervisor", "editada_supervisor"];
const AVISOS_SUPERVISION = ["nueva_responsable", "editada_responsable"];
const AVISOS_SOLICITANTE = ["solicitud_revertida", "parcial", "atendida", "rechazada", "pendientes_rechazados"];
const TAMANO_PAGINA = 15;

function programarCorreo() {
  return process.env.CORREO_HABILITADO === "true" ? { correoProximoIntento: new Date() } : {};
}

export async function registrarAvisoDeNuevaSolicitud(
  transaccion: EntityManager, solicitud: Solicitud, supervisoresReceptores: string[] | null, editada = false,
) {
  const destinatarios = supervisoresReceptores ?? (await transaccion.getRepository(Usuario).find({
        select: { id: true },
        where: { rol: RolUsuario.ADMINISTRADOR, estado: EstadoUsuario.ACTIVO },
      })).map(({ id }) => id);
  if (destinatarios.length === 0) return;

  const repositorio = transaccion.getRepository(NotificacionSolicitud);
  const evento: EventoNotificacionSolicitud = editada
    ? (supervisoresReceptores ? "editada_responsable" : "editada_supervisor")
    : (supervisoresReceptores ? "nueva_responsable" : "nueva_supervisor");
  const avisos = destinatarios.map((destinatarioId) => ({ destinatarioId, solicitudId: solicitud.id, evento, ...programarCorreo() }));
  if (editada) {
    await repositorio.createQueryBuilder().insert().values(avisos).orIgnore().execute();
  } else {
    await repositorio.insert(avisos);
  }
}

export async function registrarAvisosDeCuenta(
  transaccion: EntityManager, destinatarioId: string, eventos: EventoNotificacionCuenta[],
) {
  if (eventos.length === 0) return;
  await transaccion.getRepository(NotificacionSolicitud).insert(eventos.map((evento) => ({
    destinatarioId, evento, solicitudId: null, ...programarCorreo(),
  })));
}

export async function registrarAvisoDeAbastecimiento(transaccion: EntityManager, supervisorId: string) {
  await transaccion.getRepository(NotificacionSolicitud).insert({
    destinatarioId: supervisorId, evento: "abastecimiento", solicitudId: null, ...programarCorreo(),
  });
}

export async function registrarAvisoDeRespuesta(
  transaccion: EntityManager, solicitud: Solicitud, seRechazaronPendientes: boolean,
) {
  let evento: EventoNotificacionSolicitud = "parcial";
  if (solicitud.estado === EstadoSolicitud.RECHAZADA) evento = "rechazada";
  if (solicitud.estado === EstadoSolicitud.ATENDIDA) {
    evento = seRechazaronPendientes ? "pendientes_rechazados" : "atendida";
  }
  await transaccion.getRepository(NotificacionSolicitud).insert({
    destinatarioId: solicitud.usuarioSolicitanteId, solicitudId: solicitud.id, evento, ...programarCorreo(),
  });
}

export async function registrarAvisoDeReversion(tx: EntityManager, solicitud: Solicitud) {
  await tx.getRepository(NotificacionSolicitud).insert({
    destinatarioId: solicitud.usuarioSolicitanteId,
    solicitudId: solicitud.id,
    evento: "solicitud_revertida",
    ...programarCorreo(),
  });
}

@Injectable()
export class NotificacionesSolicitudesService {
  constructor(
    @InjectRepository(NotificacionSolicitud)
    private readonly notificaciones: Repository<NotificacionSolicitud>,
  ) {}

  async listar(usuario: UsuarioAutenticado, pagina = 1) {
    const consulta = this.consultaVisible(usuario);
    const [items, noLeidas] = await Promise.all([
      consulta.clone().orderBy("aviso.createdAt", "DESC").addOrderBy("aviso.id", "DESC")
        .skip((pagina - 1) * TAMANO_PAGINA).take(TAMANO_PAGINA + 1).getMany(),
      consulta.clone().andWhere("aviso.leidaAt IS NULL").getCount(),
    ]);
    return {
      noLeidas,
      hayMas: items.length > TAMANO_PAGINA,
      items: await Promise.all(items.slice(0, TAMANO_PAGINA).map(async ({
        id,
        solicitudId,
        productoId,
        prestamoId,
        detalleAviso,
        producto,
        bodega,
        stockActual,
        stockMinimo,
        evento,
        solicitud,
        createdAt,
        leidaAt,
      }) => ({
        id,
        solicitudId,
        productoId,
        prestamoId,
        detalleAviso,
        resumenStock: evento === "stock_resumen_semanal"
          ? await obtenerResumenStockVisible(this.notificaciones.manager.connection, id, usuario.id) : undefined,
        productoCodigo: producto?.codigo ?? null,
        productoNombre: producto?.nombre ?? null,
        bodegaNombre: bodega?.tipo === "stock_supervisor"
          ? ["Stock del supervisor", bodega.bodegaPadre?.nombre].filter(Boolean).join(" · ")
          : bodega?.nombre ?? null,
        productoUnidad: producto?.unidad ?? null,
        stockActual: stockActual ?? null,
        stockMinimo: stockMinimo ?? null,
        evento,
        codigo: solicitud?.codigo ?? producto?.codigo ?? null,
        solicitante: solicitud?.usuarioSolicitante?.nombre ?? null,
        createdAt,
        leidaAt,
      }))),
    };
  }

  avisoVisible(usuario: Pick<UsuarioAutenticado, "id" | "rol">, id: string) {
    return this.consultaVisible(usuario).andWhere("aviso.id = :id", { id }).getExists();
  }

  async marcarComoLeida(usuario: UsuarioAutenticado, id: string) {
    const visible = await this.avisoVisible(usuario, id);
    if (!visible) throw new NotFoundException("El aviso solicitado no existe.");
    await this.notificaciones.update({ id, destinatarioId: usuario.id, leidaAt: IsNull() }, { leidaAt: new Date() });
  }

  async marcarTodasComoLeidas(usuario: UsuarioAutenticado) {
    const visibles = this.consultaVisible(usuario).select("aviso.id").andWhere("aviso.leidaAt IS NULL");
    await this.notificaciones.createQueryBuilder().update().set({ leidaAt: new Date() })
      .where(`"id" IN (${visibles.getQuery()})`, visibles.getParameters())
      .andWhere('"leida_at" IS NULL')
      .execute();
  }

  private consultaVisible(usuario: Pick<UsuarioAutenticado, "id" | "rol">) {
    const consulta = this.notificaciones.createQueryBuilder("aviso")
      .leftJoinAndSelect("aviso.solicitud", "solicitud")
      .leftJoin("solicitud.usuarioSolicitante", "solicitante")
      .addSelect(["solicitante.id", "solicitante.nombre"])
      .leftJoin("aviso.bodega", "ubicacion_alerta")
      .addSelect(["ubicacion_alerta.id", "ubicacion_alerta.nombre", "ubicacion_alerta.tipo"])
      .leftJoin("ubicacion_alerta.bodegaPadre", "area_alerta")
      .addSelect(["area_alerta.id", "area_alerta.nombre"])
      .leftJoin("aviso.producto", "producto")
      .addSelect(["producto.id", "producto.codigo", "producto.nombre", "producto.unidad"])
      .where("aviso.destinatarioId = :usuarioId", { usuarioId: usuario.id });

    const cuenta = "aviso.evento IN (:...avisosCuenta)";
    const propia = "(solicitud.usuarioSolicitanteId = :usuarioId AND aviso.evento IN (:...avisosSolicitante))";
    const admin = usuario.rol === RolUsuario.ADMINISTRADOR;
    const inventario = `(aviso.evento IN (:...avisosInventario) AND producto.tipoProducto = :tipoConsumible AND (
      (aviso.bodegaId IS NULL AND :esAdmin) OR (
        producto.estado = :estadoProducto AND producto.estadoBien <> :estadoBaja AND EXISTS (
          SELECT 1 FROM destinatarios_stock("aviso"."bodega_id") d WHERE d.usuario_id = :usuarioId
        )
      )
    ))`;
    const resumen = `(aviso.evento = 'stock_resumen_semanal' AND EXISTS (
      SELECT 1 FROM jsonb_to_recordset("aviso"."resumen_stock") AS dato("productoId" uuid, "bodegaId" uuid)
      JOIN productos p ON p.id = dato."productoId" AND p.tipo_producto = 'consumible' AND p.estado = 'activo' AND p.estado_bien <> 'baja'
      WHERE EXISTS (SELECT 1 FROM destinatarios_stock(dato."bodegaId") d WHERE d.usuario_id = :usuarioId)
    ))`;
    // El destinatario se comprueba de nuevo en la campana y al despachar el correo.
    const prestamo = usuario.rol === RolUsuario.RESPONSABLE ? "FALSE" : `(aviso.prestamoId IS NOT NULL AND EXISTS (
      SELECT 1 FROM prestamos pr WHERE pr.id = "aviso"."prestamo_id"
        AND ${admin ? "pr.administrador_id" : "pr.supervisor_id"} = :usuarioId
        AND (aviso.evento NOT IN ('prestamo_vence_hoy', 'prestamo_vencido') OR
          (pr.revertido_en IS NULL AND pr.devuelto < pr.cantidad))
    ))`;
    const solicitudAbierta = "solicitud.estado IN (:...estadosAbiertos)";
    consulta.setParameter("estadosAbiertos", [EstadoSolicitud.PENDIENTE, EstadoSolicitud.PARCIAL]);
    const avisosComunes = `${cuenta} OR ${inventario} OR ${resumen} OR ${prestamo}`;
    consulta.setParameter("avisosCuenta", EVENTOS_CUENTA);
    consulta.setParameter("avisosInventario", EVENTOS_INVENTARIO);
    consulta.setParameter("esAdmin", admin);
    consulta.setParameter("tipoConsumible", TipoProducto.CONSUMIBLE);
    consulta.setParameter("estadoProducto", EstadoProducto.ACTIVO);
    consulta.setParameter("estadoBaja", EstadoBienProducto.BAJA);

    if (admin) {
      return consulta.andWhere(`(${avisosComunes} OR
        (aviso.evento IN (:...avisosAdministracion) AND solicitante.rol = :rolSupervisor AND ${solicitudAbierta}))`, {
        avisosAdministracion: AVISOS_ADMINISTRACION,
        rolSupervisor: RolUsuario.SUPERVISOR,
      });
    }

    consulta.setParameter("avisosSolicitante", AVISOS_SOLICITANTE);
    if (usuario.rol === RolUsuario.RESPONSABLE) {
      return consulta.andWhere(`(${avisosComunes} OR ${propia})`);
    }

    const asignacionVigente = consulta.subQuery().select("1").from(UsuarioBodega, "asignacion")
      .innerJoin("asignacion.bodega", "area")
      .where("asignacion.usuarioId = :usuarioId")
      .andWhere("asignacion.tipoAsignacion = :tipoAsignacion")
      .andWhere("area.estado = :estadoArea AND area.tipo = :tipoArea")
      .andWhere("asignacion.bodegaId = COALESCE(bodega.bodegaPadreId, bodega.id)")
      .getQuery();

    return consulta.leftJoin("solicitud.bodegaSolicitante", "bodega")
      .andWhere(`(
        ${avisosComunes} OR ${propia} OR aviso.evento = 'abastecimiento' OR
        (aviso.evento IN (:...avisosSupervision) AND solicitante.rol = :rolResponsable AND ${solicitudAbierta} AND EXISTS ${asignacionVigente})
      )`, {
        tipoAsignacion: TipoAsignacion.SUPERVISOR,
        estadoArea: EstadoBodega.ACTIVA,
        tipoArea: TipoBodega.PRINCIPAL,
        avisosSupervision: AVISOS_SUPERVISION,
        rolResponsable: RolUsuario.RESPONSABLE,
      });
  }
}
