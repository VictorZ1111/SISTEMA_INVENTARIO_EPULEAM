import { exigirBienSinPrestamo } from "./prestamo-pendiente";
import { registrarAvisoPrestamo } from "../solicitudes/notificaciones/avisos-programados";
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { DataSource, type EntityManager } from "typeorm";
import type { UsuarioAutenticado } from "../auth/interfaces/usuario-autenticado.interface";
import { Bodega } from "../bodegas/entities/bodega.entity";
import { EstadoBodega } from "../bodegas/enums/estado-bodega.enum";
import { TipoBodega } from "../bodegas/enums/tipo-bodega.enum";
import { evaluarAlertaStockInventarioGeneral } from "../inventario/alertas-stock";
import { Existencia } from "../inventario/entities/existencia.entity";
import { Movimiento } from "../movimientos/entities/movimiento.entity";
import { TipoMovimiento } from "../movimientos/enums/tipo-movimiento.enum";
import { Producto } from "../productos/entities/producto.entity";
import { EstadoBienProducto } from "../productos/enums/estado-bien-producto.enum";
import { EstadoProducto } from "../productos/enums/estado-producto.enum";
import { TipoProducto } from "../productos/enums/tipo-producto.enum";
import { Usuario } from "../usuarios/entities/usuario.entity";
import { EstadoUsuario } from "../usuarios/enums/estado-usuario.enum";
import { RolUsuario } from "../usuarios/enums/rol-usuario.enum";
import type { CrearPrestamoDto, RegistrarDevolucionDto } from "./prestamos.dto";

export interface Prestamo {
  id: string;
  numero: number;
  productoId: string;
  origenId: string;
  destinoId: string;
  supervisorId: string;
  administradorId: string;
  bien: string;
  destino: string;
  unidad: string;
  solicitudId: string | null;
  cantidad: number;
  devuelto: number;
  revertidoEn: Date | null;
}

const columnas = `id, numero, producto_id AS "productoId", origen_id AS "origenId",
  destino_id AS "destinoId", administrador_id AS "administradorId", supervisor_id AS "supervisorId",
  solicitud_id AS "solicitudId", bien, codigo, unidad, atributos, origen, destino, entregante, receptor, cantidad, devuelto,
  fecha_prevista::text AS "fechaPrevista", observacion, creado_en AS "creadoEn", revertido_en AS "revertidoEn"`;

@Injectable()
export class PrestamosService {
  constructor(private readonly db: DataSource) {}

  listar(actor: UsuarioAutenticado) {
    const admin = actor.rol === RolUsuario.ADMINISTRADOR;
    return this.db.query(`SELECT ${columnas}, CASE
      WHEN revertido_en IS NOT NULL THEN 'revertido'
      WHEN devuelto = cantidad THEN 'devuelto'
      WHEN fecha_prevista < (now() AT TIME ZONE 'America/Guayaquil')::date THEN 'vencido'
      WHEN devuelto > 0 THEN 'parcial'
      ELSE 'vigente' END AS estado,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'fecha', m.created_at,
        'cantidad', m.cantidad, 'observacion', m.observacion,
        'administrador', CASE WHEN u.rol = 'administrador' THEN u.nombre ELSE NULL END)
        ORDER BY m.created_at, m.id)
        FROM movimientos m JOIN usuarios u ON u.id = m.usuario_id
        WHERE m.registro_id = prestamos.id AND m.tipo = 'devolucion_prestamo'
        AND m.accion = 'devolver_prestamo'), '[]'::jsonb) AS devoluciones
      FROM prestamos ${admin ? "" : "WHERE supervisor_id = $1"}
      ORDER BY creado_en DESC, numero DESC`, admin ? [] : [actor.id]);
  }

  crear(dto: CrearPrestamoDto, actor: UsuarioAutenticado) {
    return this.db.transaction((m) => this.crearEnTransaccion(m, dto, actor));
  }

