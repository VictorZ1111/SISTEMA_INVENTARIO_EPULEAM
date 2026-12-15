import { exigirBienSinPrestamo } from "../prestamos/prestamo-pendiente";
import { registrarAvisoDeAbastecimiento } from "../solicitudes/notificaciones/notificaciones-solicitudes.service";
import { redondearCantidad, validarCantidadUnidad } from "../../utilidades/cantidades";
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import {
  DataSource,
  In,
  Repository,
  SelectQueryBuilder,
  EntityManager,
} from "typeorm";

import type { UsuarioAutenticado } from "../auth/interfaces/usuario-autenticado.interface";
import { UsuarioBodega } from "../asignaciones/entities/usuario-bodega.entity";
import { TipoAsignacion } from "../asignaciones/enums/tipo-asignacion.enum";
import { Bodega } from "../bodegas/entities/bodega.entity";
import { EstadoBodega } from "../bodegas/enums/estado-bodega.enum";
import { TipoBodega } from "../bodegas/enums/tipo-bodega.enum";
import { Existencia } from "../inventario/entities/existencia.entity";
import { evaluarAlertaStockInventarioGeneral } from "../inventario/alertas-stock";
import { Producto } from "../productos/entities/producto.entity";
import { EstadoBienProducto } from "../productos/enums/estado-bien-producto.enum";
import { EstadoProducto } from "../productos/enums/estado-producto.enum";
import { TipoProducto } from "../productos/enums/tipo-producto.enum";
import { EstadoUsuario } from "../usuarios/enums/estado-usuario.enum";
import { RolUsuario } from "../usuarios/enums/rol-usuario.enum";
import { DevolverStockSupervisorDto } from "./dto/devolver-stock-supervisor.dto";
import { DevolverDesdeBodegaDto } from "./dto/devolver-desde-bodega.dto";
import { DistribuirStockSupervisorDto } from "./dto/distribuir-stock-supervisor.dto";
import { FiltrarMovimientosDto } from "./dto/filtrar-movimientos.dto";
import { RegistrarAjusteDto } from "./dto/registrar-ajuste.dto";
import { RegistrarEntradaDto } from "./dto/registrar-entrada.dto";
import { RegistrarSalidaDto } from "./dto/registrar-salida.dto";
import { RegistrarConsumoDto } from "./dto/registrar-consumo.dto";
import { RegistrarTransferenciaDto } from "./dto/registrar-transferencia.dto";
import { Movimiento } from "./entities/movimiento.entity";
import { TipoMovimiento } from "./enums/tipo-movimiento.enum";

export interface MovimientoPublico {
  id: string;
  tipo: TipoMovimiento;
  cantidad: number;
  cantidadAnterior: number | null;
  cantidadNueva: number | null;
  observacion: string | null;
  createdAt: Date;
  solicitudId: string | null;
  solicitudDetalleId: string | null;
  movimientoOriginalId: string | null;
  modulo: string | null;
  accion: string | null;
  registroId: string | null;
  producto: {
    id: string;
    codigo: string;
    nombre: string;
    marca: string | null;
    unidad: string;
  } | null;
  bodegaOrigen: {
    id: string;
    nombre: string;
  } | null;
  bodegaDestino: {
    id: string;
    nombre: string;
  } | null;
  usuario: {
    id: string;
    nombre: string;
    rol: RolUsuario;
  };
}

@Injectable()
export class MovimientosService {
  constructor(
    @InjectRepository(Movimiento)
    private readonly movimientosRepository: Repository<Movimiento>,
    @InjectRepository(Producto)
    private readonly productosRepository: Repository<Producto>,
    @InjectRepository(Bodega)
    private readonly bodegasRepository: Repository<Bodega>,
    @InjectRepository(Existencia)
    private readonly existenciasRepository: Repository<Existencia>,
    @InjectRepository(UsuarioBodega)
    private readonly asignacionesRepository: Repository<UsuarioBodega>,
    private readonly dataSource: DataSource,
  ) {}

  // Asegura una fila única antes del bloqueo. Si otra transacción la creó,
  // ON CONFLICT DO NOTHING espera su resultado sin lanzar un error de unicidad.
  private async bloquearOInicializarExistencia(
    administrador: EntityManager,
    productoId: string,
    bodegaId: string,
  ): Promise<Existencia> {
    const existencias = administrador.getRepository(Existencia);
    await existencias
      .createQueryBuilder()
      .insert()
      .into(Existencia)
      .values({ productoId, bodegaId, cantidad: 0 })
      .orIgnore()
      .execute();

    const existencia = await existencias.findOne({
      where: { productoId, bodegaId },
      lock: { mode: "pessimistic_write" },
    });
    if (!existencia) {
      throw new ConflictException("No se pudo asegurar el registro de existencias.");
    }
    return existencia;
  }

  async listar(
    filtros: FiltrarMovimientosDto,
  ): Promise<MovimientoPublico[]> {
    const movimientos = await this.aplicarFiltros(
      this.crearConsultaBase(),
      filtros,
    )
      .orderBy("movimiento.createdAt", "DESC")
      .getMany();

    return movimientos.map((movimiento) => this.convertirAPublico(movimiento));
  }

