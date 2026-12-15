import { TipoBodega } from "../bodegas/enums/tipo-bodega.enum";
import type { EntityManager } from "typeorm";
import { redondearCantidad, validarCantidadUnidad } from "../../utilidades/cantidades";
import { normalizarNombre } from "../../utilidades/normalizar-nombre";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import type { UsuarioAutenticado } from "../auth/interfaces/usuario-autenticado.interface";
import {
  DataSource,
  Repository,
  SelectQueryBuilder,
} from "typeorm";

import { Categoria } from "../categorias/entities/categoria.entity";
import { Bodega } from "../bodegas/entities/bodega.entity";
import { EstadoBodega } from "../bodegas/enums/estado-bodega.enum";
import { EstadoCategoria } from "../categorias/enums/estado-categoria.enum";
import { Existencia } from "../inventario/entities/existencia.entity";
import { evaluarAlertaStockInventarioGeneral } from "../inventario/alertas-stock";
import { Movimiento } from "../movimientos/entities/movimiento.entity";
import { TipoMovimiento } from "../movimientos/enums/tipo-movimiento.enum";
import { RolUsuario } from "../usuarios/enums/rol-usuario.enum";
import { ActualizarProductoDto } from "./dto/actualizar-producto.dto";
import { CrearProductoDto } from "./dto/crear-producto.dto";
import { DarBajaProductoDto } from "./dto/dar-baja-producto.dto";
import { FiltrarProductosDto } from "./dto/filtrar-productos.dto";
import { Producto } from "./entities/producto.entity";
import { AtributoProducto } from "./enums/atributo-producto.enum";
import { EstadoBienProducto } from "./enums/estado-bien-producto.enum";
import { EstadoProducto } from "./enums/estado-producto.enum";
import { TipoProducto } from "./enums/tipo-producto.enum";