  async crearEnTransaccion(m: EntityManager, dto: CrearPrestamoDto, actor: UsuarioAutenticado,
    solicitud?: { id: string; detalleId: string; supervisorId: string }) {
    if (!Number.isInteger(dto.cantidad) || dto.cantidad < 1 || dto.cantidad > 2147483647) {
      throw new ConflictException("El préstamo requiere una cantidad entera válida.");
    }
    const [fecha] = await m.query(
      "SELECT $1::date >= (now() AT TIME ZONE 'America/Guayaquil')::date AS valida", [dto.fechaPrevista],
    );
    if (!fecha.valida) throw new ConflictException("La fecha prevista de devolución no puede ser anterior a hoy.");

    const producto = await m.getRepository(Producto).findOne({
      where: { id: dto.productoId }, lock: { mode: "pessimistic_write" },
    });
    if (!producto || producto.estado !== EstadoProducto.ACTIVO ||
        producto.estadoBien === EstadoBienProducto.BAJA || producto.tipoProducto !== TipoProducto.NO_CONSUMIBLE) {
      throw new ConflictException("Solo se pueden prestar bienes no consumibles activos.");
    }

    await exigirBienSinPrestamo(m, producto.id);

    const bodegas = m.getRepository(Bodega);
    const origen = await bodegas.findOneBy({ tipo: TipoBodega.INVENTARIO_GENERAL, estado: EstadoBodega.ACTIVA });
    const destino = await bodegas.findOneBy({ id: dto.bodegaId, tipo: TipoBodega.PRINCIPAL, estado: EstadoBodega.ACTIVA });
    if (!origen || !destino) throw new ConflictException("Selecciona un área activa para el préstamo.");

    const stocks = await bodegas.find({
      where: {
        tipo: TipoBodega.STOCK_SUPERVISOR, bodegaPadreId: destino.id, estado: EstadoBodega.ACTIVA,
        ...(solicitud && { supervisorId: solicitud.supervisorId }),
      },
      relations: { supervisor: true },
    });
    const supervisores = stocks.map(({ supervisor }) => supervisor).filter(
      (usuario): usuario is Usuario => usuario?.estado === EstadoUsuario.ACTIVO && usuario.rol === RolUsuario.SUPERVISOR,
    );
    if (supervisores.length !== 1) throw new ConflictException("El área debe tener un Supervisor activo con stock asignado.");
    const [supervisor] = supervisores;
    if (solicitud && supervisor.id !== solicitud.supervisorId) {
      throw new ConflictException("El solicitante debe seguir siendo el Supervisor asignado al área.");
    }

    const entregante = await m.getRepository(Usuario).findOneByOrFail({ id: actor.id });
    const existencias = m.getRepository(Existencia);
    const existencia = await existencias.findOne({
      where: { productoId: producto.id, bodegaId: origen.id }, lock: { mode: "pessimistic_write" },
    });
    if (!existencia || existencia.cantidad < dto.cantidad) {
      throw new ConflictException("Inventario General no tiene suficientes unidades disponibles para prestar.");
    }

    const atributos = JSON.stringify({
      serie: producto.serie, modelo: producto.modelo, marca: producto.marca,
      material: producto.material, color: producto.color, procedencia: producto.procedencia,
    });
    const [prestamo]: Prestamo[] = await m.query(`
      INSERT INTO prestamos (producto_id, origen_id, destino_id, administrador_id, supervisor_id,
        bien, codigo, unidad, atributos, origen, destino, entregante, receptor, cantidad, fecha_prevista, observacion, solicitud_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15,$16,$17)
      RETURNING ${columnas}`,
    [producto.id, origen.id, destino.id, actor.id, supervisor.id, producto.nombre, producto.codigo,
      producto.unidad, atributos, origen.nombre, destino.nombre, entregante.nombre, supervisor.nombre,
      dto.cantidad, dto.fechaPrevista, dto.observacion?.trim() ?? "", solicitud?.id ?? null]);

    const anterior = existencia.cantidad;
    existencia.cantidad -= dto.cantidad;
    await existencias.save(existencia);
    await this.movimiento(m, prestamo, actor.id, TipoMovimiento.PRESTAMO, dto.cantidad, anterior,
      existencia.cantidad, dto.observacion?.trim() ?? "", "entregar_prestamo", undefined, solicitud?.detalleId);
    await evaluarAlertaStockInventarioGeneral(m, producto.id);
    await registrarAvisoPrestamo(m, supervisor.id, prestamo.id, "prestamo_entregado",
      `PRE-${prestamo.numero} · ${producto.nombre} · ${destino.nombre} · ${dto.cantidad} ${producto.unidad} · Devolución: ${dto.fechaPrevista}`);
    return prestamo;
  }

  devolver(id: string, dto: RegistrarDevolucionDto, actor: UsuarioAutenticado) {
    return this.reingresar(id, actor, dto.observacion?.trim() ?? "", dto.cantidad);
  }

  revertir(id: string, motivo: string, actor: UsuarioAutenticado) {
    return this.reingresar(id, actor, motivo.trim());
  }

  private reingresar(id: string, actor: UsuarioAutenticado, observacion: string, solicitada?: number) {
    return this.db.transaction((m) => this.reingresarEnTransaccion(m, id, actor, observacion, solicitada));
  }

  async revertirPorSolicitud(m: EntityManager, solicitudId: string, actor: UsuarioAutenticado, motivo: string) {
    const prestamos: { id: string }[] = await m.query(
      "SELECT id FROM prestamos WHERE solicitud_id = $1 AND revertido_en IS NULL ORDER BY producto_id, id", [solicitudId],
    );
    for (const { id } of prestamos) await this.reingresarEnTransaccion(m, id, actor, motivo, undefined, solicitudId);
  }