  async listarMios(
    usuario: UsuarioAutenticado,
  ): Promise<MovimientoPublico[]> {
    if (usuario.rol === RolUsuario.ADMINISTRADOR) {
      return this.listar({});
    }

    const bodegaIds = await this.obtenerBodegasAccesoMovimiento(usuario);

    if (bodegaIds.length === 0) {
      return [];
    }

    const movimientos = await this.crearConsultaBase()
      .where(
        `(movimiento.bodegaOrigenId IN (:...bodegaIds) OR movimiento.bodegaDestinoId IN (:...bodegaIds))`,
        { bodegaIds },
      )
      .orderBy("movimiento.createdAt", "DESC")
      .getMany();

    return movimientos.map((movimiento) => this.convertirAPublico(movimiento));
  }

  async registrarEntrada(
    dto: RegistrarEntradaDto,
    usuario: UsuarioAutenticado,
  ): Promise<MovimientoPublico> {
    const producto = await this.obtenerProducto(dto.productoId);
    const destino = await this.obtenerBodega(dto.bodegaDestinoId);

    this.validarProductoActivo(producto);
    this.validarBodegaActiva(destino);

    if (
      destino.tipo !== TipoBodega.INVENTARIO_GENERAL ||
      destino.nombre !== "Inventario General"
    ) {
      throw new ConflictException(
        "Las entradas externas solo pueden registrarse en Inventario General.",
      );
    }

    const movimientoId = await this.dataSource.transaction(
      async (administrador) => {
        await validarCantidadUnidad(administrador, producto.unidad, dto.cantidad);
        const existencias = administrador.getRepository(Existencia);
        const movimientos = administrador.getRepository(Movimiento);

        const existencia = await this.bloquearOInicializarExistencia(
          administrador,
          dto.productoId,
          destino.id,
        );

        const anterior = existencia.cantidad;

        existencia.cantidad = redondearCantidad(existencia.cantidad + (dto.cantidad));
        await existencias.save(existencia);

        const movimiento = movimientos.create({
          tipo: TipoMovimiento.ENTRADA,
          productoId: dto.productoId,
          bodegaOrigenId: null,
          bodegaDestinoId: destino.id,
          usuarioId: usuario.id,
          cantidad: dto.cantidad,
          cantidadAnterior: anterior,
          cantidadNueva: existencia.cantidad,
          observacion: this.normalizarObservacion(dto.observacion),
        });

        const guardado = await movimientos.save(movimiento);
        if (destino.tipo === TipoBodega.INVENTARIO_GENERAL) {
          await evaluarAlertaStockInventarioGeneral(administrador, dto.productoId);
        }
        return guardado.id;
      },
    );

    return this.buscarPorId(movimientoId);
  }

  async registrarTransferencia(
    dto: RegistrarTransferenciaDto,
    usuario: UsuarioAutenticado,
  ): Promise<MovimientoPublico> {
    if (dto.bodegaOrigenId === dto.bodegaDestinoId) {
      throw new ConflictException(
        "La bodega de origen y destino no pueden ser la misma.",
      );
    }

    const producto = await this.obtenerProducto(dto.productoId);
    const origen = await this.obtenerBodega(dto.bodegaOrigenId);
    const destinoSolicitado = await this.obtenerBodega(dto.bodegaDestinoId);
    const destino = await this.resolverDestinoTransferencia(
      usuario,
      origen,
      destinoSolicitado,
    );

    this.validarProductoActivo(producto);
    this.validarBodegaActiva(origen);
    this.validarBodegaActiva(destino);
    this.validarRutaTransferencia(origen, destino);
    await this.validarPermisoMovimiento(
      usuario,
      origen.id,
      destino.id,
    );

    const movimientoId = await this.dataSource.transaction(
      async (administrador) => {
        const productoBloqueado = await administrador.getRepository(Producto).findOneOrFail({
          where: { id: dto.productoId },
          lock: { mode: "pessimistic_read" },
        });
        this.validarProductoActivo(productoBloqueado);
        if (origen.tipo === TipoBodega.INVENTARIO_GENERAL) {
          await exigirBienSinPrestamo(administrador, productoBloqueado.id);
        }
        await validarCantidadUnidad(administrador, productoBloqueado.unidad, dto.cantidad);
        const existencias = administrador.getRepository(Existencia);
        const movimientos = administrador.getRepository(Movimiento);

        const existenciaOrigen = await existencias.findOne({
          where: {
            productoId: dto.productoId,
            bodegaId: dto.bodegaOrigenId,
          },
          lock: {
            mode: "pessimistic_write",
          },
        });

        if (!existenciaOrigen) {
          throw new ConflictException(
            "El producto no tiene existencias en la bodega de origen.",
          );
        }

        if (existenciaOrigen.cantidad < dto.cantidad) {
          throw new ConflictException(
            "La bodega de origen no tiene stock suficiente.",
          );
        }

        const existenciaDestino = await this.bloquearOInicializarExistencia(
          administrador,
          dto.productoId,
          destino.id,
        );

        existenciaOrigen.cantidad = redondearCantidad(existenciaOrigen.cantidad - (dto.cantidad));
        existenciaDestino.cantidad = redondearCantidad(existenciaDestino.cantidad + (dto.cantidad));

        await existencias.save([
          existenciaOrigen,
          existenciaDestino,
        ]);

        const movimiento = movimientos.create({
          tipo: TipoMovimiento.TRANSFERENCIA,
          productoId: dto.productoId,
          bodegaOrigenId: dto.bodegaOrigenId,
          bodegaDestinoId: destino.id,
          usuarioId: usuario.id,
          cantidad: dto.cantidad,
          cantidadAnterior: null,
          cantidadNueva: null,
          observacion: this.normalizarObservacion(dto.observacion),
        });

        const guardado = await movimientos.save(movimiento);
        if (usuario.rol === RolUsuario.ADMINISTRADOR && destino.tipo === TipoBodega.STOCK_SUPERVISOR && destino.supervisorId) {
          await registrarAvisoDeAbastecimiento(administrador, destino.supervisorId);
        }
        if (
          origen.tipo === TipoBodega.INVENTARIO_GENERAL ||
          destino.tipo === TipoBodega.INVENTARIO_GENERAL
        ) {
          await evaluarAlertaStockInventarioGeneral(administrador, dto.productoId);
        }
        return guardado.id;
      },
    );

    return this.buscarPorId(movimientoId);
  }