export interface ProductoPublico {
  id: string;
  codigo: string;
  nombre: string;
  descripcion: string | null;
  descripcionBien: string;
  categoriaId: string;
  categoria: {
    id: string;
    nombre: string;
    estado: EstadoCategoria;
  };
  tipoProducto: TipoProducto;
  atributo: AtributoProducto | null;
  empresa: AtributoProducto | null;
  serie: string;
  modelo: string;
  marca: string;
  material: string;
  color: string;
  dimensiones: string;
  estadoBien: EstadoBienProducto;
  ubicacion: string | null;
  custodioActual: string | null;
  procedencia: string | null;
  codigoUleam: string | null;
  unidad: string;
  observacion: string | null;
  fechaRegistro: string;
  cantidad: number;
  estado: EstadoProducto;
  stockMinimo: number | null;
  alertaStockActiva: boolean;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class ProductosService {
  constructor(
    @InjectRepository(Producto)
    private readonly productosRepository: Repository<Producto>,
    @InjectRepository(Categoria)
    private readonly categoriasRepository: Repository<Categoria>,
    @InjectRepository(Existencia)
    private readonly existenciasRepository: Repository<Existencia>,
    private readonly dataSource: DataSource,
  ) {}

  async listar(
    filtros: FiltrarProductosDto,
    usuario: UsuarioAutenticado,
  ): Promise<ProductoPublico[]> {
    const consulta = this.crearConsultaBase();
    const esAdmin = !usuario || usuario.rol === RolUsuario.ADMINISTRADOR;

    if (filtros.buscar?.trim()) {
      const buscar = `%${filtros.buscar.trim().toLowerCase()}%`;

      consulta.andWhere(
        `(LOWER(producto.codigo) LIKE :buscar
          OR LOWER(producto.nombre) LIKE :buscar
          OR LOWER(COALESCE(producto.descripcion, '')) LIKE :buscar
          OR LOWER(COALESCE(producto.codigoUleam, '')) LIKE :buscar
          OR LOWER(COALESCE(producto.serie, '')) LIKE :buscar
          OR LOWER(COALESCE(producto.modelo, '')) LIKE :buscar
          OR LOWER(COALESCE(producto.marca, '')) LIKE :buscar)`,
        { buscar },
      );
    }

    if (filtros.categoriaId) {
      consulta.andWhere(
        "producto.categoriaId = :categoriaId",
        {
          categoriaId: filtros.categoriaId,
        },
      );
    }

    if (filtros.tipoProducto) {
      consulta.andWhere(
        "producto.tipoProducto = :tipoProducto",
        {
          tipoProducto: filtros.tipoProducto,
        },
      );
    }

    if (usuario.rol !== RolUsuario.ADMINISTRADOR) {
      consulta
        .andWhere("producto.estado = :visible", { visible: EstadoProducto.ACTIVO })
        .andWhere("producto.estadoBien <> :baja", { baja: EstadoBienProducto.BAJA });
    }

    if (filtros.estado) {
      consulta.andWhere("producto.estado = :estado", {
        estado: filtros.estado,
      });
    }

    const productos = await consulta
      .orderBy("producto.nombre", "ASC")
      .addOrderBy("producto.codigo", "ASC")
      .getMany();

    return Promise.all(
      productos.map((producto) =>
        this.convertirAPublico(producto),
      ),
    );
  }

  async listarActivos(): Promise<ProductoPublico[]> {
    const productos = await this.crearConsultaBase()
      .where("producto.estado = :estado", {
        estado: EstadoProducto.ACTIVO,
      })
      .andWhere("producto.estadoBien <> :estadoBien", {
        estadoBien: EstadoBienProducto.BAJA,
      })
      .orderBy("producto.nombre", "ASC")
      .getMany();

    return Promise.all(
      productos.map((producto) =>
        this.convertirAPublico(producto),
      ),
    );
  }

  async buscarPorId(id: string, usuario?: UsuarioAutenticado): Promise<ProductoPublico> {
    const producto = await this.obtenerPorId(id);
    if (usuario && usuario.rol !== RolUsuario.ADMINISTRADOR &&
        (producto.estado !== EstadoProducto.ACTIVO || producto.estadoBien === EstadoBienProducto.BAJA)) {
      throw new NotFoundException("El producto solicitado no existe.");
    }
    return this.convertirAPublico(producto);
  }

  async crear(
    dto: CrearProductoDto,
    actor: UsuarioAutenticado,
  ): Promise<ProductoPublico> {
    await this.validarCategoriaActiva(dto.categoriaId);

    const nombre = this.obtenerNombrePrincipal(
      dto.nombre,
      dto.descripcion,
    );

    const tipoProducto = dto.tipoProducto;
    const atributo = this.validarYNormalizarAtributo(
      tipoProducto,
      dto.empresa ?? dto.atributo ?? null,
    );

    const producto = this.productosRepository.create({
      codigo: this.normalizarCodigo(dto.codigo),
      nombre,
      descripcion: dto.nombre
        ? this.normalizarTextoOpcional(dto.descripcion)
        : null,
      categoriaId: dto.categoriaId,
      tipoProducto,
      atributo,
      estado: dto.estado ?? EstadoProducto.ACTIVO,
      serie: this.normalizarTexto(dto.serie, "S/N"),
      modelo: this.normalizarTexto(dto.modelo, "No aplica"),
      marca: this.normalizarTexto(dto.marca, "S/M"),
      material: this.normalizarTexto(dto.material, "No especifica"),
      color: this.normalizarTexto(dto.color, "No especifica"),
      dimensiones: this.normalizarTexto(
        dto.dimensiones,
        "No especifica",
      ),
      estadoBien: dto.estadoBien ?? EstadoBienProducto.BUENO,
      ubicacion: this.normalizarTextoOpcional(dto.ubicacion),
      custodioActual: this.normalizarTextoOpcional(
        dto.custodioActual,
      ),
      procedencia: this.normalizarTextoOpcional(dto.procedencia),
      codigoUleam: this.normalizarCodigo(dto.codigoUleam, "ULEAM"),
      unidad: this.normalizarTexto(dto.unidad, "Unidad"),
      observacion: this.normalizarTextoOpcional(dto.observacion),
      fechaRegistro:
        dto.fechaRegistro ?? this.obtenerFechaActualISO(),
      stockMinimo:
        dto.stockMinimo === undefined || dto.stockMinimo === null
          ? null
          : redondearCantidad(dto.stockMinimo),
      alertaStockActiva: false,
    });

    const cantidadInicial = dto.cantidad ?? (tipoProducto === TipoProducto.NO_CONSUMIBLE ? 1 : 0);
    if (tipoProducto === TipoProducto.NO_CONSUMIBLE && cantidadInicial !== 1) {
      throw new BadRequestException("Un bien no consumible debe registrarse con una sola unidad.");
    }

    const productoId = await this.dataSource.transaction(
      async (administrador) => {
        const productos = administrador.getRepository(Producto);
        const bodegas = administrador.getRepository(Bodega);
        const existencias = administrador.getRepository(Existencia);
        const movimientos = administrador.getRepository(Movimiento);

        await validarCantidadUnidad(administrador, producto.unidad, cantidadInicial);
        if (producto.stockMinimo !== null) {
          await validarCantidadUnidad(administrador, producto.unidad, producto.stockMinimo);
        }
        const guardado = await productos.save(producto);

        if (cantidadInicial > 0 || producto.stockMinimo !== null || producto.estado === EstadoProducto.INACTIVO) {
          const inventarioGeneral = await bodegas.findOne({
            where: {
              nombre: "Inventario General",
            },
          });

          if (!inventarioGeneral) {
            throw new NotFoundException(
              "No se encontró la bodega Inventario General para registrar la cantidad inicial.",
            );
          }

          if (inventarioGeneral.estado !== EstadoBodega.ACTIVA) {
            throw new ConflictException(
              "Inventario General está inactivo y no puede recibir productos.",
            );
          }

          const existencia = existencias.create({
            productoId: guardado.id,
            bodegaId: inventarioGeneral.id,
            cantidad: cantidadInicial,
          });

          await existencias.save(existencia);

          if (cantidadInicial > 0) {
            await movimientos.save(
              movimientos.create({
                tipo: TipoMovimiento.ENTRADA,
                productoId: guardado.id,
                bodegaOrigenId: null,
                bodegaDestinoId: inventarioGeneral.id,
                usuarioId: actor.id,
                solicitudId: null,
                solicitudDetalleId: null,
                movimientoOriginalId: null,
                cantidad: cantidadInicial,
                cantidadAnterior: 0,
                cantidadNueva: cantidadInicial,
                observacion: `Registro inicial del producto ${guardado.nombre}.`,
                modulo: "productos",
                accion: "entrada_inicial",
                registroId: guardado.id,
              }),
            );
          }
        }

        await evaluarAlertaStockInventarioGeneral(administrador, guardado.id);

        return guardado.id;
      },
    );

    return this.buscarPorId(productoId);
  }

  async actualizar(
    id: string,
    dto: ActualizarProductoDto,
    actor: UsuarioAutenticado,
  ): Promise<ProductoPublico> {
    const productoId = await this.dataSource.transaction(async (administrador) => {
      const productos = administrador.getRepository(Producto);
      const existencias = administrador.getRepository(Existencia);
      const movimientos = administrador.getRepository(Movimiento);
      const producto = await productos.createQueryBuilder("producto")
        .setLock("pessimistic_write")
        .where("producto.id = :id", { id })
        .getOne();
      if (!producto) {
        throw new NotFoundException("El producto solicitado no existe.");
      }

      this.validarProductoEditable(producto);
      if (producto.estado === EstadoProducto.INACTIVO && dto.cantidad !== undefined) {
        throw new ConflictException("Activa el bien antes de modificar sus existencias.");
      }

      if (dto.estadoBien === EstadoBienProducto.BAJA) {
        throw new ConflictException(
          "Para dar de baja un producto use la opción de baja. No se permite marcarlo como baja desde edición.",
        );
      }

      if (dto.codigo !== undefined) {
        producto.codigo = this.normalizarCodigo(dto.codigo);
      }

      if (
        dto.nombre !== undefined ||
        dto.descripcion !== undefined
      ) {
        producto.nombre = this.obtenerNombrePrincipal(
          dto.nombre,
          dto.descripcion,
          producto.nombre,
        );

        if (dto.nombre !== undefined) {
          producto.descripcion = this.normalizarTextoOpcional(
            dto.descripcion,
          );
        }
      }

      if (dto.categoriaId !== undefined) {
        const categoria = await this.validarCategoriaActiva(dto.categoriaId);
        producto.categoriaId = categoria.id;
        producto.categoria = categoria;
      }

      const tipoFinal = dto.tipoProducto ?? producto.tipoProducto;
      if (tipoFinal !== producto.tipoProducto) {
        await this.validarSinPrestamosPendientes(administrador, producto.id);
      }
      const atributoFinal =
        dto.empresa !== undefined
          ? dto.empresa
          : dto.atributo !== undefined
            ? dto.atributo
            : producto.atributo;

      producto.tipoProducto = tipoFinal;
      producto.atributo = this.validarYNormalizarAtributo(
        tipoFinal,
        atributoFinal,
      );

      this.actualizarCampoTexto(producto, "serie", dto.serie);
      this.actualizarCampoTexto(producto, "modelo", dto.modelo);
      this.actualizarCampoTexto(producto, "marca", dto.marca);
      this.actualizarCampoTexto(producto, "material", dto.material);
      this.actualizarCampoTexto(producto, "color", dto.color);
      this.actualizarCampoTexto(
        producto,
        "dimensiones",
        dto.dimensiones,
      );

      if (dto.estadoBien !== undefined) {
        producto.estadoBien = dto.estadoBien;
      }

      this.actualizarCampoOpcional(
        producto,
        "ubicacion",
        dto.ubicacion,
      );
      this.actualizarCampoOpcional(
        producto,
        "custodioActual",
        dto.custodioActual,
      );
      this.actualizarCampoOpcional(
        producto,
        "procedencia",
        dto.procedencia,
      );
      if (dto.codigoUleam !== undefined) {
        producto.codigoUleam = this.normalizarCodigo(dto.codigoUleam, "ULEAM");
      }
      if (dto.unidad !== undefined && dto.unidad !== producto.unidad) {
        const permite = await validarCantidadUnidad(administrador, dto.unidad, 0);
        if (!permite) {
          const [uso] = await administrador.query(`SELECT EXISTS(
            SELECT 1 FROM existencias WHERE producto_id=$1 AND cantidad<>trunc(cantidad)
            UNION ALL SELECT 1 FROM solicitud_detalles WHERE producto_id=$1 AND (cantidad_solicitada<>trunc(cantidad_solicitada) OR cantidad_entregada<>trunc(cantidad_entregada) OR cantidad_rechazada<>trunc(cantidad_rechazada))
            UNION ALL SELECT 1 FROM movimientos WHERE producto_id=$1 AND (cantidad<>trunc(cantidad) OR cantidad_anterior<>trunc(cantidad_anterior) OR cantidad_nueva<>trunc(cantidad_nueva))
          ) AS fracciones`, [producto.id]);
          if (uso.fracciones) throw new ConflictException("El bien tiene cantidades fraccionarias en su historial; no puede pasar a una unidad entera.");
        }
        producto.unidad = dto.unidad;
      }
      if (dto.cantidad !== undefined) await validarCantidadUnidad(administrador, producto.unidad, dto.cantidad);
      this.actualizarCampoOpcional(
        producto,
        "observacion",
        dto.observacion,
      );

      if (dto.fechaRegistro !== undefined) {
        producto.fechaRegistro = dto.fechaRegistro;
      }

      if (dto.estado !== undefined && dto.estado !== producto.estado) {
        if (dto.estado === EstadoProducto.ACTIVO) {
          await this.validarCategoriaActiva(producto.categoriaId);
        }
        producto.estado = dto.estado;
      }

      if (dto.stockMinimo !== undefined) {
        if (dto.stockMinimo === null) {
          producto.stockMinimo = null;
          producto.alertaStockActiva = false;
        } else {
          await validarCantidadUnidad(administrador, producto.unidad, dto.stockMinimo);
          const nuevoMinimo = redondearCantidad(dto.stockMinimo);
          if (producto.stockMinimo !== nuevoMinimo) {
            producto.alertaStockActiva = false;
          }
          producto.stockMinimo = nuevoMinimo;
        }
      } else if (producto.stockMinimo !== null) {
        await validarCantidadUnidad(administrador, producto.unidad, producto.stockMinimo);
      }

    await productos.save(producto);

    if (dto.stockMinimo !== undefined && producto.stockMinimo !== null) {
      const general = await administrador.getRepository(Bodega).findOneBy({
        tipo: TipoBodega.INVENTARIO_GENERAL, estado: EstadoBodega.ACTIVA,
      });
      if (general) {
        await existencias.createQueryBuilder().insert().values({
          productoId: producto.id, bodegaId: general.id, cantidad: 0,
        }).orIgnore().execute();
      }
    }

    if (dto.cantidad !== undefined) {
      if (!dto.bodegaAjusteId) {
        throw new ConflictException("Debes indicar la bodega cuyo stock deseas modificar.");
      }
      const bodega = await administrador.getRepository(Bodega).findOne({
        where: { id: dto.bodegaAjusteId },
      });
      if (!bodega || bodega.estado !== EstadoBodega.ACTIVA) {
        throw new ConflictException("La bodega seleccionada no está disponible para ajustar stock.");
      }
      // La edición de datos y el cambio de stock deben ser atómicos.
      // Se bloquea la existencia que corresponde a la bodega elegida.
      await existencias.createQueryBuilder().insert().values({
        productoId: producto.id,
        bodegaId: bodega.id,
        cantidad: 0,
      }).orIgnore().execute();
      const existencia = await existencias.createQueryBuilder("existencia")
        .setLock("pessimistic_write")
        .where("existencia.productoId = :productoId", { productoId: producto.id })
        .andWhere("existencia.bodegaId = :bodegaId", { bodegaId: bodega.id })
        .getOneOrFail();
      const cantidadAnterior = existencia.cantidad;
      existencia.cantidad = dto.cantidad;
      await existencias.save(existencia);
      await movimientos.save(movimientos.create({
        tipo: TipoMovimiento.MODIFICACION,
        productoId: producto.id,
        bodegaOrigenId: bodega.id,
        bodegaDestinoId: bodega.id,
        usuarioId: actor.id,
        cantidad: redondearCantidad(Math.abs(dto.cantidad - cantidadAnterior)),
        cantidadAnterior,
        cantidadNueva: dto.cantidad,
        observacion: `Edición del producto ${producto.nombre}. Stock: ${cantidadAnterior} → ${dto.cantidad}.`,
        modulo: "productos",
        accion: "editar",
        registroId: producto.id,
      }));
    } else {
      await movimientos.save(movimientos.create({
        tipo: TipoMovimiento.MODIFICACION,
        productoId: producto.id,
        bodegaOrigenId: null,
        bodegaDestinoId: null,
        usuarioId: actor.id,
        cantidad: 0,
        cantidadAnterior: null,
        cantidadNueva: null,
        observacion: `Edición del producto ${producto.nombre}.`,
        modulo: "productos",
        accion: "editar",
        registroId: producto.id,
      }));
    }
    await evaluarAlertaStockInventarioGeneral(administrador, producto.id);
    return producto.id;
    });

    return this.buscarPorId(productoId);
  }

  async cambiarEstado(
    id: string,
    estado: EstadoProducto,
    actor: UsuarioAutenticado,
  ): Promise<ProductoPublico> {
    await this.dataSource.transaction(async (administrador) => {
      const productos = administrador.getRepository(Producto);
      const producto = await productos.findOne({
        where: { id },
        lock: { mode: "pessimistic_write" },
      });
      if (!producto) {
        throw new NotFoundException("El producto solicitado no existe.");
      }
      if (producto.estadoBien === EstadoBienProducto.BAJA) {
        throw new ConflictException(
          "Los productos dados de baja no pueden activarse o inactivarse manualmente. Para recuperarlos, revierta el movimiento de baja dentro del tiempo permitido.",
        );
      }
      if (producto.estado === estado) return;
      if (estado === EstadoProducto.ACTIVO) {
        await this.validarCategoriaActiva(producto.categoriaId);
      }

      producto.estado = estado;
      await productos.save(producto);

      const movimientos = administrador.getRepository(Movimiento);
      const activar = estado === EstadoProducto.ACTIVO;
      await movimientos.save(movimientos.create({
        tipo: TipoMovimiento.MODIFICACION,
        productoId: producto.id,
        bodegaOrigenId: null,
        bodegaDestinoId: null,
        usuarioId: actor.id,
        solicitudId: null,
        solicitudDetalleId: null,
        movimientoOriginalId: null,
        cantidad: 0,
        cantidadAnterior: null,
        cantidadNueva: null,
        observacion: `${activar ? "Activación" : "Inactivación"} del producto ${producto.nombre}.`,
        modulo: "productos",
        accion: activar ? "activar" : "inactivar",
        registroId: producto.id,
      }));
      if (activar) await evaluarAlertaStockInventarioGeneral(administrador, producto.id);
    });

    return this.buscarPorId(id);
  }

  async eliminar(
    id: string,
    dto: DarBajaProductoDto,
    actor: UsuarioAutenticado,
  ): Promise<{ message: string }> {
    await this.dataSource.transaction(async (administrador) => {
      const productos = administrador.getRepository(Producto);
      const existencias = administrador.getRepository(Existencia);
      const movimientos = administrador.getRepository(Movimiento);

      const producto = await productos
        .createQueryBuilder("producto")
        .setLock("pessimistic_write")
        .where("producto.id = :id", { id })
        .getOne();

      if (!producto) {
        throw new NotFoundException(
          "El producto solicitado no existe.",
        );
      }

      if (producto.estadoBien === EstadoBienProducto.BAJA) {
        throw new ConflictException(
          "El producto ya fue dado de baja anteriormente.",
        );
      }

      await this.validarSinPrestamosPendientes(administrador, producto.id);

      const motivo =
        this.normalizarTextoOpcional(dto.observacion) ??
        `Baja del producto ${producto.nombre}.`;

      if ((dto.cantidad === undefined) !== (dto.bodegaId === undefined)) {
        throw new ConflictException("Indica la cantidad y la bodega de la baja.");
      }

      const existenciasProducto = await existencias.createQueryBuilder("existencia")
        .setLock("pessimistic_write")
        .where("existencia.productoId = :productoId", { productoId: producto.id })
        .orderBy("existencia.bodegaId", "ASC")
        .getMany();
      const existenciasAfectadas = dto.bodegaId
        ? existenciasProducto.filter(({ bodegaId }) => bodegaId === dto.bodegaId)
        : existenciasProducto;
      if (dto.cantidad !== undefined && (existenciasAfectadas[0]?.cantidad ?? 0) < dto.cantidad) {
        throw new ConflictException("La cantidad a dar de baja supera las existencias disponibles en la bodega.");
      }
      if (dto.cantidad !== undefined) {
        await validarCantidadUnidad(administrador, producto.unidad, dto.cantidad);
      }

      const cantidadSolicitada = dto.cantidad;
      const quedanExistencias = cantidadSolicitada !== undefined
        && existenciasProducto.some(existencia => existencia.bodegaId === dto.bodegaId
          ? existencia.cantidad > cantidadSolicitada
          : existencia.cantidad > 0);

      for (const existencia of existenciasAfectadas) {
        if (existencia.cantidad <= 0) continue;
        const cantidad = dto.cantidad ?? existencia.cantidad;
        const saldo = redondearCantidad(existencia.cantidad - cantidad);

        await movimientos.save(
          movimientos.create({
            tipo: TipoMovimiento.BAJA,
            productoId: producto.id,
            bodegaOrigenId: existencia.bodegaId,
            bodegaDestinoId: null,
            usuarioId: actor.id,
            solicitudId: null,
            solicitudDetalleId: null,
            movimientoOriginalId: null,
            cantidad,
            cantidadAnterior: existencia.cantidad,
            cantidadNueva: saldo,
            observacion: motivo,
            modulo: "productos",
            accion: quedanExistencias ? "baja_parcial" : "baja",
            registroId: producto.id,
          }),
        );

        existencia.cantidad = saldo;
        await existencias.save(existencia);
      }

      if (quedanExistencias) {
        await evaluarAlertaStockInventarioGeneral(administrador, producto.id);
        return;
      }

      producto.estado = EstadoProducto.INACTIVO;
      producto.estadoBien = EstadoBienProducto.BAJA;
      producto.alertaStockActiva = false;
      producto.observacion = motivo;
      await productos.save(producto);
    });

    return {
      message:
        "Baja registrada correctamente. El historial se conserva.",
    };
  }

  private async validarSinPrestamosPendientes(administrador: EntityManager, productoId: string): Promise<void> {
    const [pendiente] = await administrador.query(
      "SELECT 1 FROM prestamos WHERE producto_id = $1 AND revertido_en IS NULL AND devuelto < cantidad LIMIT 1",
      [productoId],
    );
    if (pendiente) throw new ConflictException("Cierra los préstamos pendientes antes de cambiar el tipo o dar de baja el bien.");
  }

  private crearConsultaBase(): SelectQueryBuilder<Producto> {
    return this.productosRepository
      .createQueryBuilder("producto")
      .leftJoinAndSelect("producto.categoria", "categoria");
  }

  private async obtenerPorId(id: string): Promise<Producto> {
    const producto = await this.crearConsultaBase()
      .where("producto.id = :id", { id })
      .getOne();

    if (!producto) {
      throw new NotFoundException(
        "El producto solicitado no existe.",
      );
    }

    return producto;
  }

  private validarProductoEditable(producto: Producto): void {
    if (producto.estadoBien === EstadoBienProducto.BAJA) {
      throw new ConflictException(
        "No se puede editar un producto dado de baja. Para recuperarlo, revierta el movimiento de baja dentro del tiempo permitido.",
      );
    }
  }

  private async validarCategoriaActiva(
    categoriaId: string,
  ): Promise<Categoria> {
    const categoria = await this.categoriasRepository.findOne({
      where: {
        id: categoriaId,
      },
    });

    if (!categoria) {
      throw new NotFoundException(
        "La categoría seleccionada no existe.",
      );
    }

    if (categoria.estado !== EstadoCategoria.ACTIVA) {
      throw new ConflictException(
        "No se puede utilizar una categoría inactiva.",
      );
    }

    return categoria;
  }

  private validarYNormalizarAtributo(
    tipoProducto: TipoProducto,
    atributo: AtributoProducto | null | undefined,
  ): AtributoProducto | null {
    if (tipoProducto === TipoProducto.CONSUMIBLE) {
      if (atributo !== null && atributo !== undefined) {
        throw new ConflictException(
          "Los productos consumibles no pueden tener atributo BLD o BCA.",
        );
      }

      return null;
    }

    if (
      atributo !== null &&
      atributo !== undefined &&
      !Object.values(AtributoProducto).includes(atributo)
    ) {
      throw new ConflictException(
        "El atributo del producto no es válido.",
      );
    }

    return atributo ?? null;
  }

  private async obtenerCantidadTotal(
    productoId: string,
  ): Promise<number> {
    const resultado = await this.existenciasRepository
      .createQueryBuilder("existencia")
      .select("COALESCE(SUM(existencia.cantidad), 0)", "total")
      .where("existencia.productoId = :productoId", {
        productoId,
      })
      .getRawOne<{ total: string }>();

    return Number(resultado?.total ?? 0);
  }

  private obtenerNombrePrincipal(
    nombre?: string,
    descripcion?: string,
    actual?: string,
  ): string {
    const valor = nombre?.trim() || descripcion?.trim() || actual;

    if (!valor || valor.length < 2) {
      throw new ConflictException(
        "La descripción del producto es obligatoria.",
      );
    }

    return normalizarNombre(valor);
  }

  private normalizarCodigo(codigo: string, campo = "del bien"): string {
    const valor = codigo?.trim();
    if (!valor) throw new BadRequestException(`El código ${campo} es obligatorio.`);
    return valor;
  }

  private normalizarTexto(
    valor: string | undefined,
    porDefecto: string,
  ): string {
    const texto = valor?.trim();
    return texto ? texto : porDefecto;
  }

  private normalizarTextoOpcional(
    valor?: string,
  ): string | null {
    const texto = valor?.trim();
    return texto ? texto : null;
  }

  private actualizarCampoTexto(
    producto: Producto,
    campo:
      | "serie"
      | "modelo"
      | "marca"
      | "material"
      | "color"
      | "dimensiones"
      | "unidad",
    valor?: string,
  ): void {
    if (valor !== undefined) {
      producto[campo] = this.normalizarTexto(
        valor,
        producto[campo],
      );
    }
  }

  private actualizarCampoOpcional(
    producto: Producto,
    campo:
      | "ubicacion"
      | "custodioActual"
      | "procedencia"
      | "codigoUleam"
      | "observacion",
    valor?: string,
  ): void {
    if (valor !== undefined) {
      producto[campo] = this.normalizarTextoOpcional(valor);
    }
  }

  private obtenerFechaActualISO(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private async convertirAPublico(
    producto: Producto,
  ): Promise<ProductoPublico> {
    const cantidad = await this.obtenerCantidadTotal(producto.id);

    return {
      id: producto.id,
      codigo: producto.codigo,
      nombre: producto.nombre,
      descripcion: producto.descripcion,
      descripcionBien: producto.nombre,
      categoriaId: producto.categoriaId,
      categoria: {
        id: producto.categoria.id,
        nombre: producto.categoria.nombre,
        estado: producto.categoria.estado,
      },
      tipoProducto: producto.tipoProducto,
      atributo: producto.atributo,
      empresa: producto.atributo,
      serie: producto.serie,
      modelo: producto.modelo,
      marca: producto.marca,
      material: producto.material,
      color: producto.color,
      dimensiones: producto.dimensiones,
      estadoBien: producto.estadoBien,
      ubicacion: producto.ubicacion,
      custodioActual: producto.custodioActual,
      procedencia: producto.procedencia,
      codigoUleam: producto.codigoUleam,
      unidad: producto.unidad,
      observacion: producto.observacion,
      fechaRegistro: producto.fechaRegistro,
      cantidad,
      estado: producto.estado,
      stockMinimo: producto.stockMinimo,
      alertaStockActiva: producto.alertaStockActiva,
      createdAt: producto.createdAt,
      updatedAt: producto.updatedAt,
    };
  }
}