  private async reingresarEnTransaccion(m: EntityManager, id: string, actor: UsuarioAutenticado,
    observacion: string, solicitada?: number, solicitudId?: string) {
    const [prestamo]: Prestamo[] = await m.query(
      `SELECT ${columnas} FROM prestamos WHERE id = $1 FOR UPDATE`, [id],
    );
    if (!prestamo) throw new NotFoundException("El préstamo no existe.");
    if (actor.rol !== RolUsuario.ADMINISTRADOR && prestamo.supervisorId !== actor.id) {
      throw new ForbiddenException("Este préstamo pertenece a otro Supervisor.");
    }
    const revertir = solicitada === undefined;
    if (revertir && prestamo.solicitudId && prestamo.solicitudId !== solicitudId) {
      throw new ConflictException("Revierte la atención desde Solicitudes para mantener su historial sincronizado.");
    }
    if (prestamo.revertidoEn || prestamo.devuelto === prestamo.cantidad) {
      throw new ConflictException("El préstamo ya está cerrado.");
    }
    if (revertir && prestamo.devuelto > 0) {
      throw new ConflictException("Un préstamo con devoluciones registradas se cierra devolviendo el saldo.");
    }
    const cantidad = solicitada ?? prestamo.cantidad;
    if (cantidad > prestamo.cantidad - prestamo.devuelto) {
      throw new ConflictException("La devolución supera la cantidad pendiente.");
    }

    // El mismo orden de bloqueo que el préstamo y los cambios de producto.
    await m.getRepository(Producto).findOneOrFail({
      where: { id: prestamo.productoId }, lock: { mode: "pessimistic_write" },
    });
    const existencias = m.getRepository(Existencia);
    const existencia = await existencias.findOneOrFail({
      where: { productoId: prestamo.productoId, bodegaId: prestamo.origenId },
      lock: { mode: "pessimistic_write" },
    });
    const anterior = existencia.cantidad;
    existencia.cantidad += cantidad;
    await existencias.save(existencia);

    const original = revertir ? await m.getRepository(Movimiento).findOneByOrFail({
      registroId: id, tipo: TipoMovimiento.PRESTAMO,
    }) : undefined;
    await this.movimiento(m, prestamo, actor.id, TipoMovimiento.DEVOLUCION_PRESTAMO, cantidad,
      anterior, existencia.cantidad, observacion, revertir ? "revertir_prestamo" : "devolver_prestamo", original?.id);

    if (revertir) await m.query("UPDATE prestamos SET revertido_en = now() WHERE id = $1", [id]);
    else await m.query("UPDATE prestamos SET devuelto = devuelto + $2 WHERE id = $1", [id, cantidad]);
    await evaluarAlertaStockInventarioGeneral(m, prestamo.productoId);
    const destinatario = actor.rol === RolUsuario.ADMINISTRADOR ? prestamo.supervisorId : prestamo.administradorId;
    const pendiente = revertir ? 0 : prestamo.cantidad - prestamo.devuelto - cantidad;
    await registrarAvisoPrestamo(m, destinatario, id,
      revertir ? "prestamo_revertido" : pendiente > 0 ? "prestamo_devuelto_parcial" : "prestamo_devuelto",
      `PRE-${prestamo.numero} · ${prestamo.bien} · ${prestamo.destino} · ${cantidad} ${prestamo.unidad} · Pendiente: ${pendiente}`);
    return { id };
  }

  private async movimiento(
    m: EntityManager, prestamo: Prestamo, actor: string, tipo: TipoMovimiento, cantidad: number,
    anterior: number, nueva: number, observacion: string, accion: string, original?: string, detalleId?: string,
  ) {
    const repo = m.getRepository(Movimiento);
    const salida = tipo === TipoMovimiento.PRESTAMO;
    await repo.save(repo.create({
      tipo, productoId: prestamo.productoId, usuarioId: actor, cantidad,
      bodegaOrigenId: salida ? prestamo.origenId : prestamo.destinoId,
      bodegaDestinoId: salida ? prestamo.destinoId : prestamo.origenId,
      cantidadAnterior: anterior, cantidadNueva: nueva,
      solicitudId: prestamo.solicitudId, solicitudDetalleId: detalleId ?? null,
      movimientoOriginalId: original ?? null, modulo: "prestamos", accion, registroId: prestamo.id,
      observacion: Array.from(`Préstamo PRE-${prestamo.numero}${observacion ? `: ${observacion}` : ""}`).slice(0, 255).join(""),
    }));
  }
}