  async distribuirStockSupervisor(
    dto: DistribuirStockSupervisorDto,
    usuario: UsuarioAutenticado,
  ): Promise<void> {
    if (usuario.rol !== RolUsuario.SUPERVISOR) {
      throw new ForbiddenException(
        "Solo los Supervisores pueden distribuir productos desde su stock.",
      );
    }

    const producto = await this.obtenerProducto(dto.productoId);
    const stock = await this.obtenerBodega(dto.bodegaStockId);

    this.validarProductoActivo(producto);
    this.validarBodegaActiva(stock);
    this.validarStockSupervisorPropio(stock, usuario);

    const destinosIds = Array.from(new Set(dto.bodegaDestinoIds));

    if (destinosIds.length === 0) {
      throw new ConflictException(
        "Debes seleccionar al menos una bodega destino.",
      );
    }

    if (Math.round(dto.cantidadTotal * 1000) % destinosIds.length !== 0) {
      throw new ConflictException(
        `La cantidad ${dto.cantidadTotal} no se puede repartir en partes iguales entre ${destinosIds.length} bodegas.`,
      );
    }

    const cantidadPorDestino = dto.cantidadTotal / destinosIds.length;
    const destinosPermitidos = await this.obtenerDestinosPermitidosStock(stock);
    const permitidosPorId = new Map(
      destinosPermitidos.map((destino) => [destino.id, destino]),
    );

    const destinos = destinosIds.map((destinoId) => {
      const destino = permitidosPorId.get(destinoId);

      if (!destino) {
        throw new ForbiddenException(
          "Una de las bodegas seleccionadas no pertenece al área de este stock.",
        );
      }

      return destino;
    });

    await this.dataSource.transaction(
      async (administrador) => {
        await validarCantidadUnidad(administrador, producto.unidad, cantidadPorDestino);
        const existencias = administrador.getRepository(Existencia);

        const existenciaOrigen = await existencias.findOne({
          where: {
            productoId: dto.productoId,
            bodegaId: stock.id,
          },
          lock: {
            mode: "pessimistic_write",
          },
        });

        if (!existenciaOrigen || existenciaOrigen.cantidad < dto.cantidadTotal) {
          throw new ConflictException(
            "No tienes stock suficiente para realizar esta asignación.",
          );
        }

        existenciaOrigen.cantidad = redondearCantidad(existenciaOrigen.cantidad - (dto.cantidadTotal));
        await existencias.save(existenciaOrigen);

        const movimientos = administrador.getRepository(Movimiento);

        for (const destino of destinos) {
          const existenciaDestino = await this.bloquearOInicializarExistencia(
            administrador,
            dto.productoId,
            destino.id,
          );

          existenciaDestino.cantidad = redondearCantidad(existenciaDestino.cantidad + (cantidadPorDestino));
          await existencias.save(existenciaDestino);

          await movimientos.save(
            movimientos.create({
              tipo: TipoMovimiento.TRANSFERENCIA,
              productoId: dto.productoId,
              bodegaOrigenId: stock.id,
              bodegaDestinoId: destino.id,
              usuarioId: usuario.id,
              cantidad: cantidadPorDestino,
              cantidadAnterior: null,
              cantidadNueva: null,
              observacion: this.normalizarObservacion(dto.observacion),
            }),
          );
        }
      },
    );
  }

