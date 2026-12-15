import { exigirBienSinPrestamo } from "../prestamos/prestamo-pendiente";
import { PrestamosService } from "../prestamos/prestamos.service";
import { TipoProducto } from "../productos/enums/tipo-producto.enum";
import { normalizarNombreBienSolicitado } from "./normalizar-nombre-bien";
import { redondearCantidad, validarCantidadUnidad } from "../../utilidades/cantidades";
import { verificarSolicitudPorHorario } from "../usuarios/horarios-acceso";
import { UsuariosService } from "../usuarios/usuarios.service";
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import {
  DataSource,
  EntityManager,
  In,
  Repository,
  SelectQueryBuilder,
} from "typeorm";

import { LIMITE_REVERSA_MS } from "../../comun/constantes/reversiones";

import { UsuarioBodega } from "../asignaciones/entities/usuario-bodega.entity";
import { AuditoriaAdministrativa } from "../auditoria/entities/auditoria-administrativa.entity";
import { TipoAsignacion } from "../asignaciones/enums/tipo-asignacion.enum";
import type { UsuarioAutenticado } from "../auth/interfaces/usuario-autenticado.interface";
import { Bodega } from "../bodegas/entities/bodega.entity";
import { EstadoBodega } from "../bodegas/enums/estado-bodega.enum";
import { TipoBodega } from "../bodegas/enums/tipo-bodega.enum";
import { Existencia } from "../inventario/entities/existencia.entity";
import { evaluarAlertaStockInventarioGeneral } from "../inventario/alertas-stock";
import { Movimiento } from "../movimientos/entities/movimiento.entity";
import { TipoMovimiento } from "../movimientos/enums/tipo-movimiento.enum";
import { Producto } from "../productos/entities/producto.entity";
import { EstadoBienProducto } from "../productos/enums/estado-bien-producto.enum";
import { EstadoProducto } from "../productos/enums/estado-producto.enum";
import { EstadoUsuario } from "../usuarios/enums/estado-usuario.enum";
import { RolUsuario } from "../usuarios/enums/rol-usuario.enum";
import { AtenderSolicitudDto } from "./dto/atender-solicitud.dto";
import { CrearSolicitudDto } from "./dto/crear-solicitud.dto";
import { EditarSolicitudDto } from "./dto/editar-solicitud.dto";
import { FiltrarSolicitudesDto } from "./dto/filtrar-solicitudes.dto";
import { RechazarSolicitudDto } from "./dto/rechazar-solicitud.dto";
import { RevertirSolicitudDto } from "./dto/revertir-solicitud.dto";
import { SolicitarAbastecimientoDto } from "./dto/solicitar-abastecimiento.dto";
import { ReversaSolicitud } from "./entities/reversa-solicitud.entity";
import { SolicitudDetalle } from "./entities/solicitud-detalle.entity";
import { SolicitudProductoNoCatalogado } from "./entities/solicitud-producto-no-catalogado.entity";
import { Solicitud, type ModalidadSolicitud } from "./entities/solicitud.entity";
import { EstadoSolicitud } from "./enums/estado-solicitud.enum";
import { registrarAvisoDeNuevaSolicitud, registrarAvisoDeRespuesta, registrarAvisoDeReversion } from "./notificaciones/notificaciones-solicitudes.service";

export interface SolicitudPublica {
  id: string;
  codigo: string;
  estado: EstadoSolicitud;
  observacionSolicitante: string | null;
  solicitudOrigenId: string | null;
  modalidad: ModalidadSolicitud;
  observacionAtencion: string | null;
  createdAt: Date;
  updatedAt: Date;
  atendidaAt: Date | null;
  usuarioSolicitante: {
    id: string;
    nombre: string;
    correo: string;
    rol: RolUsuario;
  };
  usuarioAtencion: {
    id: string;
    nombre: string;
    rol: RolUsuario;
  } | null;
  reversa: {
    id: string;
    motivo: string;
    createdAt: Date;
    usuario: {
      id: string;
      nombre: string;
      rol: RolUsuario;
    };
  } | null;
  bodegaSolicitante: {
    id: string;
    nombre: string;
    tipo: TipoBodega;
  };
  productosNoCatalogados: Array<{
    id: string;
    nombreSolicitado: string;
    unidad: string;
    cantidadSolicitada: number;
    observacion: string | null;
    estado: "pendiente" | "rechazado" | "vinculado";
    detalleVinculadoId: string | null;
    nombreProductoVinculado: string | null;
  }>;
  detalles: Array<{
    id: string;
    producto: {
      id: string;
      codigo: string;
      nombre: string;
      marca: string | null;
      tipoProducto: string;
      atributo: string | null;
      unidad: string;
    };
    cantidadSolicitada: number;
    cantidadEntregada: number;
    cantidadRechazada: number;
    cantidadPendiente: number;
  }>;
}

@Injectable()
export class SolicitudesService {
  constructor(
    @InjectRepository(Solicitud)
    private readonly solicitudesRepository: Repository<Solicitud>,
    @InjectRepository(SolicitudDetalle)
    private readonly detallesRepository: Repository<SolicitudDetalle>,
    @InjectRepository(Producto)
    private readonly productosRepository: Repository<Producto>,
    @InjectRepository(Bodega)
    private readonly bodegasRepository: Repository<Bodega>,
    @InjectRepository(UsuarioBodega)
    private readonly asignacionesRepository: Repository<UsuarioBodega>,
    private readonly dataSource: DataSource,
    private readonly usuariosService: UsuariosService,
    private readonly prestamosService: PrestamosService,
  ) {}

  /** La franja se consulta en PostgreSQL y se valida de nuevo en servidor. */
  private async validarHorarioDeEnvio(usuario: UsuarioAutenticado): Promise<void> {
    const cuenta = await this.usuariosService.buscarActivoPorId(usuario.id);
    if (!cuenta) {
      throw new ForbiddenException("La cuenta no está habilitada para realizar solicitudes.");
    }
    verificarSolicitudPorHorario(cuenta.horarioAcceso, new Date(), {
      permitido: cuenta.accesoTemporalPermitido,
      hasta: cuenta.accesoTemporalHasta,
    });
  }