  async devolverStockSupervisor(
    dto: DevolverStockSupervisorDto,
    usuario: UsuarioAutenticado,
  ): Promise<MovimientoPublico> {
    if (usuario.rol !== RolUsuario.SUPERVISOR) {
      throw new ForbiddenException(
        "Solo los Supervisores pueden devolver productos desde su stock.",
      );
    }

    const producto = await this.obtenerProducto(dto.productoId);
    const stock = await this.obtenerBodega(dto.bodegaStockId);

    this.validarProductoActivo(producto);
    this.validarBodegaActiva(stock);
    this.validarStockSupervisorPropio(stock, usuario);

    const inventarioGeneral = await this.bodegasRepository.findOne({
      where: {
        tipo: TipoBodega.INVENTARIO_GENERAL,
        nombre: "Inventario General",
        estado: EstadoBodega.ACTIVA,
      },
    });

    if (!inventarioGeneral) {
      throw new ConflictException(
        "No se encontró el Inventario General activo.",
      );
    }

    const movimientoId = await this.dataSource.transaction(
      async (administrador) => {
        await validarCantidadUnidad(administrador, producto.unidad, dto.cantidad);
        const existencias = administrador.getRepository(Existencia);
        const movimientos = administrador.getRepository(Movimiento);

        const existenciaOrigen = await existencias.findOne({
          where: {
            productoId: dto.productoId,
            bodegaId: stock.id,
          },
          lock: {
            mode: "pessimistic_write",
          },
        });

        if (!existenciaOrigen || existenciaOrigen.cantidad < dto.cantidad) {
          throw new ConflictException(
            "No tienes stock suficiente para realizar esta devolución.",
          );
        }

        const existenciaDestino = await this.bloquearOInicializarExistencia(
          administrador,
          dto.productoId,
          inventarioGeneral.id,
        );

        existenciaOrigen.cantidad = redondearCantidad(existenciaOrigen.cantidad - (dto.cantidad));
        existenciaDestino.cantidad = redondearCantidad(existenciaDestino.cantidad + (dto.cantidad));

        await existencias.save([existenciaOrigen, existenciaDestino]);

        const movimiento = movimientos.create({
          tipo: TipoMovimiento.DEVOLUCION,
          productoId: dto.productoId,
          bodegaOrigenId: stock.id,
          bodegaDestinoId: inventarioGeneral.id,
          usuarioId: usuario.id,
          cantidad: dto.cantidad,
          cantidadAnterior: null,
          cantidadNueva: null,
          observacion: this.normalizarObservacion(dto.observacion),
        });

        const guardado = await movimientos.save(movimiento);
        await evaluarAlertaStockInventarioGeneral(administrador, dto.productoId);
        return guardado.id;
      },
    );

    return this.buscarPorId(movimientoId);
  }

  /**
   * Descuento operativo por uso de consumibles. No crea un Movimiento ni da de baja
   * al producto maestro. Solo afecta las existencias de la ubicación autorizada.
   */
  async registrarConsumo(
    dto: RegistrarConsumoDto,
    usuario: UsuarioAutenticado,
  ): Promise<void> {
    if (usuario.rol !== RolUsuario.SUPERVISOR && usuario.rol !== RolUsuario.RESPONSABLE) {
      throw new ForbiddenException("Solo el Supervisor o el Responsable pueden registrar consumos.");
    }

    await this.dataSource.transaction(async (administrador) => {
      const existencias = administrador.getRepository(Existencia);
      const existencia = await existencias.findOne({
        where: { id: dto.existenciaId },
        lock: { mode: "pessimistic_write" },
      });
      if (!existencia) {
        throw new NotFoundException("No se encontró la existencia seleccionada.");
      }
      const [producto, bodega] = await Promise.all([
        administrador.getRepository(Producto).findOne({ where: { id: existencia.productoId } }),
        administrador.getRepository(Bodega).findOne({ where: { id: existencia.bodegaId } }),
      ]);
      if (!producto || !bodega) {
        throw new NotFoundException("El consumible o su ubicación ya no están disponibles.");
      }
      await validarCantidadUnidad(administrador, producto.unidad, dto.cantidad);
      this.validarProductoActivo(producto);
      this.validarBodegaActiva(bodega);
      if (producto.tipoProducto !== TipoProducto.CONSUMIBLE) {
        throw new ConflictException("Esta acción solo se permite para consumibles.");
      }
      if (bodega.tipo !== TipoBodega.PRINCIPAL && bodega.tipo !== TipoBodega.SUCURSAL) {
        throw new ForbiddenException("Solo se pueden usar consumibles de bodegas o sucursales finales.");
      }
      await this.validarAccesoBodegaOperativa(administrador, bodega, usuario);
      if (existencia.cantidad < dto.cantidad) {
        throw new ConflictException(`Stock insuficiente. Solo hay ${existencia.cantidad} unidades disponibles.`);
      }
      existencia.cantidad = redondearCantidad(existencia.cantidad - (dto.cantidad));
      await existencias.save(existencia);
    });
  }

  /** Comprobación compartida por el consumo y la devolución desde bodegas finales. */
  private async validarAccesoBodegaOperativa(
    administrador: EntityManager,
    bodega: Bodega,
    usuario: UsuarioAutenticado,
  ): Promise<void> {
    if (usuario.rol !== RolUsuario.SUPERVISOR && usuario.rol !== RolUsuario.RESPONSABLE) {
      throw new ForbiddenException("No tienes autorización para operar este inventario.");
    }
    const asignaciones = await administrador.getRepository(UsuarioBodega).find({
      where: { usuarioId: usuario.id },
      select: { bodegaId: true },
    });
    const idsAsignados = new Set(asignaciones.map((asignacion) => asignacion.bodegaId));
    const directo = idsAsignados.has(bodega.id);
    const sucursalSupervisada = usuario.rol === RolUsuario.SUPERVISOR &&
      bodega.tipo === TipoBodega.SUCURSAL &&
      Boolean(bodega.bodegaPadreId && idsAsignados.has(bodega.bodegaPadreId));
    if (!directo && !sucursalSupervisada) {
      throw new ForbiddenException("No tienes autorización para operar en este inventario.");
    }
    if (usuario.rol === RolUsuario.RESPONSABLE) {
      const permitida = bodega.tipo === TipoBodega.SUCURSAL ||
        (bodega.tipo === TipoBodega.PRINCIPAL &&
          (bodega.nombre === "Bodega Limpieza" || bodega.nombre === "Bodega Oficina"));
      if (!permitida) {
        throw new ForbiddenException("El Responsable solo puede operar en las ubicaciones asignadas.");
      }
    }
  }

  /** Devolución desde una bodega final o sucursal hacia Inventario General. */
  async devolverDesdeBodega(
    dto: DevolverDesdeBodegaDto,
    usuario: UsuarioAutenticado,
  ): Promise<MovimientoPublico> {
    if (usuario.rol !== RolUsuario.SUPERVISOR) {
      throw new ForbiddenException("Solo el Supervisor puede devolver desde bodegas y sucursales.");
    }
    const movimientoId = await this.dataSource.transaction(async (administrador) => {
      const existencias = administrador.getRepository(Existencia);
      const origenExistencia = await existencias.findOne({
        where: { id: dto.existenciaId },
        lock: { mode: "pessimistic_write" },
      });
      if (!origenExistencia) throw new NotFoundException("No se encontró el bien seleccionado.");
      const [producto, origen] = await Promise.all([
        administrador.getRepository(Producto).findOne({ where: { id: origenExistencia.productoId } }),
        administrador.getRepository(Bodega).findOne({ where: { id: origenExistencia.bodegaId } }),
      ]);
      if (!producto || !origen) throw new NotFoundException("El bien o su bodega no están disponibles.");
      await validarCantidadUnidad(administrador, producto.unidad, dto.cantidad);
      this.validarProductoActivo(producto);
      this.validarBodegaActiva(origen);
      if (origen.tipo !== TipoBodega.PRINCIPAL && origen.tipo !== TipoBodega.SUCURSAL) {
        throw new ForbiddenException("La devolución debe originarse en una bodega o sucursal final.");
      }
      await this.validarAccesoBodegaOperativa(administrador, origen, usuario);
      if (origenExistencia.cantidad < dto.cantidad) {
        throw new ConflictException(`Stock insuficiente. Solo hay ${origenExistencia.cantidad} unidades disponibles.`);
      }
      const general = await administrador.getRepository(Bodega).findOne({
        where: { tipo: TipoBodega.INVENTARIO_GENERAL, nombre: "Inventario General", estado: EstadoBodega.ACTIVA },
      });
      if (!general) throw new ConflictException("No se encontró el Inventario General activo.");
      const destino = await this.bloquearOInicializarExistencia(administrador, producto.id, general.id);
      origenExistencia.cantidad = redondearCantidad(origenExistencia.cantidad - (dto.cantidad));
      destino.cantidad = redondearCantidad(destino.cantidad + (dto.cantidad));
      await existencias.save([origenExistencia, destino]);
      const movimientos = administrador.getRepository(Movimiento);
      const movimiento = await movimientos.save(movimientos.create({
        tipo: TipoMovimiento.DEVOLUCION,
        productoId: producto.id,
        bodegaOrigenId: origen.id,
        bodegaDestinoId: general.id,
        usuarioId: usuario.id,
        cantidad: dto.cantidad,
        cantidadAnterior: null,
        cantidadNueva: null,
        observacion: this.normalizarObservacion(dto.observacion),
      }));
      await evaluarAlertaStockInventarioGeneral(administrador, producto.id);
      return movimiento.id;
    });
    return this.buscarPorId(movimientoId);
  }

  async registrarSalida(
    dto: RegistrarSalidaDto,
    usuario: UsuarioAutenticado,
  ): Promise<MovimientoPublico> {
    const producto = await this.obtenerProducto(dto.productoId);
    const origen = await this.obtenerBodega(dto.bodegaOrigenId);

    this.validarProductoActivo(producto);
    this.validarBodegaActiva(origen);
    await this.validarPermisoMovimiento(
      usuario,
      origen.id,
      null,
    );

    const movimientoId = await this.dataSource.transaction(
      async (administrador) => {
        await validarCantidadUnidad(administrador, producto.unidad, dto.cantidad);
        const existencias = administrador.getRepository(Existencia);
        const movimientos = administrador.getRepository(Movimiento);

        const existencia = await existencias.findOne({
          where: {
            productoId: dto.productoId,
            bodegaId: dto.bodegaOrigenId,
          },
          lock: {
            mode: "pessimistic_write",
          },
        });

        if (!existencia) {
          throw new ConflictException(
            "El producto no tiene existencias en la bodega seleccionada.",
          );
        }

        if (existencia.cantidad < dto.cantidad) {
          throw new ConflictException(
            "La bodega no tiene stock suficiente para registrar la salida.",
          );
        }

        const anterior = existencia.cantidad;
        existencia.cantidad = redondearCantidad(existencia.cantidad - (dto.cantidad));
        await existencias.save(existencia);

        const movimiento = movimientos.create({
          tipo: TipoMovimiento.SALIDA,
          productoId: dto.productoId,
          bodegaOrigenId: dto.bodegaOrigenId,
          bodegaDestinoId: null,
          usuarioId: usuario.id,
          cantidad: dto.cantidad,
          cantidadAnterior: anterior,
          cantidadNueva: existencia.cantidad,
          observacion: this.normalizarObservacion(dto.observacion),
        });

        const guardado = await movimientos.save(movimiento);
        if (origen.tipo === TipoBodega.INVENTARIO_GENERAL) {
          await evaluarAlertaStockInventarioGeneral(administrador, dto.productoId);
        }
        return guardado.id;
      },
    );

    return this.buscarPorId(movimientoId);
  }