  async crear(
    dto: CrearSolicitudDto,
    usuario: UsuarioAutenticado,
  ): Promise<SolicitudPublica> {
    if (usuario.rol === RolUsuario.ADMINISTRADOR) {
      throw new ForbiddenException(
        "Los administradores atienden solicitudes y no requieren crearlas.",
      );
    }

    if (dto.claveEnvio) {
      const anterior = await this.dataSource.getRepository(Solicitud).findOneBy({
        usuarioSolicitanteId: usuario.id, claveEnvio: dto.claveEnvio,
      });
      if (anterior) return this.buscarPorId(anterior.id, usuario);
    }

    await this.validarHorarioDeEnvio(usuario);

    const bodega = await this.obtenerBodega(dto.bodegaSolicitanteId);
    this.validarBodegaActiva(bodega);
    await this.validarBodegaAsignada(usuario, bodega);
    this.validarBodegaSegunRol(usuario, bodega);

    if (dto.productosNoCatalogados?.length) {
      throw new ConflictException("Las solicitudes nuevas solo admiten bienes del inventario.");
    }
    this.validarProductosNoCatalogados(dto.detalles.length, [], usuario);

    const productoIds = dto.detalles.map(
      (detalle) => detalle.productoId,
    );

    if (new Set(productoIds).size !== productoIds.length) {
      throw new ConflictException(
        "No se puede repetir un producto dentro de la misma solicitud.",
      );
    }

    const productos = await this.productosRepository.find({
      where: {
        id: In(productoIds),
      },
    });

    if (productos.length !== productoIds.length) {
      throw new NotFoundException(
        "Uno o varios productos seleccionados no existen.",
      );
    }

    if (
      productos.some(
        (producto) => producto.estado !== EstadoProducto.ACTIVO,
      )
    ) {
      throw new ConflictException(
        "No se pueden solicitar productos inactivos.",
      );
    }

    const modalidad = dto.modalidad ?? "transferencia";
    this.validarModalidad(modalidad, usuario, productos, dto.detalles);
    const solicitudId = await this.dataSource.transaction(
      async (administrador) => {
        if (dto.claveEnvio) {
          // Serializa solo los reintentos de este envío, incluso entre instancias.
          await administrador.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
            `solicitud:${usuario.id}:${dto.claveEnvio}`,
          ]);
          const anterior = await administrador.getRepository(Solicitud).findOneBy({
            usuarioSolicitanteId: usuario.id, claveEnvio: dto.claveEnvio,
          });
          if (anterior) return anterior.id;
        }

        const supervisoresReceptores = usuario.rol === RolUsuario.RESPONSABLE
          ? await this.obtenerSupervisoresReceptores(bodega, administrador)
          : null;
        for (const d of dto.detalles) await validarCantidadUnidad(administrador, productos.find(p => p.id === d.productoId)!.unidad, d.cantidadSolicitada);
        let observacion = this.normalizarObservacion(dto.observacionSolicitante);
        if (dto.solicitudBaseId) {
          if (usuario.rol !== RolUsuario.SUPERVISOR) {
            throw new ForbiddenException("Solo el Supervisor puede preparar una solicitud basada en un pedido recibido.");
          }
          const base = await this.obtenerSolicitudBloqueada(administrador, dto.solicitudBaseId);
          if (base.usuarioSolicitante.rol !== RolUsuario.RESPONSABLE) {
            throw new ForbiddenException("El pedido de origen debe pertenecer a un Responsable.");
          }
          this.validarSolicitudAbierta(base);
          // El origen solo sirve como plantilla. El destino ya se validó mediante
          // validarBodegaAsignada y validarBodegaSegunRol, sin mover stock del origen.
          await this.resolverRutaAtencionSupervisor(administrador, base.bodegaSolicitante, usuario);
          observacion = `Solicitud basada en ${base.codigo}.` + (observacion ? ` ${observacion}` : "");
          if (observacion.length > 500) throw new ConflictException("La observación, incluida la referencia de origen, no puede superar 500 caracteres.");
        }
        const solicitudes = administrador.getRepository(Solicitud);
        const detalles = administrador.getRepository(SolicitudDetalle);

        const solicitud = solicitudes.create({
          codigo: await this.generarCodigo(administrador),
          ...(dto.claveEnvio ? { claveEnvio: dto.claveEnvio } : {}),
          usuarioSolicitanteId: usuario.id,
          bodegaSolicitanteId: bodega.id,
          solicitudOrigenId: null,
          modalidad,
          estado: EstadoSolicitud.PENDIENTE,
          observacionSolicitante: observacion,
          observacionAtencion: null,
          usuarioAtencionId: null,
          atendidaAt: null,
        });

        const guardada = await solicitudes.save(solicitud);

        if (dto.detalles.length > 0) {
          await detalles.save(
            dto.detalles.map((detalle) =>
              detalles.create({
                solicitudId: guardada.id,
                productoId: detalle.productoId,
                cantidadSolicitada: detalle.cantidadSolicitada,
                cantidadEntregada: 0,
                cantidadRechazada: 0,
                cantidadPendiente: detalle.cantidadSolicitada,
              }),
            ),
          );
        }

        await registrarAvisoDeNuevaSolicitud(administrador, guardada, supervisoresReceptores);
        return guardada.id;
      },
    );

    return this.buscarPorId(solicitudId, usuario);
  }

  // Editar en su lugar los detalles existentes para conservar las referencias
  // históricas de Movimientos, incluidas las entregas ya revertidas.
  async editar(id: string, dto: EditarSolicitudDto, usuario: UsuarioAutenticado): Promise<SolicitudPublica> {
    await this.validarHorarioDeEnvio(usuario);
    if (dto.solicitudBaseId) throw new ConflictException("No se puede cambiar el origen de una solicitud enviada.");
    const ids = dto.detalles.map((detalle) => detalle.productoId);
    if (new Set(ids).size !== ids.length) {
      throw new ConflictException("No puedes solicitar un mismo bien dos veces.");
    }

    await this.dataSource.transaction(async (administrador) => {
      const solicitud = await this.obtenerSolicitudBloqueada(administrador, id);
      if (solicitud.usuarioSolicitanteId !== usuario.id) {
        throw new ForbiddenException("Solo el solicitante original puede editar esta solicitud.");
      }
      if (solicitud.estado !== EstadoSolicitud.PENDIENTE || solicitud.atendidaAt !== null ||
          solicitud.usuarioAtencionId !== null || solicitud.detalles.some((detalle) =>
          detalle.cantidadEntregada > 0 || detalle.cantidadRechazada > 0)) {
        throw new ConflictException("La solicitud ya tuvo una atención y no puede editarse.");
      }
      if (dto.bodegaSolicitanteId !== solicitud.bodegaSolicitanteId) {
        throw new ForbiddenException("La bodega de destino no puede cambiarse después del envío.");
      }
      this.validarBodegaActiva(solicitud.bodegaSolicitante);
      await this.validarBodegaAsignada(usuario, solicitud.bodegaSolicitante);
      this.validarBodegaSegunRol(usuario, solicitud.bodegaSolicitante);
      const supervisoresReceptores = usuario.rol === RolUsuario.RESPONSABLE
        ? await this.obtenerSupervisoresReceptores(solicitud.bodegaSolicitante, administrador)
        : null;

      const manualesAnteriores = solicitud.productosNoCatalogados;
      const manualesEditados = dto.productosNoCatalogados;
      if (manualesEditados?.some((bien) => !bien.id)) {
        throw new ConflictException("Ya no se pueden agregar bienes fuera del inventario.");
      }
      this.validarProductosNoCatalogados(dto.detalles.length, manualesEditados ?? manualesAnteriores, usuario);

      if (manualesAnteriores.some((bien) => bien.estado !== "pendiente")) {
        throw new ConflictException("La solicitud ya tiene bienes no registrados revisados y no puede editarse.");
      }

      const manualesPorId = new Map(manualesAnteriores.map((bien) => [bien.id, bien]));
      const idsManuales = (manualesEditados ?? []).flatMap((bien) => bien.id ? [bien.id] : []);
      const idsManualesEditados = new Set(idsManuales);
      if (idsManualesEditados.size !== idsManuales.length || idsManuales.some((id) => !manualesPorId.has(id))) {
        throw new ConflictException("Cada identificador debe corresponder a un bien no registrado distinto de esta solicitud.");
      }

      const productos = await administrador.getRepository(Producto).find({ where: { id: In(ids) } });
      if (productos.length !== ids.length) {
        throw new NotFoundException("No se encontró alguno de los bienes de la solicitud.");
      }
      if (productos.some((producto) => producto.estado !== EstadoProducto.ACTIVO)) {
        throw new ConflictException("No puedes solicitar bienes inactivos.");
      }

      const modalidad = dto.modalidad ?? solicitud.modalidad ?? "transferencia";
      const cambioModalidad = modalidad !== (solicitud.modalidad ?? "transferencia");
      if (modalidad === "prestamo" && (solicitud.solicitudOrigenId || (manualesEditados ?? manualesAnteriores).length)) {
        throw new ConflictException("El préstamo requiere una solicitud independiente con bienes del inventario.");
      }
      this.validarModalidad(modalidad, usuario, productos, dto.detalles);
      for (const d of dto.detalles) await validarCantidadUnidad(administrador, productos.find(p => p.id === d.productoId)!.unidad, d.cantidadSolicitada);

      // Un abastecimiento creado a partir del pedido de un Responsable no es
      // un pedido independiente: el Supervisor solo ajusta las cantidades y
      // la observación, nunca añade, sustituye ni elimina los bienes de origen.
      if (solicitud.solicitudOrigenId !== null) {
        if (manualesEditados?.length || manualesAnteriores.length) {
          throw new ConflictException("No se pueden modificar bienes no registrados en un abastecimiento vinculado.");
        }
        const productosOriginales = new Set(solicitud.detalles.map((detalle) => detalle.productoId));
        if (dto.detalles.length !== productosOriginales.size ||
            dto.detalles.some((detalle) => !productosOriginales.has(detalle.productoId))) {
          throw new ConflictException(
            "Este abastecimiento está vinculado a la solicitud de un Responsable. Solo puedes modificar las cantidades y la observación; no cambiar los bienes solicitados.",
          );
        }
      }

      for (const bien of manualesEditados ?? []) {
        await validarCantidadUnidad(administrador, bien.unidad, bien.cantidadSolicitada);
      }

      const observacionEditada = this.normalizarObservacion(dto.observacionSolicitante);
      const cantidadesAnteriores = new Map(solicitud.detalles.map((detalle) =>
        [detalle.productoId, detalle.cantidadSolicitada]));
      const cambiaronBienes = cantidadesAnteriores.size !== dto.detalles.length || dto.detalles.some(
        (detalle) => cantidadesAnteriores.get(detalle.productoId) !== detalle.cantidadSolicitada,
      );
      const cambiaronManuales = manualesEditados !== undefined && (
        manualesEditados.length !== manualesAnteriores.length || manualesEditados.some((bien) => {
          const anterior = bien.id ? manualesPorId.get(bien.id) : undefined;
          return !anterior ||
            anterior.nombreSolicitado !== normalizarNombreBienSolicitado(bien.nombreSolicitado) ||
            anterior.unidad !== bien.unidad.trim().replace(/\s+/g, " ") ||
            anterior.cantidadSolicitada !== bien.cantidadSolicitada ||
            (anterior.observacion ?? null) !== this.normalizarObservacion(bien.observacion);
        })
      );

      const repositorio = administrador.getRepository(SolicitudDetalle);
      const nuevosPorProducto = new Map(dto.detalles.map((detalle) => [detalle.productoId, detalle]));
      const resumenAnterior = JSON.stringify(solicitud.detalles.map((detalle) =>
        [detalle.productoId, detalle.cantidadSolicitada]));
      const resumenNuevo = JSON.stringify(dto.detalles.map((detalle) =>
        [detalle.productoId, detalle.cantidadSolicitada]));

      // En la solicitud original del Responsable solo están comprometidos
      // los bienes incluidos en abastecimientos todavía pendientes o parciales.
      // Los ya atendidos o rechazados se conservan como historial y no impiden
      // corregir el pedido original si su propia atención está revertida.
      const abastecimientos = solicitud.solicitudOrigenId === null
        ? await administrador.getRepository(Solicitud).find({
            where: { solicitudOrigenId: solicitud.id },
            relations: { detalles: true },
          })
        : [];
      const productosAbastecidos = new Set(
        abastecimientos
          .filter((abastecimiento) =>
            abastecimiento.estado === EstadoSolicitud.PENDIENTE ||
            abastecimiento.estado === EstadoSolicitud.PARCIAL)
          .flatMap((abastecimiento) =>
            abastecimiento.detalles.filter((detalle) => !detalle.retirado).map((detalle) => detalle.productoId)),
      );

      // No eliminamos registros referenciados por Movimientos: los bienes
      // retirados dejan de formar parte del pedido activo, pero mantienen
      // la misma fila histórica y su vínculo de auditoría.
      for (const anterior of solicitud.detalles) {
        const nuevo = nuevosPorProducto.get(anterior.productoId);
        if (productosAbastecidos.has(anterior.productoId) &&
            (!nuevo || nuevo.cantidadSolicitada < anterior.cantidadSolicitada)) {
          throw new ConflictException(
            `El bien "${anterior.producto.nombre}" ya tiene abastecimientos vinculados. Puedes aumentar la cantidad, pero no reducirla ni quitar el bien mientras esos abastecimientos existan.`,
          );
        }
        if (nuevo) {
          if (anterior.cantidadSolicitada !== nuevo.cantidadSolicitada) {
            await repositorio.update(anterior.id, {
              cantidadSolicitada: nuevo.cantidadSolicitada,
              cantidadPendiente: nuevo.cantidadSolicitada,
            });
          }
        } else {
          await repositorio.update(anterior.id, { retirado: true });
        }
      }

      const existentes = new Set(solicitud.detalles.map((detalle) => detalle.productoId));
      const adicionales = dto.detalles.filter((detalle) => !existentes.has(detalle.productoId));
      if (adicionales.length > 0) {
        // La restricción UNIQUE (solicitud, producto) sigue intacta. Si se
        // agrega nuevamente un bien retirado, restauramos su mismo detalle
        // en lugar de crear otra fila o desprender el movimiento histórico.
        const retirados = await repositorio.find({
          where: { solicitudId: solicitud.id, retirado: true },
        });
        const retiradosPorProducto = new Map(retirados.map((detalle) => [detalle.productoId, detalle]));
        for (const detalle of adicionales) {
          const anteriorRetirado = retiradosPorProducto.get(detalle.productoId);
          if (anteriorRetirado) {
            await repositorio.update(anteriorRetirado.id, {
              retirado: false,
              cantidadSolicitada: detalle.cantidadSolicitada,
              cantidadEntregada: 0,
              cantidadRechazada: 0,
              cantidadPendiente: detalle.cantidadSolicitada,
            });
          } else {
            await repositorio.save(repositorio.create({
              solicitudId: solicitud.id,
              productoId: detalle.productoId,
              cantidadSolicitada: detalle.cantidadSolicitada,
              cantidadEntregada: 0,
              cantidadRechazada: 0,
              cantidadPendiente: detalle.cantidadSolicitada,
            }));
          }
        }
      }

      // Omitir la lista conserva los bienes manuales para clientes anteriores.
      // Enviar una lista vacía retira todos los bienes manuales pendientes.
      if (manualesEditados) {
        const repoManuales = administrador.getRepository(SolicitudProductoNoCatalogado);
        const retirados = manualesAnteriores.filter((bien) => !idsManualesEditados.has(bien.id));
        if (retirados.length > 0) {
          await repoManuales.delete({ solicitudId: solicitud.id, id: In(retirados.map((bien) => bien.id)) });
        }

        for (const bien of manualesEditados) {
          const datos = {
            nombreSolicitado: normalizarNombreBienSolicitado(bien.nombreSolicitado),
            unidad: bien.unidad.trim().replace(/\s+/g, " "),
            cantidadSolicitada: bien.cantidadSolicitada,
            observacion: this.normalizarObservacion(bien.observacion),
          };
          await repoManuales.update({ id: bien.id!, solicitudId: solicitud.id }, datos);
        }
      }

      const resumenManuales = (bienes: Array<Pick<SolicitudProductoNoCatalogado, "nombreSolicitado" | "unidad" | "cantidadSolicitada">>) =>
        bienes.map((bien) => `${bien.nombreSolicitado}:${bien.cantidadSolicitada} ${bien.unidad}`).join(",").slice(0, 65);
      const cambioManuales = manualesEditados && (manualesAnteriores.length || manualesEditados.length)
        ? ` Manuales antes [${resumenManuales(manualesAnteriores)}]. Después [${resumenManuales(manualesEditados)}].`
        : "";

      await administrador.getRepository(Solicitud).update(solicitud.id, {
        ...(cambioModalidad ? { modalidad } : {}),
        observacionSolicitante: observacionEditada,
        updatedAt: new Date(),
      });
      await administrador.getRepository(AuditoriaAdministrativa).save({
        usuarioId: usuario.id,
        modulo: "solicitudes",
        accion: "editar",
        registroId: solicitud.id,
        descripcion: `Edición ${solicitud.codigo}.${cambioManuales} Antes ${resumenAnterior}. Después ${resumenNuevo}`.slice(0, 255),
      });
      if (cambioModalidad || cambiaronBienes || cambiaronManuales || observacionEditada !== (solicitud.observacionSolicitante ?? null)) {
        await registrarAvisoDeNuevaSolicitud(administrador, solicitud, supervisoresReceptores, true);
      }
    });
    return this.buscarPorId(id, usuario);
  }

  // El Supervisor puede generar el abastecimiento desde una solicitud recibida.
  // Bloqueamos la solicitud original para serializar solicitudes simultáneas.
  async solicitarAbastecimiento(
    id: string,
    dto: SolicitarAbastecimientoDto,
    usuario: UsuarioAutenticado,
  ): Promise<SolicitudPublica> {
    if (usuario.rol !== RolUsuario.SUPERVISOR) {
      throw new ForbiddenException("Solo un Supervisor puede solicitar abastecimiento.");
    }
    await this.validarHorarioDeEnvio(usuario);

    const detalleIds = dto.detalles.map((detalle) => detalle.detalleId);
    if (new Set(detalleIds).size !== detalleIds.length) {
      throw new ConflictException("No repitas un producto en el abastecimiento.");
    }

    const nuevaId = await this.dataSource.transaction(async (administrador) => {
      const solicitudOrigen = await this.obtenerSolicitudBloqueada(administrador, id);
      if (solicitudOrigen.usuarioSolicitante.rol !== RolUsuario.RESPONSABLE) {
        throw new ForbiddenException("El abastecimiento debe originarse en una solicitud de Responsable.");
      }
      this.validarSolicitudAbierta(solicitudOrigen);
      await this.resolverRutaAtencionSupervisor(
        administrador, solicitudOrigen.bodegaSolicitante, usuario,
      );

      // Los abastecimientos se vinculan a la solicitud original, pero cada
      // bien puede necesitar un abastecimiento distinto después de una edición.
      // Solo bloqueamos duplicar un mismo producto si todavía tiene unidades
      // pendientes en un abastecimiento del Supervisor al Administrador.
      // Uno ya atendido (o completamente rechazado) es historial, no bloqueo.
      const existentes = await administrador.getRepository(Solicitud).find({
        where: { solicitudOrigenId: solicitudOrigen.id },
        relations: { detalles: true },
      });
      const productosEnAbastecimientoPendiente = new Set(
        existentes
          .filter((item) =>
            item.estado === EstadoSolicitud.PENDIENTE ||
            item.estado === EstadoSolicitud.PARCIAL)
          .flatMap((item) =>
            item.detalles
              .filter((detalle) => !detalle.retirado && detalle.cantidadPendiente > 0)
              .map((detalle) => detalle.productoId)),
      );

      const detallesSeleccionados = await Promise.all(dto.detalles.map(async (seleccion) => {
        const detalle = solicitudOrigen.detalles.find((item) => item.id === seleccion.detalleId);
        if (!detalle || detalle.cantidadPendiente <= 0) {
          throw new ConflictException("El bien ya no tiene cantidades pendientes en la solicitud original.");
        }
        if (productosEnAbastecimientoPendiente.has(detalle.productoId)) {
          throw new ConflictException(
            `El bien "${detalle.producto.nombre}" ya tiene un abastecimiento pendiente. Puedes editar su cantidad en Mis solicitudes o solicitar otros bienes sin abastecimiento en trámite.`,
          );
        }
        if (seleccion.cantidadSolicitada <= 0) {
          throw new ConflictException("La cantidad de abastecimiento debe ser mayor que cero.");
        }
        if (detalle.producto.estado !== EstadoProducto.ACTIVO) {
          throw new ConflictException("No puedes solicitar abastecimiento de un producto inactivo.");
        }
        await validarCantidadUnidad(administrador, detalle.producto.unidad, seleccion.cantidadSolicitada);
        return { productoId: detalle.productoId, cantidad: seleccion.cantidadSolicitada };
      }));

      const area = await this.obtenerAreaSolicitud(administrador, solicitudOrigen.bodegaSolicitante);
      const nueva = administrador.getRepository(Solicitud).create({
        codigo: await this.generarCodigo(administrador),
        usuarioSolicitanteId: usuario.id,
        bodegaSolicitanteId: area.id,
        solicitudOrigenId: solicitudOrigen.id,
        estado: EstadoSolicitud.PENDIENTE,
        observacionSolicitante: this.normalizarObservacion(dto.observacionSolicitante),
        observacionAtencion: null,
        usuarioAtencionId: null,
        atendidaAt: null,
      });
      const guardada = await administrador.getRepository(Solicitud).save(nueva);
      await administrador.getRepository(SolicitudDetalle).save(
        detallesSeleccionados.map((item) => administrador.getRepository(SolicitudDetalle).create({
          solicitudId: guardada.id,
          productoId: item.productoId,
          cantidadSolicitada: item.cantidad,
          cantidadEntregada: 0,
          cantidadRechazada: 0,
          cantidadPendiente: item.cantidad,
        })),
      );
      await registrarAvisoDeNuevaSolicitud(administrador, guardada, null);
      return guardada.id;
    });
    return this.buscarPorId(nuevaId, usuario);
  }

  async listarAbastecimientos(
    id: string,
    usuario: UsuarioAutenticado,
  ): Promise<SolicitudPublica[]> {
    const original = await this.buscarPorId(id, usuario);
    if (original.usuarioSolicitante.rol !== RolUsuario.RESPONSABLE) {
      throw new ForbiddenException("La solicitud indicada no es una solicitud recibida.");
    }
    return (await this.crearConsultaBase()
      .where("solicitud.solicitudOrigenId = :id", { id })
      .andWhere("solicitud.usuarioSolicitanteId = :usuarioId", { usuarioId: usuario.id })
      .orderBy("solicitud.createdAt", "DESC")
      .getMany()).map((solicitud) => this.convertirAPublica(solicitud));
  }

  async vincularBien(
    solicitudId: string,
    bienId: string,
    productoId: string,
    usuario: UsuarioAutenticado,
  ): Promise<SolicitudPublica> {
    await this.dataSource.transaction(async (administrador) => {
      const solicitud = await this.obtenerSolicitudBloqueada(administrador, solicitudId);
      await this.validarAtencionSegunUsuario(administrador, solicitud, usuario);
      this.validarBodegaActiva(solicitud.bodegaSolicitante);

      const bien = solicitud.productosNoCatalogados.find((item) => item.id === bienId);
      if (!bien) throw new NotFoundException("El bien no registrado no pertenece a esta solicitud.");

      if (bien.estado === "vinculado") {
        const vinculado = solicitud.detalles.find((detalle) => detalle.id === bien.detalleVinculadoId);
        if (vinculado?.productoId === productoId) return;
      }
      this.validarSolicitudAbierta(solicitud);
      if (bien.estado !== "pendiente") {
        throw new ConflictException("Este bien ya se revisó y no puede vincularse de nuevo.");
      }

      const producto = await administrador.getRepository(Producto).findOne({
        where: { id: productoId, estado: EstadoProducto.ACTIVO },
        lock: { mode: "pessimistic_read" },
      });
      if (!producto) throw new NotFoundException("Selecciona un producto activo del inventario.");
      if (bien.unidad !== producto.unidad) {
        throw new ConflictException("El producto debe tener la misma unidad de medida del bien solicitado.");
      }

      const repoDetalles = administrador.getRepository(SolicitudDetalle);
      const existente = await repoDetalles.findOne({ where: { solicitudId, productoId } });
      const detalle = existente ?? repoDetalles.create({
        solicitudId,
        productoId,
        cantidadSolicitada: 0,
        cantidadPendiente: 0,
        cantidadEntregada: 0,
        cantidadRechazada: 0,
      });
      if (detalle.retirado) {
        detalle.cantidadSolicitada = 0;
        detalle.cantidadPendiente = 0;
        detalle.cantidadEntregada = 0;
        detalle.cantidadRechazada = 0;
      }

      // La solicitud conserva un detalle por producto y las entregas previas.
      detalle.retirado = false;
      detalle.cantidadSolicitada = redondearCantidad(detalle.cantidadSolicitada + bien.cantidadSolicitada);
      detalle.cantidadPendiente = redondearCantidad(detalle.cantidadPendiente + bien.cantidadSolicitada);
      await validarCantidadUnidad(administrador, producto.unidad, detalle.cantidadSolicitada);
      const guardado = await repoDetalles.save(detalle);

      await administrador.getRepository(SolicitudProductoNoCatalogado).update(bien.id, {
        estado: "vinculado",
        detalleVinculadoId: guardado.id,
      });
      await administrador.getRepository(Solicitud).update(solicitudId, { updatedAt: new Date() });
      await administrador.getRepository(AuditoriaAdministrativa).save({
        usuarioId: usuario.id,
        modulo: "solicitudes",
        accion: "vincular_bien",
        registroId: solicitudId,
        descripcion: `Vinculación en ${solicitud.codigo}: ${bien.nombreSolicitado} → ${producto.codigo} (${bien.cantidadSolicitada} ${bien.unidad})`.slice(0, 255),
      });
    });

    return this.buscarPorId(solicitudId, usuario);
  }

  async atender(
    id: string,
    dto: AtenderSolicitudDto,
    usuario: UsuarioAutenticado,
  ): Promise<SolicitudPublica> {
    const detalleIds = dto.detalles.map(
      (detalle) => detalle.detalleId,
    );

    if (new Set(detalleIds).size !== detalleIds.length) {
      throw new ConflictException(
        "No se puede atender dos veces el mismo detalle en una operación.",
      );
    }

    await this.dataSource.transaction(async (administrador) => {
      const solicitud = await this.obtenerSolicitudBloqueada(
        administrador,
        id,
      );

      const rutaAtencion = await this.resolverContextoAtencionSolicitud(
        administrador,
        solicitud,
        usuario,
      );
      this.validarSolicitudAbierta(solicitud);
      this.validarVersionAtencion(solicitud, dto.versionEsperada);
      if (solicitud.productosNoCatalogados.some((item) => item.estado === "pendiente")) {
        throw new ConflictException(
          "La solicitud contiene productos que aún no están registrados. Deben revisarse y vincularse con el inventario antes de atenderla. No se modificó el stock.",
        );
      }

      for (const atencion of dto.detalles) {
        const detalle = solicitud.detalles.find(
          (item) => item.id === atencion.detalleId,
        );

        if (!detalle) {
          throw new NotFoundException(
            "Uno de los detalles no pertenece a la solicitud.",
          );
        }

        await validarCantidadUnidad(administrador, detalle.producto.unidad, atencion.cantidadEntregada);
        await validarCantidadUnidad(administrador, detalle.producto.unidad, atencion.cantidadRechazada);
        const totalResolver = redondearCantidad(atencion.cantidadEntregada + atencion.cantidadRechazada);

        if (totalResolver <= 0) {
          throw new ConflictException(
            "Cada detalle atendido debe entregar o rechazar al menos una unidad.",
          );
        }

        if (totalResolver > detalle.cantidadPendiente) {
          throw new ConflictException(
            `No se pueden resolver más de ${detalle.cantidadPendiente} unidades pendientes del producto "${detalle.producto.nombre}".`,
          );
        }

        if (atencion.cantidadEntregada > 0) {
          if (solicitud.modalidad === "prestamo") {
            if (usuario.rol !== RolUsuario.ADMINISTRADOR || !dto.fechaPrevista) {
              throw new ConflictException("El Administrador debe indicar la fecha prevista de devolución del préstamo.");
            }
            await this.prestamosService.crearEnTransaccion(administrador, {
              productoId: detalle.productoId,
              bodegaId: solicitud.bodegaSolicitanteId,
              cantidad: atencion.cantidadEntregada,
              fechaPrevista: dto.fechaPrevista,
              observacion: dto.observacionAtencion?.slice(0, 255),
            }, usuario, { id: solicitud.id, detalleId: detalle.id, supervisorId: solicitud.usuarioSolicitanteId });
          } else {
            await this.transferirPorSolicitud(
              administrador, solicitud, detalle, rutaAtencion.origen, rutaAtencion.destinoStock,
              atencion.cantidadEntregada, usuario.id, dto.observacionAtencion,
            );
          }
        }

        detalle.cantidadEntregada = redondearCantidad(detalle.cantidadEntregada + (atencion.cantidadEntregada));
        detalle.cantidadRechazada = redondearCantidad(detalle.cantidadRechazada + (atencion.cantidadRechazada));
        detalle.cantidadPendiente = redondearCantidad(detalle.cantidadPendiente - (totalResolver));

        await administrador
          .getRepository(SolicitudDetalle)
          .save(detalle);
      }

      solicitud.estado = this.calcularEstado(solicitud.detalles);
      solicitud.observacionAtencion =
        this.normalizarObservacion(dto.observacionAtencion);
      solicitud.usuarioAtencionId = usuario.id;
      solicitud.atendidaAt = new Date();

      await administrador
        .getRepository(Solicitud)
        .save(solicitud);
      await registrarAvisoDeRespuesta(administrador, solicitud, dto.detalles.every((detalle) => detalle.cantidadEntregada === 0));
    });

    return this.buscarPorId(id, usuario);
  }

  async rechazar(
    id: string,
    dto: RechazarSolicitudDto,
    usuario: UsuarioAutenticado,
  ): Promise<SolicitudPublica> {
    await this.dataSource.transaction(async (administrador) => {
      const solicitud = await this.obtenerSolicitudBloqueada(
        administrador,
        id,
      );

      await this.validarAtencionSegunUsuario(
        administrador,
        solicitud,
        usuario,
      );
      this.validarSolicitudAbierta(solicitud);
      this.validarVersionAtencion(solicitud, dto.versionEsperada);

      for (const detalle of solicitud.detalles) {
        detalle.cantidadRechazada = redondearCantidad(detalle.cantidadRechazada + (detalle.cantidadPendiente));
        detalle.cantidadPendiente = 0;

        await administrador
          .getRepository(SolicitudDetalle)
          .save(detalle);
      }

      for (const item of solicitud.productosNoCatalogados) {
        if (item.estado === "pendiente") {
          item.estado = "rechazado";
          await administrador.getRepository(SolicitudProductoNoCatalogado).save(item);
        }
      }

      solicitud.estado = this.calcularEstado(solicitud.detalles);
      solicitud.observacionAtencion =
        dto.observacionAtencion.trim();
      solicitud.usuarioAtencionId = usuario.id;
      solicitud.atendidaAt = new Date();

      await administrador
        .getRepository(Solicitud)
        .save(solicitud);
      await registrarAvisoDeRespuesta(administrador, solicitud, true);
    });

    return this.buscarPorId(id, usuario);
  }

  async revertir(
    id: string,
    dto: RevertirSolicitudDto,
    usuario: UsuarioAutenticado,
  ): Promise<SolicitudPublica> {
    await this.dataSource.transaction(async (administrador) => {
      const solicitud = await this.obtenerSolicitudBloqueada(
        administrador,
        id,
      );

      this.validarSolicitudAdministrativa(solicitud);

      if (
        solicitud.estado !== EstadoSolicitud.ATENDIDA &&
        solicitud.estado !== EstadoSolicitud.PARCIAL &&
        solicitud.estado !== EstadoSolicitud.RECHAZADA
      ) {
        throw new ConflictException(
          "La solicitud no tiene una atención o rechazo disponible para revertir.",
        );
      }

      if (!solicitud.atendidaAt) {
        throw new ConflictException(
          "La solicitud no tiene una fecha de atención válida.",
        );
      }

      const reversaExistente = await administrador
        .getRepository(ReversaSolicitud)
        .findOne({
          where: {
            solicitudId: solicitud.id,
          },
        });

      if (reversaExistente) {
        throw new ConflictException(
          "La solicitud ya fue revertida anteriormente.",
        );
      }

      const limiteReversa = new Date(
        solicitud.atendidaAt.getTime() + LIMITE_REVERSA_MS,
      );

      if (new Date() > limiteReversa) {
        throw new ConflictException(
          "La solicitud ya superó el límite de 3 horas para realizar la reversa.",
        );
      }

      const eraRechazada =
        solicitud.estado === EstadoSolicitud.RECHAZADA;

      if (!eraRechazada && solicitud.modalidad === "prestamo") {
        await this.prestamosService.revertirPorSolicitud(administrador, solicitud.id, usuario, dto.motivo);
      } else if (!eraRechazada) {
        for (const detalle of solicitud.detalles) {
          if (detalle.cantidadEntregada <= 0) {
            continue;
          }

          const movimientosEntrega = await administrador
            .getRepository(Movimiento)
            .find({
              where: {
                solicitudId: solicitud.id,
                solicitudDetalleId: detalle.id,
                tipo: TipoMovimiento.TRANSFERENCIA,
              },
              order: {
                createdAt: "ASC",
              },
            });

          const cantidadRegistrada = movimientosEntrega.reduce(
            (total, movimiento) => total + movimiento.cantidad,
            0,
          );

          if (redondearCantidad(cantidadRegistrada) !== detalle.cantidadEntregada) {
            throw new ConflictException(
              `No se puede revertir "${detalle.producto.nombre}" porque el historial de entregas no coincide con la cantidad registrada.`,
            );
          }

          for (const movimiento of movimientosEntrega) {
            if (!movimiento.bodegaOrigenId || !movimiento.bodegaDestinoId) {
              throw new ConflictException(
                `No se puede revertir "${detalle.producto.nombre}" porque una entrega no tiene origen o destino válido.`,
              );
            }

            const [origenReversa, destinoReversa] = await Promise.all([
              administrador.getRepository(Bodega).findOne({
                where: { id: movimiento.bodegaDestinoId },
              }),
              administrador.getRepository(Bodega).findOne({
                where: { id: movimiento.bodegaOrigenId },
              }),
            ]);

            if (!origenReversa || !destinoReversa) {
              throw new NotFoundException(
                "No se pudo reconstruir la ruta original de una entrega.",
              );
            }

            await this.revertirTransferenciaSolicitud(
              administrador,
              solicitud,
              detalle,
              movimiento,
              origenReversa,
              destinoReversa,
              movimiento.cantidad,
              usuario.id,
              dto.motivo,
            );
          }
        }
      }

      for (const detalle of solicitud.detalles) {
        detalle.cantidadEntregada = 0;
        detalle.cantidadRechazada = 0;
        detalle.cantidadPendiente =
          detalle.cantidadSolicitada;

        await administrador
          .getRepository(SolicitudDetalle)
          .save(detalle);
      }

      if (eraRechazada) {
        for (const item of solicitud.productosNoCatalogados) {
          if (item.estado === "rechazado") {
            item.estado = "pendiente";
            await administrador.getRepository(SolicitudProductoNoCatalogado).save(item);
          }
        }
      }
      solicitud.estado = EstadoSolicitud.PENDIENTE;
      solicitud.observacionAtencion = dto.motivo.trim();
      solicitud.usuarioAtencionId = usuario.id;
      solicitud.atendidaAt = null;

      await administrador
        .getRepository(Solicitud)
        .save(solicitud);

      const reversa = administrador
        .getRepository(ReversaSolicitud)
        .create({
          solicitudId: solicitud.id,
          usuarioId: usuario.id,
          motivo: dto.motivo.trim(),
        });

      await administrador
        .getRepository(ReversaSolicitud)
        .save(reversa);
      await registrarAvisoDeReversion(administrador, solicitud);
    });

    return this.buscarPorId(id, usuario);
  }

  async listar(
    filtros: FiltrarSolicitudesDto,
  ): Promise<SolicitudPublica[]> {
    const solicitudes = await this.aplicarFiltros(
      this.crearConsultaBase().where("usuarioSolicitante.rol = :rolSolicitante", {
        rolSolicitante: RolUsuario.SUPERVISOR,
      }),
      filtros,
    )
      .orderBy("solicitud.createdAt", "DESC")
      .addOrderBy("detalle.id", "ASC")
      .getMany();

    return solicitudes.map((solicitud) =>
      this.convertirAPublica(solicitud),
    );
  }

  async listarMias(
    usuario: UsuarioAutenticado,
  ): Promise<SolicitudPublica[]> {
    if (usuario.rol === RolUsuario.ADMINISTRADOR) {
      return this.listar({});
    }

    const solicitudes = await this.crearConsultaBase()
      .where(
        "solicitud.usuarioSolicitanteId = :usuarioId",
        { usuarioId: usuario.id },
      )
      .orderBy("solicitud.createdAt", "DESC")
      .addOrderBy("detalle.id", "ASC")
      .getMany();

    return solicitudes.map((solicitud) =>
      this.convertirAPublica(solicitud),
    );
  }

  async listarRecibidas(
    usuario: UsuarioAutenticado,
  ): Promise<SolicitudPublica[]> {
    const asignaciones = await this.asignacionesRepository.find({
      where: {
        usuarioId: usuario.id,
        tipoAsignacion: TipoAsignacion.SUPERVISOR,
      },
      relations: { bodega: true },
    });

    const areas = asignaciones
      .filter((asignacion) =>
        asignacion.bodega.tipo === TipoBodega.PRINCIPAL &&
        asignacion.bodega.estado === EstadoBodega.ACTIVA,
      )
      .map((asignacion) => asignacion.bodegaId);

    if (areas.length === 0) return [];

    const solicitudes = await this.crearConsultaBase()
      .where("usuarioSolicitante.rol = :rolSolicitante", {
        rolSolicitante: RolUsuario.RESPONSABLE,
      })
      .andWhere("(bodegaSolicitante.bodegaPadreId IN (:...areas) OR bodegaSolicitante.id IN (:...areas))", { areas })
      .orderBy("solicitud.createdAt", "DESC")
      .addOrderBy("detalle.id", "ASC")
      .getMany();

    return solicitudes.map((solicitud) => this.convertirAPublica(solicitud));
  }

  async buscarPorId(
    id: string,
    usuario: UsuarioAutenticado,
  ): Promise<SolicitudPublica> {
    const solicitud = await this.crearConsultaBase()
      .where("solicitud.id = :id", { id })
      .getOne();

    if (!solicitud) {
      throw new NotFoundException(
        "La solicitud solicitada no existe.",
      );
    }

    if (usuario.rol === RolUsuario.ADMINISTRADOR) {
      if (solicitud.usuarioSolicitante.rol !== RolUsuario.SUPERVISOR) {
        throw new ForbiddenException(
          "No tienes acceso a esta solicitud.",
        );
      }
    } else if (usuario.rol === RolUsuario.SUPERVISOR) {
      const esSolicitudPropia =
        solicitud.usuarioSolicitanteId === usuario.id;
      const esRecibida = await this.perteneceSolicitudRecibida(
        solicitud,
        usuario,
      );

      if (!esSolicitudPropia && !esRecibida) {
        throw new ForbiddenException(
          "No tienes acceso a esta solicitud.",
        );
      }
    } else if (solicitud.usuarioSolicitanteId !== usuario.id) {
      throw new ForbiddenException(
        "No tienes acceso a esta solicitud.",
      );
    }

    return this.convertirAPublica(solicitud);
  }

  private crearConsultaBase(): SelectQueryBuilder<Solicitud> {
    return this.solicitudesRepository
      .createQueryBuilder("solicitud")
      .leftJoinAndSelect(
        "solicitud.usuarioSolicitante",
        "usuarioSolicitante",
      )
      .leftJoinAndSelect(
        "solicitud.usuarioAtencion",
        "usuarioAtencion",
      )
      .leftJoinAndSelect("solicitud.reversa", "reversa")
      .leftJoinAndSelect("reversa.usuario", "usuarioReversa")
      .leftJoinAndSelect(
        "solicitud.bodegaSolicitante",
        "bodegaSolicitante",
      )
      .leftJoinAndSelect("solicitud.detalles", "detalle", "detalle.retirado = false")
      .leftJoinAndSelect("detalle.producto", "producto")
      .leftJoinAndSelect("solicitud.productosNoCatalogados", "productoNoCatalogado");
  }

  private aplicarFiltros(
    consulta: SelectQueryBuilder<Solicitud>,
    filtros: FiltrarSolicitudesDto,
  ): SelectQueryBuilder<Solicitud> {
    if (filtros.estado) {
      consulta.andWhere("solicitud.estado = :estado", {
        estado: filtros.estado,
      });
    }

    if (filtros.bodegaId) {
      consulta.andWhere(
        "solicitud.bodegaSolicitanteId = :bodegaId",
        { bodegaId: filtros.bodegaId },
      );
    }

    if (filtros.usuarioId) {
      consulta.andWhere(
        "solicitud.usuarioSolicitanteId = :usuarioId",
        { usuarioId: filtros.usuarioId },
      );
    }

    if (filtros.buscar?.trim()) {
      const buscar = `%${filtros.buscar.trim().toLowerCase()}%`;

      consulta.andWhere(
        `(LOWER(solicitud.codigo) LIKE :buscar
          OR LOWER(usuarioSolicitante.nombre) LIKE :buscar
          OR LOWER(bodegaSolicitante.nombre) LIKE :buscar
          OR LOWER(producto.codigo) LIKE :buscar
          OR LOWER(producto.nombre) LIKE :buscar
          OR LOWER(productoNoCatalogado.nombreSolicitado) LIKE :buscar
          OR LOWER(COALESCE(solicitud.observacionSolicitante, '')) LIKE :buscar
          OR LOWER(COALESCE(solicitud.observacionAtencion, '')) LIKE :buscar)`,
        { buscar },
      );
    }

    return consulta;
  }

  private async obtenerSolicitudBloqueada(
    administrador: EntityManager,
    id: string,
  ): Promise<Solicitud> {
    const repositorio = administrador.getRepository(Solicitud);

    const solicitudBloqueada = await repositorio
      .createQueryBuilder("solicitud")
      .setLock("pessimistic_write")
      .where("solicitud.id = :id", { id })
      .getOne();

    if (!solicitudBloqueada) {
      throw new NotFoundException(
        "La solicitud solicitada no existe.",
      );
    }

    const solicitud = await repositorio
      .createQueryBuilder("solicitud")
      .innerJoinAndSelect("solicitud.usuarioSolicitante", "usuarioSolicitante")
      .innerJoinAndSelect(
        "solicitud.bodegaSolicitante",
        "bodegaSolicitante",
      )
      .leftJoinAndSelect("solicitud.detalles", "detalle", "detalle.retirado = false")
      .leftJoinAndSelect("detalle.producto", "producto")
      .leftJoinAndSelect("solicitud.productosNoCatalogados", "productoNoCatalogado")
      .where("solicitud.id = :id", { id })
      .getOne();

    if (!solicitud) {
      throw new NotFoundException(
        "No se pudieron cargar los datos completos de la solicitud.",
      );
    }

    return solicitud;
  }

  private async validarAtencionSegunUsuario(
    administrador: EntityManager,
    solicitud: Solicitud,
    usuario: UsuarioAutenticado,
  ): Promise<void> {
    await this.resolverContextoAtencionSolicitud(
      administrador,
      solicitud,
      usuario,
    );
  }

  private validarSolicitudAdministrativa(solicitud: Solicitud): void {
    if (solicitud.usuarioSolicitante.rol !== RolUsuario.SUPERVISOR) {
      throw new ForbiddenException(
        "Esta solicitud pertenece al flujo Responsable → Supervisor.",
      );
    }
  }

  private async perteneceSolicitudRecibida(
    solicitud: Solicitud,
    usuario: UsuarioAutenticado,
  ): Promise<boolean> {
    if (
      usuario.rol !== RolUsuario.SUPERVISOR ||
      solicitud.usuarioSolicitante.rol !== RolUsuario.RESPONSABLE ||
      (solicitud.bodegaSolicitante.tipo !== TipoBodega.SUCURSAL &&
        solicitud.bodegaSolicitante.tipo !== TipoBodega.PRINCIPAL)
    ) {
      return false;
    }

    const asignacion = await this.asignacionesRepository.findOne({
      where: {
        usuarioId: usuario.id,
        bodegaId: solicitud.bodegaSolicitante.bodegaPadreId ?? solicitud.bodegaSolicitante.id,
        tipoAsignacion: TipoAsignacion.SUPERVISOR,
      },
      relations: {
        bodega: true,
      },
    });

    return Boolean(
      asignacion && asignacion.bodega.estado === EstadoBodega.ACTIVA,
    );
  }

  private async obtenerSupervisoresReceptores(bodega: Bodega, administrador: EntityManager): Promise<string[]> {
    const areaId = bodega.tipo === TipoBodega.PRINCIPAL
      ? bodega.id : bodega.bodegaPadreId;
    if (!areaId) {
      throw new ConflictException("La sucursal no tiene una bodega principal asociada.");
    }

    const asignaciones = await administrador.getRepository(UsuarioBodega).find({
      where: {
        bodegaId: areaId,
        tipoAsignacion: TipoAsignacion.SUPERVISOR,
      },
      relations: { usuario: true, bodega: true },
    });

    const supervisoresActivos = new Set(
      asignaciones
        .filter((asignacion) =>
          asignacion.usuario.rol === RolUsuario.SUPERVISOR &&
          asignacion.usuario.estado === EstadoUsuario.ACTIVO &&
          asignacion.bodega.estado === EstadoBodega.ACTIVA,
        )
        .map((asignacion) => asignacion.usuarioId),
    );

    if (supervisoresActivos.size === 0) {
      throw new ConflictException(
        "No hay un Supervisor activo asignado a la bodega principal de esta sucursal.",
      );
    }
    return [...supervisoresActivos];
  }

  private validarVersionAtencion(solicitud: Solicitud, versionEsperada?: string): void {
    if (versionEsperada && solicitud.updatedAt.getTime() !== Date.parse(versionEsperada)) {
      throw new ConflictException("Otra persona actualizó la solicitud. Vuelve a abrirla para revisar el saldo.");
    }
  }

  private validarSolicitudAbierta(solicitud: Solicitud): void {
    if (
      solicitud.estado === EstadoSolicitud.ATENDIDA ||
      solicitud.estado === EstadoSolicitud.RECHAZADA
    ) {
      throw new ConflictException(
        "La solicitud ya está cerrada y no puede volver a atenderse.",
      );
    }

    if (
      solicitud.detalles.every((detalle) => detalle.cantidadPendiente === 0) &&
      !solicitud.productosNoCatalogados.some((item) => item.estado === "pendiente")
    ) {
      throw new ConflictException(
        "La solicitud no tiene cantidades pendientes.",
      );
    }
  }

  private async resolverContextoAtencionSolicitud(
    administrador: EntityManager,
    solicitud: Solicitud,
    usuario: UsuarioAutenticado,
  ): Promise<{
    origen: Bodega;
    destinoStock: Bodega;
    area: Bodega;
  }> {
    if (
      usuario.rol === RolUsuario.ADMINISTRADOR &&
      solicitud.usuarioSolicitante.rol === RolUsuario.SUPERVISOR
    ) {
      return this.resolverRutaAtencionAdministrador(
        administrador,
        solicitud.bodegaSolicitante,
        solicitud.usuarioSolicitanteId,
      );
    }

    if (
      usuario.rol === RolUsuario.SUPERVISOR &&
      solicitud.usuarioSolicitante.rol === RolUsuario.RESPONSABLE
    ) {
      return this.resolverRutaAtencionSupervisor(
        administrador,
        solicitud.bodegaSolicitante,
        usuario,
      );
    }

    throw new ForbiddenException(
      'No tienes permiso para atender esta solicitud.',
    );
  }

  private async resolverRutaAtencionAdministrador(
    administrador: EntityManager,
    bodegaSolicitante: Bodega,
    supervisorId: string,
  ): Promise<{
    origen: Bodega;
    destinoStock: Bodega;
    area: Bodega;
  }> {
    const repositorio = administrador.getRepository(Bodega);

    const origen = await repositorio.findOne({
      where: {
        tipo: TipoBodega.INVENTARIO_GENERAL,
        estado: EstadoBodega.ACTIVA,
      },
    });

    if (!origen) {
      throw new NotFoundException(
        'No se encontró el Inventario General activo.',
      );
    }

    const area = await this.obtenerAreaSolicitud(
      administrador,
      bodegaSolicitante,
    );

    const stocks = await repositorio
      .createQueryBuilder('stock')
      .innerJoinAndSelect('stock.supervisor', 'supervisor')
      .where('stock.tipo = :tipoStock', {
        tipoStock: TipoBodega.STOCK_SUPERVISOR,
      })
      .andWhere('stock.estado = :estadoStock', {
        estadoStock: EstadoBodega.ACTIVA,
      })
      .andWhere('stock.bodegaPadreId = :areaId', {
        areaId: area.id,
      })
      .andWhere('supervisor.id = :supervisorId', { supervisorId })
      .andWhere('supervisor.rol = :rolSupervisor', {
        rolSupervisor: RolUsuario.SUPERVISOR,
      })
      .andWhere('supervisor.estado = :estadoSupervisor', {
        estadoSupervisor: EstadoUsuario.ACTIVO,
      })
      .getMany();

    if (stocks.length === 0) {
      throw new ConflictException(
        `El Supervisor solicitante no tiene un stock activo asignado para "${area.nombre}".`,
      );
    }

    if (stocks.length > 1) {
      throw new ConflictException(
        `La bodega "${area.nombre}" tiene más de un stock activo para el Supervisor solicitante. Corrige las asignaciones antes de atender solicitudes.`,
      );
    }

    return {
      origen,
      destinoStock: stocks[0],
      area,
    };
  }

  private async resolverRutaAtencionSupervisor(
    administrador: EntityManager,
    bodegaSolicitante: Bodega,
    usuario: UsuarioAutenticado,
  ): Promise<{
    origen: Bodega;
    destinoStock: Bodega;
    area: Bodega;
  }> {
    if (bodegaSolicitante.tipo !== TipoBodega.SUCURSAL &&
        !(bodegaSolicitante.tipo === TipoBodega.PRINCIPAL &&
          ["Bodega Limpieza", "Bodega Oficina"].includes(bodegaSolicitante.nombre))) {
      throw new ConflictException('Las solicitudes de Responsable deben pertenecer a una ubicación autorizada.');
    }

    const area = await this.obtenerAreaSolicitud(
      administrador,
      bodegaSolicitante,
    );

    const asignacion = await administrador
      .getRepository(UsuarioBodega)
      .findOne({
        where: {
          usuarioId: usuario.id,
          bodegaId: area.id,
          tipoAsignacion: TipoAsignacion.SUPERVISOR,
        },
      });

    if (!asignacion) {
      throw new ForbiddenException(
        'No tienes asignada la bodega principal de esta solicitud.',
      );
    }

    const stockSupervisor = await administrador
      .getRepository(Bodega)
      .findOne({
        where: {
          tipo: TipoBodega.STOCK_SUPERVISOR,
          estado: EstadoBodega.ACTIVA,
          supervisorId: usuario.id,
          bodegaPadreId: area.id,
        },
      });

    if (!stockSupervisor) {
      throw new ConflictException(
        `No existe un stock de Supervisor activo para "${area.nombre}".`,
      );
    }

    return {
      origen: stockSupervisor,
      destinoStock: bodegaSolicitante,
      area,
    };
  }

  private async obtenerAreaSolicitud(
    administrador: EntityManager,
    bodegaSolicitante: Bodega,
  ): Promise<Bodega> {
    const repositorio = administrador.getRepository(Bodega);

    let area = bodegaSolicitante;

    if (bodegaSolicitante.tipo === TipoBodega.SUCURSAL) {
      if (!bodegaSolicitante.bodegaPadreId) {
        throw new ConflictException(
          'La sucursal solicitante no tiene una bodega principal asociada.',
        );
      }

      const bodegaPadre = await repositorio.findOne({
        where: {
          id: bodegaSolicitante.bodegaPadreId,
        },
      });

      if (!bodegaPadre) {
        throw new NotFoundException(
          'No se encontró la bodega principal de la sucursal.',
        );
      }

      area = bodegaPadre;
    }

    if (area.tipo !== TipoBodega.PRINCIPAL) {
      throw new ConflictException(
        'La solicitud debe pertenecer a una bodega principal o a una de sus sucursales.',
      );
    }

    this.validarBodegaActiva(area);

    return area;
  }

  private async transferirPorSolicitud(
    administrador: EntityManager,
    solicitud: Solicitud,
    detalle: SolicitudDetalle,
    origen: Bodega,
    destino: Bodega,
    cantidad: number,
    usuarioId: string,
    observacion?: string,
  ): Promise<void> {
    const producto = await administrador.getRepository(Producto).findOne({
      where: { id: detalle.productoId },
      lock: { mode: "pessimistic_read" },
    });
    if (!producto || producto.estado !== EstadoProducto.ACTIVO || producto.estadoBien === EstadoBienProducto.BAJA) {
      throw new ConflictException(
        `No se puede entregar "${detalle.producto.nombre}" porque el bien está inactivo o dado de baja. Puedes rechazar el saldo pendiente.`,
      );
    }

    if (origen.tipo === TipoBodega.INVENTARIO_GENERAL) {
      await exigirBienSinPrestamo(administrador, producto.id);
    }

    const existencias = administrador.getRepository(Existencia);

    const existenciaOrigen = await existencias.findOne({
      where: {
        productoId: detalle.productoId,
        bodegaId: origen.id,
      },
      lock: {
        mode: "pessimistic_write",
      },
    });

    if (!existenciaOrigen) {
      throw new ConflictException(
        `El producto "${detalle.producto.nombre}" no tiene existencias en "${origen.nombre}".`,
      );
    }

    if (existenciaOrigen.cantidad < cantidad) {
      throw new ConflictException(
        `Stock insuficiente de "${detalle.producto.nombre}" en "${origen.nombre}". Disponible: ${existenciaOrigen.cantidad}.`,
      );
    }

    let existenciaDestino = await existencias.findOne({
      where: {
        productoId: detalle.productoId,
        bodegaId: destino.id,
      },
      lock: {
        mode: "pessimistic_write",
      },
    });

    if (!existenciaDestino) {
      existenciaDestino = existencias.create({
        productoId: detalle.productoId,
        bodegaId: destino.id,
        cantidad: 0,
      });
    }

    existenciaOrigen.cantidad = redondearCantidad(existenciaOrigen.cantidad - (cantidad));
    existenciaDestino.cantidad = redondearCantidad(existenciaDestino.cantidad + (cantidad));

    await existencias.save([
      existenciaOrigen,
      existenciaDestino,
    ]);

    const movimiento = administrador
      .getRepository(Movimiento)
      .create({
        tipo: TipoMovimiento.TRANSFERENCIA,
        productoId: detalle.productoId,
        bodegaOrigenId: origen.id,
        bodegaDestinoId: destino.id,
        usuarioId,
        solicitudId: solicitud.id,
        solicitudDetalleId: detalle.id,
        cantidad,
        cantidadAnterior: null,
        cantidadNueva: null,
        observacion:
          this.normalizarObservacion(observacion) ??
          `Atención de solicitud ${solicitud.codigo}`,
      });

    await administrador
      .getRepository(Movimiento)
      .save(movimiento);

    if (
      origen.tipo === TipoBodega.INVENTARIO_GENERAL ||
      destino.tipo === TipoBodega.INVENTARIO_GENERAL
    ) {
      await evaluarAlertaStockInventarioGeneral(administrador, detalle.productoId);
    }
  }

  private async revertirTransferenciaSolicitud(
    administrador: EntityManager,
    solicitud: Solicitud,
    detalle: SolicitudDetalle,
    movimientoOriginal: Movimiento,
    origenReversa: Bodega,
    destinoReversa: Bodega,
    cantidad: number,
    usuarioId: string,
    motivo: string,
  ): Promise<void> {
    const existencias = administrador.getRepository(Existencia);

    const existenciaOrigen = await existencias.findOne({
      where: {
        productoId: detalle.productoId,
        bodegaId: origenReversa.id,
      },
      lock: {
        mode: "pessimistic_write",
      },
    });

    if (
      !existenciaOrigen ||
      existenciaOrigen.cantidad < cantidad
    ) {
      const disponible = existenciaOrigen?.cantidad ?? 0;

      throw new ConflictException(
        `No se puede revertir "${detalle.producto.nombre}". La bodega "${origenReversa.nombre}" necesita ${cantidad} unidades y solo dispone de ${disponible}.`,
      );
    }

    let existenciaDestino = await existencias.findOne({
      where: {
        productoId: detalle.productoId,
        bodegaId: destinoReversa.id,
      },
      lock: {
        mode: "pessimistic_write",
      },
    });

    if (!existenciaDestino) {
      existenciaDestino = existencias.create({
        productoId: detalle.productoId,
        bodegaId: destinoReversa.id,
        cantidad: 0,
      });
    }

    existenciaOrigen.cantidad = redondearCantidad(existenciaOrigen.cantidad - (cantidad));
    existenciaDestino.cantidad = redondearCantidad(existenciaDestino.cantidad + (cantidad));

    await existencias.save([
      existenciaOrigen,
      existenciaDestino,
    ]);

    const movimiento = administrador
      .getRepository(Movimiento)
      .create({
        tipo: TipoMovimiento.MODIFICACION,
        productoId: detalle.productoId,
        bodegaOrigenId: origenReversa.id,
        bodegaDestinoId: destinoReversa.id,
        usuarioId,
        solicitudId: solicitud.id,
        solicitudDetalleId: detalle.id,
        movimientoOriginalId: movimientoOriginal.id,
        cantidad,
        cantidadAnterior: null,
        cantidadNueva: null,
        observacion: motivo.trim(),
        modulo: "solicitudes",
        accion: "revertir_atencion",
        registroId: solicitud.id,
      });

    await administrador
      .getRepository(Movimiento)
      .save(movimiento);

    if (
      origenReversa.tipo === TipoBodega.INVENTARIO_GENERAL ||
      destinoReversa.tipo === TipoBodega.INVENTARIO_GENERAL
    ) {
      await evaluarAlertaStockInventarioGeneral(administrador, detalle.productoId);
    }
  }

  private calcularEstado(
    detalles: SolicitudDetalle[],
  ): EstadoSolicitud {
    const pendienteTotal = detalles.reduce(
      (total, detalle) =>
        total + detalle.cantidadPendiente,
      0,
    );

    const entregadaTotal = detalles.reduce(
      (total, detalle) =>
        total + detalle.cantidadEntregada,
      0,
    );

    if (pendienteTotal > 0) {
      return EstadoSolicitud.PARCIAL;
    }

    if (entregadaTotal > 0) {
      return EstadoSolicitud.ATENDIDA;
    }

    return EstadoSolicitud.RECHAZADA;
  }

  private async obtenerBodega(id: string): Promise<Bodega> {
    const bodega = await this.bodegasRepository.findOne({
      where: { id },
    });

    if (!bodega) {
      throw new NotFoundException(
        "La bodega solicitante no existe.",
      );
    }

    return bodega;
  }

  private validarBodegaActiva(bodega: Bodega): void {
    if (bodega.estado !== EstadoBodega.ACTIVA) {
      throw new ConflictException(
        `La bodega "${bodega.nombre}" está inactiva.`,
      );
    }
  }

  private async validarBodegaAsignada(
    usuario: UsuarioAutenticado,
    bodega: Bodega,
  ): Promise<void> {
    const asignacionDirecta = await this.asignacionesRepository.findOne({
      where: {
        usuarioId: usuario.id,
        bodegaId: bodega.id,
      },
    });

    if (asignacionDirecta) {
      return;
    }

    // Un Supervisor puede operar solicitudes de sucursales de su área
    // principal, sin duplicar las asignaciones de las sucursales.
    if (
      usuario.rol === RolUsuario.SUPERVISOR &&
      bodega.tipo === TipoBodega.SUCURSAL &&
      bodega.bodegaPadreId
    ) {
      const asignacionPadre = await this.asignacionesRepository.findOne({
        where: {
          usuarioId: usuario.id,
          bodegaId: bodega.bodegaPadreId,
        },
        relations: {
          bodega: true,
        },
      });

      if (
        asignacionPadre?.bodega?.tipo === TipoBodega.PRINCIPAL &&
        asignacionPadre.bodega.estado === EstadoBodega.ACTIVA
      ) {
        return;
      }
    }

    throw new ForbiddenException(
      "No tienes asignada la bodega seleccionada.",
    );
  }

  private validarBodegaSegunRol(
    usuario: UsuarioAutenticado,
    bodega: Bodega,
  ): void {
    if (
      usuario.rol === RolUsuario.SUPERVISOR &&
      bodega.tipo !== TipoBodega.PRINCIPAL &&
      bodega.tipo !== TipoBodega.SUCURSAL
    ) {
      throw new ConflictException(
        "Un Supervisor solo puede solicitar para su bodega principal o sus sucursales asociadas.",
      );
    }

    if (usuario.rol === RolUsuario.RESPONSABLE) {
      const permitida = bodega.tipo === TipoBodega.SUCURSAL ||
        (bodega.tipo === TipoBodega.PRINCIPAL &&
          ["Bodega Limpieza", "Bodega Oficina"].includes(bodega.nombre));
      if (!permitida) {
        throw new ConflictException("El Responsable solo puede solicitar para una ubicación asignada.");
      }
    }
  }

  private async generarCodigo(administrador: EntityManager): Promise<string> {
    for (let intento = 0; intento < 5; intento += 1) {
      const ahora = new Date();
      const fecha = [
        ahora.getUTCFullYear(),
        String(ahora.getUTCMonth() + 1).padStart(2, "0"),
        String(ahora.getUTCDate()).padStart(2, "0"),
      ].join("");

      const aleatorio = Math.random()
        .toString(36)
        .slice(2, 8)
        .toUpperCase();

      const codigo = `SOL-${fecha}-${aleatorio}`;

      const existe = await administrador.getRepository(Solicitud).exists({
        where: { codigo },
      });

      if (!existe) {
        return codigo;
      }
    }

    throw new ConflictException(
      "No se pudo generar un código único para la solicitud.",
    );
  }

  /** Control de negocio además de la validación declarativa del DTO. */
  private validarProductosNoCatalogados(
    cantidadRegistrados: number,
    manuales: Array<{ nombreSolicitado: string; unidad: string; cantidadSolicitada: number }>,
    usuario: UsuarioAutenticado,
  ): void {
    if (cantidadRegistrados + manuales.length === 0) {
      throw new ConflictException("Agrega al menos un bien a la solicitud.");
    }
    if (manuales.length > 0 && usuario.rol !== RolUsuario.RESPONSABLE && usuario.rol !== RolUsuario.SUPERVISOR) {
      throw new ForbiddenException("Solo el Responsable o Supervisor puede solicitar bienes no registrados en inventario.");
    }
    const claves = new Set<string>();
    for (const item of manuales) {
      const nombre = typeof item.nombreSolicitado === "string" ? normalizarNombreBienSolicitado(item.nombreSolicitado) : "";
      const unidad = typeof item.unidad === "string" ? item.unidad.trim() : "";
      if (nombre.length < 3 || nombre.length > 160 || unidad.length < 1 || unidad.length > 60 ||
          !Number.isFinite(item.cantidadSolicitada) || item.cantidadSolicitada <= 0 ||
          item.cantidadSolicitada > 999999999.999 ||
          Math.abs(item.cantidadSolicitada * 1000 - Math.round(item.cantidadSolicitada * 1000)) > 0.0000001) {
        throw new ConflictException("Revisa el nombre, unidad y cantidad de los productos no registrados.");
      }
      const clave = `${nombre.toLocaleLowerCase("es")}::${unidad.toLocaleLowerCase("es")}`;
      if (claves.has(clave)) {
        throw new ConflictException("No repitas un mismo producto no registrado y su unidad dentro de la solicitud.");
      }
      claves.add(clave);
    }
  }

  private normalizarObservacion(
    observacion?: string,
  ): string | null {
    const valor = observacion?.trim();
    return valor ? valor : null;
  }

  private validarModalidad(modalidad: ModalidadSolicitud, usuario: UsuarioAutenticado, productos: Producto[],
    detalles: { cantidadSolicitada: number }[]) {
    if (modalidad !== "prestamo") return;
    if (usuario.rol !== RolUsuario.SUPERVISOR) {
      throw new ForbiddenException("Solo un Supervisor puede solicitar un préstamo.");
    }
    if (productos.some(({ tipoProducto }) => tipoProducto !== TipoProducto.NO_CONSUMIBLE)
      || detalles.some(({ cantidadSolicitada }) => !Number.isInteger(cantidadSolicitada) || cantidadSolicitada < 1)) {
      throw new ConflictException("Solicita cantidades enteras de bienes no consumibles para préstamo.");
    }
  }

  private convertirAPublica(
    solicitud: Solicitud,
  ): SolicitudPublica {
    return {
      id: solicitud.id,
      codigo: solicitud.codigo,
      estado: solicitud.estado,
      observacionSolicitante:
        solicitud.observacionSolicitante,
      solicitudOrigenId: solicitud.solicitudOrigenId,
      modalidad: solicitud.modalidad ?? "transferencia",
      observacionAtencion: solicitud.observacionAtencion,
      createdAt: solicitud.createdAt,
      updatedAt: solicitud.updatedAt,
      atendidaAt: solicitud.atendidaAt,
      usuarioSolicitante: {
        id: solicitud.usuarioSolicitante.id,
        nombre: solicitud.usuarioSolicitante.nombre,
        correo: solicitud.usuarioSolicitante.correo,
        rol: solicitud.usuarioSolicitante.rol,
      },
      usuarioAtencion: solicitud.usuarioAtencion
        ? {
            id: solicitud.usuarioAtencion.id,
            nombre: solicitud.usuarioAtencion.nombre,
            rol: solicitud.usuarioAtencion.rol,
          }
        : null,
      reversa: solicitud.reversa
        ? {
            id: solicitud.reversa.id,
            motivo: solicitud.reversa.motivo,
            createdAt: solicitud.reversa.createdAt,
            usuario: {
              id: solicitud.reversa.usuario.id,
              nombre: solicitud.reversa.usuario.nombre,
              rol: solicitud.reversa.usuario.rol,
            },
          }
        : null,
      bodegaSolicitante: {
        id: solicitud.bodegaSolicitante.id,
        nombre: solicitud.bodegaSolicitante.nombre,
        tipo: solicitud.bodegaSolicitante.tipo,
      },
      productosNoCatalogados: (solicitud.productosNoCatalogados ?? []).map((item) => ({
        id: item.id,
        nombreSolicitado: normalizarNombreBienSolicitado(item.nombreSolicitado),
        unidad: item.unidad,
        cantidadSolicitada: Number(item.cantidadSolicitada),
        observacion: item.observacion,
        estado: item.estado,
        detalleVinculadoId: item.detalleVinculadoId ?? null,
        nombreProductoVinculado: solicitud.detalles.find((detalle) => detalle.id === item.detalleVinculadoId)?.producto.nombre ?? null,
      })),
      detalles: solicitud.detalles.map((detalle) => ({
        id: detalle.id,
        producto: {
          id: detalle.producto.id,
          codigo: detalle.producto.codigo,
          nombre: detalle.producto.nombre,
          marca: detalle.producto.marca,
          tipoProducto: detalle.producto.tipoProducto,
          atributo: detalle.producto.atributo,
          unidad: detalle.producto.unidad,
        },
        cantidadSolicitada: detalle.cantidadSolicitada,
        cantidadEntregada: detalle.cantidadEntregada,
        cantidadRechazada: detalle.cantidadRechazada,
        cantidadPendiente: detalle.cantidadPendiente,
      })),
    };
  }
}