  async registrarAjuste(
    dto: RegistrarAjusteDto,
    usuario: UsuarioAutenticado,
  ): Promise<MovimientoPublico> {
    const producto = await this.obtenerProducto(dto.productoId);
    const bodega = await this.obtenerBodega(dto.bodegaId);

    this.validarProductoActivo(producto);
    this.validarBodegaActiva(bodega);

    const movimientoId = await this.dataSource.transaction(
      async (administrador) => {
        await validarCantidadUnidad(administrador, producto.unidad, dto.cantidadNueva);
        const existencias = administrador.getRepository(Existencia);
        const movimientos = administrador.getRepository(Movimiento);

        const existencia = await this.bloquearOInicializarExistencia(
          administrador,
          dto.productoId,
          dto.bodegaId,
        );

        const anterior = existencia.cantidad;

        existencia.cantidad = dto.cantidadNueva;
        await existencias.save(existencia);

        const movimiento = movimientos.create({
          tipo: TipoMovimiento.AJUSTE,
          productoId: dto.productoId,
          bodegaOrigenId: dto.bodegaId,
          bodegaDestinoId: dto.bodegaId,
          usuarioId: usuario.id,
          cantidad: redondearCantidad(Math.abs(dto.cantidadNueva - anterior)),
          cantidadAnterior: anterior,
          cantidadNueva: dto.cantidadNueva,
          observacion: dto.observacion.trim(),
        });

        const guardado = await movimientos.save(movimiento);
        if (bodega.tipo === TipoBodega.INVENTARIO_GENERAL) {
          await evaluarAlertaStockInventarioGeneral(administrador, dto.productoId);
        }
        return guardado.id;
      },
    );

    return this.buscarPorId(movimientoId);
  }

  async buscarPorId(id: string): Promise<MovimientoPublico> {
    const movimiento = await this.crearConsultaBase()
      .where("movimiento.id = :id", { id })
      .getOne();

    if (!movimiento) {
      throw new NotFoundException(
        "El movimiento solicitado no existe.",
      );
    }

    return this.convertirAPublico(movimiento);
  }

  private crearConsultaBase(): SelectQueryBuilder<Movimiento> {
    return this.movimientosRepository
      .createQueryBuilder("movimiento")
      .leftJoinAndSelect("movimiento.producto", "producto")
      .leftJoinAndSelect(
        "movimiento.bodegaOrigen",
        "bodegaOrigen",
      )
      .leftJoinAndSelect(
        "bodegaOrigen.bodegaPadre",
        "bodegaOrigenPadre",
      )
      .leftJoinAndSelect(
        "movimiento.bodegaDestino",
        "bodegaDestino",
      )
      .leftJoinAndSelect(
        "bodegaDestino.bodegaPadre",
        "bodegaDestinoPadre",
      )
      .leftJoinAndSelect("movimiento.usuario", "usuario");
  }

  private aplicarFiltros(
    consulta: SelectQueryBuilder<Movimiento>,
    filtros: FiltrarMovimientosDto,
  ): SelectQueryBuilder<Movimiento> {
    if (filtros.tipo) {
      consulta.andWhere("movimiento.tipo = :tipo", {
        tipo: filtros.tipo,
      });
    }

    if (filtros.productoId) {
      consulta.andWhere("movimiento.productoId = :productoId", {
        productoId: filtros.productoId,
      });
    }

    if (filtros.bodegaId) {
      consulta.andWhere(
        `(movimiento.bodegaOrigenId = :bodegaId OR movimiento.bodegaDestinoId = :bodegaId)`,
        { bodegaId: filtros.bodegaId },
      );
    }

    if (filtros.buscar?.trim()) {
      const buscar = `%${filtros.buscar.trim().toLowerCase()}%`;

      consulta.andWhere(
        `(LOWER(producto.codigo) LIKE :buscar OR LOWER(producto.nombre) LIKE :buscar OR LOWER(usuario.nombre) LIKE :buscar OR LOWER(COALESCE(movimiento.observacion, '')) LIKE :buscar)`,
        { buscar },
      );
    }

    return consulta;
  }

  private async obtenerProducto(id: string): Promise<Producto> {
    const producto = await this.productosRepository.findOne({
      where: { id },
    });

    if (!producto) {
      throw new NotFoundException(
        "El producto seleccionado no existe.",
      );
    }

    return producto;
  }

  private async obtenerBodega(id: string): Promise<Bodega> {
    const bodega = await this.bodegasRepository.findOne({
      where: { id },
    });

    if (!bodega) {
      throw new NotFoundException(
        "La bodega seleccionada no existe.",
      );
    }

    return bodega;
  }

  private validarProductoActivo(producto: Producto): void {
    if (
      producto.estado !== EstadoProducto.ACTIVO ||
      producto.estadoBien === EstadoBienProducto.BAJA
    ) {
      throw new ConflictException(
        "No se pueden registrar movimientos para un producto inactivo o dado de baja.",
      );
    }
  }

  private validarBodegaActiva(bodega: Bodega): void {
    if (bodega.estado !== EstadoBodega.ACTIVA) {
      throw new ConflictException(
        `La bodega "${bodega.nombre}" está inactiva.`,
      );
    }
  }

  private validarRutaTransferencia(
    origen: Bodega,
    destino: Bodega,
  ): void {
    const desdeInventarioGeneral =
      origen.tipo === TipoBodega.INVENTARIO_GENERAL &&
      destino.tipo === TipoBodega.STOCK_SUPERVISOR;

    const desdeStockSupervisor =
      origen.tipo === TipoBodega.STOCK_SUPERVISOR &&
      (destino.id === origen.bodegaPadreId ||
        destino.bodegaPadreId === origen.bodegaPadreId);

    if (!desdeInventarioGeneral && !desdeStockSupervisor) {
      throw new ConflictException(
        "La transferencia no respeta la jerarquía permitida de bodegas.",
      );
    }
  }

  private async resolverDestinoTransferencia(
    usuario: UsuarioAutenticado,
    origen: Bodega,
    destinoSolicitado: Bodega,
  ): Promise<Bodega> {
    if (
      usuario.rol !== RolUsuario.ADMINISTRADOR ||
      origen.tipo !== TipoBodega.INVENTARIO_GENERAL
    ) {
      return destinoSolicitado;
    }

    let bodegaPrincipal = destinoSolicitado;

    if (destinoSolicitado.tipo === TipoBodega.SUCURSAL) {
      if (!destinoSolicitado.bodegaPadreId) {
        throw new ConflictException(
          "La sucursal seleccionada no tiene una bodega principal asociada.",
        );
      }

      bodegaPrincipal = await this.obtenerBodega(
        destinoSolicitado.bodegaPadreId,
      );
    }

    if (bodegaPrincipal.tipo !== TipoBodega.PRINCIPAL) {
      throw new ConflictException(
        "El Administrador solo puede asignar productos a una bodega principal o a una sucursal asociada.",
      );
    }

    const asignacionesSupervisor =
      await this.asignacionesRepository.find({
        where: {
          bodegaId: bodegaPrincipal.id,
          tipoAsignacion: TipoAsignacion.SUPERVISOR,
        },
        relations: {
          usuario: true,
        },
      });

    const supervisoresActivos = asignacionesSupervisor.filter(
      (asignacion) =>
        asignacion.usuario.rol === RolUsuario.SUPERVISOR &&
        asignacion.usuario.estado === EstadoUsuario.ACTIVO,
    );

    if (supervisoresActivos.length === 0) {
      throw new ConflictException(
        `No existe un Supervisor activo asignado a "${bodegaPrincipal.nombre}".`,
      );
    }

    if (supervisoresActivos.length > 1) {
      throw new ConflictException(
        `La bodega "${bodegaPrincipal.nombre}" tiene más de un Supervisor activo. Corrige las asignaciones antes de entregar productos.`,
      );
    }

    const supervisor = supervisoresActivos[0].usuario;

    const stockSupervisor = await this.bodegasRepository.findOne({
      where: {
        tipo: TipoBodega.STOCK_SUPERVISOR,
        supervisorId: supervisor.id,
        bodegaPadreId: bodegaPrincipal.id,
        estado: EstadoBodega.ACTIVA,
      },
      relations: {
        bodegaPadre: true,
      },
    });

    if (!stockSupervisor) {
      throw new ConflictException(
        `No se encontró el stock interno del Supervisor de "${bodegaPrincipal.nombre}".`,
      );
    }

    return stockSupervisor;
  }

  private async validarPermisoMovimiento(
    usuario: UsuarioAutenticado,
    bodegaOrigenId: string,
    bodegaDestinoId: string | null,
  ): Promise<void> {
    if (usuario.rol === RolUsuario.ADMINISTRADOR) {
      return;
    }

    if (usuario.rol !== RolUsuario.SUPERVISOR) {
      throw new ForbiddenException(
        "Solo Administradores y Supervisores pueden registrar movimientos.",
      );
    }

    const asignaciones = await this.asignacionesRepository.find({
      where: {
        usuarioId: usuario.id,
      },
    });

    const asignadas = new Set(
      asignaciones.map((asignacion) => asignacion.bodegaId),
    );

    if (!asignadas.has(bodegaOrigenId)) {
      throw new ForbiddenException(
        "No tienes autorización sobre la bodega de origen.",
      );
    }

    if (bodegaDestinoId) {
      const [origen, destino] = await Promise.all([
        this.obtenerBodega(bodegaOrigenId),
        this.obtenerBodega(bodegaDestinoId),
      ]);

      const permitidoPorJerarquia =
        asignadas.has(bodegaDestinoId) ||
        destino.bodegaPadreId === bodegaOrigenId ||
        (origen.tipo === TipoBodega.STOCK_SUPERVISOR &&
          (destino.id === origen.bodegaPadreId ||
            destino.bodegaPadreId === origen.bodegaPadreId));

      if (!permitidoPorJerarquia) {
        throw new ForbiddenException(
          "No tienes autorización sobre la bodega de destino.",
        );
      }
    }
  }

  private async obtenerBodegasAsignadas(
    usuarioId: string,
  ): Promise<string[]> {
    const [asignaciones, stocksSupervisor] = await Promise.all([
      this.asignacionesRepository.find({
        where: {
          usuarioId,
        },
        select: {
          bodegaId: true,
        },
      }),
      this.bodegasRepository.find({
        where: {
          tipo: TipoBodega.STOCK_SUPERVISOR,
          supervisorId: usuarioId,
          estado: EstadoBodega.ACTIVA,
        },
        select: {
          id: true,
        },
      }),
    ]);

    return Array.from(
      new Set([
        ...asignaciones.map((asignacion) => asignacion.bodegaId),
        ...stocksSupervisor.map((stock) => stock.id),
      ]),
    );
  }


  private async obtenerBodegasAccesoMovimiento(
    usuario: UsuarioAutenticado,
  ): Promise<string[]> {
    const directasYStocks = await this.obtenerBodegasAsignadas(usuario.id);

    if (usuario.rol !== RolUsuario.SUPERVISOR) {
      return directasYStocks;
    }

    const asignacionesDirectas = await this.asignacionesRepository.find({
      where: { usuarioId: usuario.id },
      select: { bodegaId: true },
    });
    const principales = asignacionesDirectas.map(
      (asignacion) => asignacion.bodegaId,
    );

    const sucursales = principales.length
      ? await this.bodegasRepository.find({
          where: {
            bodegaPadreId: In(principales),
            tipo: TipoBodega.SUCURSAL,
            estado: EstadoBodega.ACTIVA,
          },
          select: { id: true },
        })
      : [];

    return Array.from(
      new Set([
        ...directasYStocks,
        ...sucursales.map((sucursal) => sucursal.id),
      ]),
    );
  }

  private validarStockSupervisorPropio(
    stock: Bodega,
    usuario: UsuarioAutenticado,
  ): void {
    if (
      stock.tipo !== TipoBodega.STOCK_SUPERVISOR ||
      stock.supervisorId !== usuario.id
    ) {
      throw new ForbiddenException(
        "El stock seleccionado no pertenece al Supervisor autenticado.",
      );
    }
  }

  private async obtenerDestinosPermitidosStock(
    stock: Bodega,
  ): Promise<Bodega[]> {
    if (!stock.bodegaPadreId) {
      throw new ConflictException(
        "El stock del Supervisor no tiene un área asociada.",
      );
    }

    const area = await this.obtenerBodega(stock.bodegaPadreId);
    this.validarBodegaActiva(area);

    const sucursales = await this.bodegasRepository.find({
      where: {
        bodegaPadreId: area.id,
        tipo: TipoBodega.SUCURSAL,
        estado: EstadoBodega.ACTIVA,
      },
      order: {
        nombre: "ASC",
      },
    });

    const tasty = sucursales.filter(({ nombre }) => /^Tasty [1-5]$/i.test(nombre));
    return area.nombre.includes("Gastronom") && tasty.length > 0 ? tasty : [area];
  }

  private normalizarObservacion(
    observacion?: string,
  ): string | null {
    const valor = observacion?.trim();
    return valor ? valor : null;
  }

  private obtenerNombreBodegaMovimiento(
    bodega: Bodega,
  ): string {
    if (bodega.tipo !== TipoBodega.STOCK_SUPERVISOR) {
      return bodega.nombre;
    }

    return bodega.bodegaPadre?.nombre ?? "Bodega asignada";
  }

  private convertirAPublico(
    movimiento: Movimiento,
  ): MovimientoPublico {
    return {
      id: movimiento.id,
      tipo: movimiento.tipo,
      cantidad: movimiento.cantidad,
      cantidadAnterior: movimiento.cantidadAnterior,
      cantidadNueva: movimiento.cantidadNueva,
      observacion: movimiento.observacion,
      createdAt: movimiento.createdAt,
      solicitudId: movimiento.solicitudId,
      solicitudDetalleId: movimiento.solicitudDetalleId,
      movimientoOriginalId: movimiento.movimientoOriginalId,
      modulo: movimiento.modulo,
      accion: movimiento.accion,
      registroId: movimiento.registroId,
      producto: movimiento.producto
        ? {
            id: movimiento.producto.id,
            codigo: movimiento.producto.codigo,
            nombre: movimiento.producto.nombre,
            marca: movimiento.producto.marca,
            unidad: movimiento.producto.unidad,
          }
        : null,
      bodegaOrigen: movimiento.bodegaOrigen
        ? {
            id: movimiento.bodegaOrigen.id,
            nombre: this.obtenerNombreBodegaMovimiento(movimiento.bodegaOrigen),
          }
        : null,
      bodegaDestino: movimiento.bodegaDestino
        ? {
            id: movimiento.bodegaDestino.id,
            nombre: this.obtenerNombreBodegaMovimiento(movimiento.bodegaDestino),
          }
        : null,
      usuario: {
        id: movimiento.usuario.id,
        nombre: movimiento.usuario.nombre,
        rol: movimiento.usuario.rol,
      },
    };
  }
}
