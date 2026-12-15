import { NotificacionSolicitud } from "./notificaciones/notificacion-solicitud.entity";
import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { EditarSolicitudDto } from "./dto/editar-solicitud.dto";
import { SolicitudProductoNoCatalogado } from "./entities/solicitud-producto-no-catalogado.entity";
import { SolicitudDetalle } from "./entities/solicitud-detalle.entity";
import { Movimiento } from "../movimientos/entities/movimiento.entity";
import { Existencia } from "../inventario/entities/existencia.entity";
import { Solicitud } from "./entities/solicitud.entity";
import { Producto } from "../productos/entities/producto.entity";
import { EstadoProducto } from "../productos/enums/estado-producto.enum";
import { CrearSolicitudDto } from "./dto/crear-solicitud.dto";
import { SolicitudesService } from "./solicitudes.service";
import { RolUsuario } from "../usuarios/enums/rol-usuario.enum";

const uuid = "00000000-0000-4000-8000-000000000010";
const crear = (manuales: Array<Record<string, unknown>>) => plainToInstance(CrearSolicitudDto, {
  bodegaSolicitanteId: uuid,
  detalles: [],
  productosNoCatalogados: manuales,
});

describe("Solicitudes de productos no registrados", () => {
  it("admite una solicitud con un producto no registrado", async () => {
    const dto = crear([{
      nombreSolicitado: "   Detergente industrial   ",
      unidad: " Litros ", cantidadSolicitada: 2,
      observacion: " Para limpieza ",
    }]);
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.productosNoCatalogados?.[0].nombreSolicitado).toBe("Detergente industrial");
    expect(dto.productosNoCatalogados?.[0].unidad).toBe("Litros");
  });

  it.each([
    ["  CARNE   DE RES  ", "Carne de res"],
    ["aCEITE DE OLIVA", "Aceite de oliva"],
    ["ÁCIDO CÍTRICO", "Ácido cítrico"],
  ])("normaliza el nombre manual %s", async (nombreSolicitado, esperado) => {
    const dto = crear([{ nombreSolicitado, unidad: "kg", cantidadSolicitada: 2 }]);
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.productosNoCatalogados?.[0].nombreSolicitado).toBe(esperado);
    expect(dto.productosNoCatalogados?.[0].unidad).toBe("kg");
  });

  it.each([0, -1, 1.1234, 1000000000])("rechaza cantidad inválida %s", async (cantidadSolicitada) => {
    const dto = crear([{ nombreSolicitado: "Detergente", unidad: "L", cantidadSolicitada }]);
    expect((await validate(dto)).length).toBeGreaterThan(0);
  });

  it("rechaza nombre demasiado corto", async () => {
    const dto = crear([{ nombreSolicitado: "A", unidad: "L", cantidadSolicitada: 1 }]);
    expect((await validate(dto)).length).toBeGreaterThan(0);
  });

  it("rechaza cantidades recibidas como cadena", async () => {
    const dto = crear([{ nombreSolicitado: "Detergente", unidad: "L", cantidadSolicitada: "2" }]);
    expect((await validate(dto)).length).toBeGreaterThan(0);
  });
});


describe("Preparación de pedidos del Supervisor", () => {
  const validar = (rol: RolUsuario, manuales: Array<{nombreSolicitado: string; unidad: string; cantidadSolicitada: number}>) => {
    const servicio = Object.create(SolicitudesService.prototype) as { validarProductosNoCatalogados: (n: number, m: typeof manuales, u: {rol: RolUsuario}) => void };
    servicio.validarProductosNoCatalogados(0, manuales, {rol});
  };
  const bien = {nombreSolicitado: "Carne de res", unidad: "kg", cantidadSolicitada: 2};
  it.each([RolUsuario.SUPERVISOR, RolUsuario.RESPONSABLE])("admite bienes manuales para %s", rol => expect(() => validar(rol, [bien])).not.toThrow());
  it("rechaza administradores", () => expect(() => validar(RolUsuario.ADMINISTRADOR, [bien])).toThrow());
  it("rechaza duplicados", () => expect(() => validar(RolUsuario.SUPERVISOR, [bien, bien])).toThrow());
  it("valida referencia UUID", async () => {
    const dto = crear([bien]); dto.solicitudBaseId = "no-valido";
    expect((await validate(dto)).some(e => e.property === "solicitudBaseId")).toBe(true);
    dto.solicitudBaseId = uuid;
    expect(await validate(dto)).toHaveLength(0);
  });
});

// El pedido derivado usa la solicitud recibida como plantilla, no como vínculo de stock.
describe("Destino editable de un pedido independiente", () => {
  const destino = { id: "destino-oficina", nombre: "Bodega Oficina", tipo: "principal", estado: "activa" };
  const origen = { id: "origen-limpieza", nombre: "Bodega Limpieza", tipo: "principal", estado: "activa" };
  const base = {
    codigo: "SOL-20261204-ORIGEN", estado: "pendiente", usuarioSolicitante: { rol: RolUsuario.RESPONSABLE },
    bodegaSolicitante: origen, detalles: [], productosNoCatalogados: [{ estado: "pendiente" }],
  };
  const preparar = (asignada: boolean, origenAutorizado = true) => {
    const guardar = jest.fn(async (datos: unknown) => ({ ...(datos as object), id: "nuevo" }));
    const repo = { create: (datos: unknown) => datos, save: guardar, find: jest.fn().mockResolvedValue([{ id: "admin" }]), insert: jest.fn() };
    const manager = { getRepository: () => repo, query: jest.fn(async () => [{ decimales: true, abreviatura: "kg" }]) };
    const validarOrigen = jest.fn(async () => {
      if (!origenAutorizado) throw new Error("Origen no autorizado");
      return { area: origen };
    });
    const servicio = Object.assign(Object.create(SolicitudesService.prototype), {
      validarHorarioDeEnvio: jest.fn(async () => undefined),
      obtenerBodega: jest.fn(async () => destino),
      asignacionesRepository: { findOne: jest.fn(async () => asignada ? { bodegaId: destino.id } : null) },
      productosRepository: { find: jest.fn(async () => [{ id: uuid, estado: EstadoProducto.ACTIVO, unidad: "kg" }]) },
      dataSource: { transaction: (fn: (m: typeof manager) => unknown) => fn(manager) },
      obtenerSolicitudBloqueada: jest.fn(async () => base),
      resolverRutaAtencionSupervisor: validarOrigen,
      generarCodigo: jest.fn(async () => "SOL-20261204-NUEVO"),
      buscarPorId: jest.fn(async (id: string) => ({ id })),
    }) as SolicitudesService;
    return { servicio, guardar, validarOrigen, insertarAvisos: repo.insert };
  };
  const dto = {
    bodegaSolicitanteId: destino.id, solicitudBaseId: "origen",
    detalles: [{ productoId: uuid, cantidadSolicitada: 2 }],
    observacionSolicitante: "Para cocina",
  };
  const usuario = { id: "supervisor", rol: RolUsuario.SUPERVISOR } as Parameters<SolicitudesService["crear"]>[1];
  it("permite otra área asignada sin alterar el origen ni crear un vínculo de stock", async () => {
    const { servicio, guardar, validarOrigen, insertarAvisos } = preparar(true);
    const original = JSON.stringify(base);
    await servicio.crear(dto, usuario);
    expect(validarOrigen).toHaveBeenCalled();
    expect(guardar).toHaveBeenNthCalledWith(1, expect.objectContaining({
      bodegaSolicitanteId: destino.id, solicitudOrigenId: null,
      observacionSolicitante: "Solicitud basada en SOL-20261204-ORIGEN. Para cocina",
    }));
    expect(guardar).toHaveBeenNthCalledWith(2, [expect.objectContaining({ productoId: uuid, cantidadSolicitada: 2 })]);
    expect(JSON.stringify(base)).toBe(original);
    expect(insertarAvisos).toHaveBeenCalledWith([
      { destinatarioId: "admin", solicitudId: "nuevo", evento: "nueva_supervisor" },
    ]);
  });
  it("rechaza el destino no asignado", async () => {
    const { servicio, guardar } = preparar(false);
    await expect(servicio.crear(dto, usuario)).rejects.toThrow("No tienes asignada la bodega seleccionada");
    expect(guardar).not.toHaveBeenCalled();
  });
  it("rechaza una plantilla cuyo origen no está autorizado", async () => {
    const { servicio, guardar } = preparar(true, false);
    await expect(servicio.crear(dto, usuario)).rejects.toThrow("Origen no autorizado");
    expect(guardar).not.toHaveBeenCalled();
  });
});

describe("Edición de solicitudes con bienes no registrados", () => {
  const manual = {
    id: "00000000-0000-4000-8000-000000000011",
    nombreSolicitado: "Carne de res",
    unidad: "kg",
    cantidadSolicitada: 1,
  };
  const retirado = {
    ...manual,
    id: "00000000-0000-4000-8000-000000000012",
    nombreSolicitado: "Arroz",
  };
  const dto = {
    bodegaSolicitanteId: uuid,
    detalles: [],
    productosNoCatalogados: [{ ...manual, cantidadSolicitada: 2 }],
  };
  const usuario = { id: "responsable", rol: RolUsuario.RESPONSABLE } as Parameters<SolicitudesService["editar"]>[2];

  function preparar() {
    const solicitud = {
      id: "solicitud",
      codigo: "SOL-123",
      bodegaSolicitanteId: uuid,
      bodegaSolicitante: { id: uuid, nombre: "Bodega Limpieza", tipo: "principal", estado: "activa" },
      usuarioSolicitanteId: usuario.id,
      usuarioAtencionId: null as string | null,
      estado: "pendiente",
      atendidaAt: null,
      solicitudOrigenId: null,
      detalles: [],
      productosNoCatalogados: [
        { ...manual, estado: "pendiente" },
        { ...retirado, estado: "pendiente" },
      ],
    };
    const manuales = { update: jest.fn(), delete: jest.fn(), save: jest.fn(), create: (datos: object) => datos };
    const solicitudes = { find: jest.fn().mockResolvedValue([]), update: jest.fn() };
    const otros = { find: jest.fn().mockResolvedValue([]), save: jest.fn() };
    const avisos = {
      insert: jest.fn().mockReturnThis(), values: jest.fn().mockReturnThis(),
      orIgnore: jest.fn().mockReturnThis(), execute: jest.fn(),
    };
    const administrador = {
      getRepository: (entidad: Function) => {
        if (entidad === NotificacionSolicitud) return { createQueryBuilder: () => avisos };
        if (entidad === SolicitudProductoNoCatalogado) return manuales;
        if (entidad === Solicitud) return solicitudes;
        return otros;
      },
      query: jest.fn((sql: string) => Promise.resolve(sql.includes("FROM prestamos") ? [] : [{ decimales: true, abreviatura: "kg" }])),
    };
    const servicio = Object.assign(Object.create(SolicitudesService.prototype), {
      validarHorarioDeEnvio: jest.fn(),
      validarBodegaAsignada: jest.fn(),
      obtenerSupervisoresReceptores: jest.fn().mockResolvedValue(["supervisor"]),
      dataSource: { transaction: (ejecutar: (m: typeof administrador) => unknown) => ejecutar(administrador) },
      obtenerSolicitudBloqueada: jest.fn().mockResolvedValue(solicitud),
      buscarPorId: jest.fn().mockResolvedValue({ id: solicitud.id, codigo: solicitud.codigo }),
    }) as SolicitudesService;
    return { servicio, solicitud, manuales, solicitudes, administrador, otros, avisos };
  }

  it("valida el identificador opcional del bien solo en el DTO de edición", async () => {
    const opciones = { whitelist: true, forbidNonWhitelisted: true };
    expect(await validate(plainToInstance(EditarSolicitudDto, dto), opciones)).toHaveLength(0);
    expect(await validate(plainToInstance(CrearSolicitudDto, dto), opciones)).not.toHaveLength(0);
    expect(await validate(plainToInstance(EditarSolicitudDto, {
      ...dto,
      productosNoCatalogados: [{ ...manual, id: "inválido" }],
    }), opciones)).not.toHaveLength(0);
  });

  it("actualiza un bien histórico, retira el omitido y conserva la solicitud", async () => {
    const { servicio, solicitud, manuales, solicitudes, avisos } = preparar();
    const resultado = await servicio.editar(solicitud.id, dto, usuario);
    expect(manuales.update).toHaveBeenCalledWith(
      { id: manual.id, solicitudId: solicitud.id },
      expect.objectContaining({ cantidadSolicitada: 2 }),
    );
    expect(manuales.delete).toHaveBeenCalledWith({
      solicitudId: solicitud.id, id: expect.objectContaining({ value: [retirado.id] }),
    });
    expect(manuales.save).not.toHaveBeenCalled();
    expect(solicitudes.update).toHaveBeenCalledWith(solicitud.id, {
      observacionSolicitante: null, updatedAt: expect.any(Date),
    });
    expect(resultado).toEqual({ id: solicitud.id, codigo: solicitud.codigo });
    expect(avisos.values).toHaveBeenCalledWith([
      { destinatarioId: "supervisor", solicitudId: solicitud.id, evento: "editada_responsable" },
    ]);
    expect(avisos.orIgnore).toHaveBeenCalled();
  });

  it("rechaza agregar un bien sin identificador a una solicitud histórica", async () => {
    const { servicio, solicitud } = preparar();
    await expect(servicio.editar(solicitud.id, {
      ...dto,
      productosNoCatalogados: [{ nombreSolicitado: "Aceite", unidad: "kg", cantidadSolicitada: 1 }],
    }, usuario)).rejects.toThrow("Ya no se pueden agregar bienes fuera del inventario.");
  });

  it("conserva los bienes manuales cuando el cliente omite esa lista", async () => {
    const { servicio, solicitud, manuales } = preparar();
    await servicio.editar(solicitud.id, {
      bodegaSolicitanteId: uuid, detalles: [], observacionSolicitante: "Actualizada",
    }, usuario);
    expect(manuales.update).not.toHaveBeenCalled();
    expect(manuales.delete).not.toHaveBeenCalled();
    expect(manuales.save).not.toHaveBeenCalled();
  });

  it("permite retirar todos los manuales si el pedido conserva un bien del inventario", async () => {
    const { servicio, solicitud, manuales, administrador, otros } = preparar();
    const producto = { id: uuid, estado: "activo", codigo: "A-01", unidad: "kg" };
    const getRepository = administrador.getRepository;
    const detalles = { create: (datos: object) => datos, save: jest.fn() };
    otros.find.mockResolvedValueOnce([]);
    administrador.getRepository = (entidad) => {
      if (entidad === Producto) return { find: jest.fn().mockResolvedValue([producto]) };
      if (entidad.name === "SolicitudDetalle") return { ...otros, ...detalles };
      return getRepository(entidad);
    };
    await servicio.editar(solicitud.id, {
      ...dto,
      detalles: [{ productoId: uuid, cantidadSolicitada: 1 }],
      productosNoCatalogados: [],
    }, usuario);
    expect(detalles.save).toHaveBeenCalled();
    expect(manuales.delete).toHaveBeenCalledWith({
      solicitudId: solicitud.id, id: expect.objectContaining({ value: [manual.id, retirado.id] }),
    });
  });

  it("rechaza un bien manual ajeno sin guardar cambios", async () => {
    const { servicio, solicitud, manuales } = preparar();
    await expect(servicio.editar(solicitud.id, {
      ...dto, productosNoCatalogados: [{ ...manual, id: uuid }],
    }, usuario)).rejects.toThrow("de esta solicitud");
    expect(manuales.update).not.toHaveBeenCalled();
    expect(manuales.delete).not.toHaveBeenCalled();
  });

  it("protege al propietario y bloquea la edición después de una atención", async () => {
    const { servicio, solicitud, manuales } = preparar();
    await expect(servicio.editar(solicitud.id, dto, { ...usuario, id: "otro" })).rejects.toThrow("solicitante original");
    solicitud.usuarioAtencionId = "supervisor";
    await expect(servicio.editar(solicitud.id, dto, usuario)).rejects.toThrow("ya tuvo una atención");
    expect(manuales.update).not.toHaveBeenCalled();
  });
  it("excluye las ediciones que conservan los mismos datos", async () => {
    const { servicio, solicitud, avisos } = preparar();
    await servicio.editar(solicitud.id, {
      bodegaSolicitanteId: uuid, detalles: [],
    }, usuario);
    expect(avisos.execute).not.toHaveBeenCalled();
  });

});

describe("Vinculación de un bien manual con el inventario", () => {
  const producto = { id: "producto", codigo: "CR-01", unidad: "kg", nombre: "Carne de res congelada", estado: EstadoProducto.ACTIVO };
  const actor = { id: "supervisor", rol: RolUsuario.SUPERVISOR } as Parameters<SolicitudesService["vincularBien"]>[3];
  const origen = { id: "stock", nombre: "Stock de Limpieza" };
  const destino = { id: "sucursal", nombre: "Bodega Limpieza" };

  function preparar(unidad = "kg") {
    const bien = {
      id: "bien-manual", estado: "pendiente", unidad, nombreSolicitado: "Carne de res",
      cantidadSolicitada: 2, detalleVinculadoId: null as string | null,
    };
    const solicitud = {
      id: "solicitud", codigo: "SOL-123", estado: "pendiente",
      bodegaSolicitante: { ...destino, estado: "activa" },
      productosNoCatalogados: [bien], detalles: [] as SolicitudDetalle[],
    };
    const detalle = {
      id: "detalle", productoId: producto.id, producto,
      cantidadSolicitada: 0, cantidadPendiente: 0, cantidadEntregada: 0, cantidadRechazada: 0,
    };
    const repoDetalles = {
      findOne: jest.fn().mockResolvedValue(null),
      create: (campos: object) => ({ ...detalle, ...campos }),
      save: jest.fn(async (datos: SolicitudDetalle) => {
        solicitud.detalles = [datos];
        return datos;
      }),
    };
    const repoManuales = {
      update: jest.fn(async (_id: string, datos: Partial<typeof bien>) => Object.assign(bien, datos)),
    };
    const existencias = { findOne: jest.fn(), save: jest.fn() };
    const movimientos = { create: (datos: object) => datos, save: jest.fn() };
    const repoProductos = { findOne: jest.fn().mockResolvedValue(producto) };
    const otros = { update: jest.fn(), save: jest.fn(), insert: jest.fn() };
    const administrador = {
      getRepository: (entidad: unknown) => {
        if (entidad === SolicitudDetalle) return repoDetalles;
        if (entidad === SolicitudProductoNoCatalogado) return repoManuales;
        if (entidad === Producto) return repoProductos;
        if (entidad === Movimiento) return movimientos;
        if (entidad === Existencia) return existencias;
        return otros;
      },
      query: jest.fn((sql: string) => Promise.resolve(sql.includes("FROM prestamos") ? [] : [{ decimales: true, abreviatura: "kg" }])),
    };
    const servicio = Object.assign(Object.create(SolicitudesService.prototype), {
      dataSource: { transaction: (fn: (m: typeof administrador) => unknown) => fn(administrador) },
      obtenerSolicitudBloqueada: jest.fn().mockResolvedValue(solicitud),
      resolverContextoAtencionSolicitud: jest.fn().mockResolvedValue({ origen, destinoStock: destino }),
      buscarPorId: jest.fn().mockResolvedValue(solicitud),
    }) as SolicitudesService;
    return { servicio, solicitud, bien, repoDetalles, repoManuales, repoProductos, existencias, movimientos };
  }

  it("vincula 2 kg sin tocar stock y una entrega posterior registra la solicitud y su detalle", async () => {
    const { servicio, solicitud, bien, existencias, movimientos } = preparar();
    await servicio.vincularBien(solicitud.id, bien.id, producto.id, actor);
    expect(bien).toMatchObject({ estado: "vinculado", detalleVinculadoId: "detalle", cantidadSolicitada: 2 });
    expect(solicitud.detalles[0]).toMatchObject({ cantidadSolicitada: 2, cantidadPendiente: 2 });
    expect(existencias.findOne).not.toHaveBeenCalled();
    expect(movimientos.save).not.toHaveBeenCalled();

    existencias.findOne.mockResolvedValueOnce({ cantidad: 3 }).mockResolvedValueOnce({ cantidad: 0 });
    await servicio.atender(solicitud.id, {
      detalles: [{ detalleId: "detalle", cantidadEntregada: 2, cantidadRechazada: 0 }],
    }, actor);
    expect(existencias.save).toHaveBeenCalledWith([{ cantidad: 1 }, { cantidad: 2 }]);
    expect(movimientos.save).toHaveBeenCalledWith(expect.objectContaining({
      tipo: "transferencia", productoId: producto.id, solicitudId: solicitud.id,
      solicitudDetalleId: "detalle", bodegaOrigenId: origen.id, bodegaDestinoId: destino.id, cantidad: 2,
    }));
  });

  it("impide entregar un bien inactivado después del vínculo y permite rechazar el saldo", async () => {
    const { servicio, solicitud, bien, repoProductos, existencias, movimientos } = preparar();
    await servicio.vincularBien(solicitud.id, bien.id, producto.id, actor);
    repoProductos.findOne.mockResolvedValue({ ...producto, estado: EstadoProducto.INACTIVO });

    await expect(servicio.atender(solicitud.id, {
      detalles: [{ detalleId: "detalle", cantidadEntregada: 2, cantidadRechazada: 0 }],
    }, actor)).rejects.toThrow("el bien está inactivo");
    expect(solicitud.detalles[0].cantidadPendiente).toBe(2);

    await servicio.atender(solicitud.id, {
      detalles: [{ detalleId: "detalle", cantidadEntregada: 0, cantidadRechazada: 2 }],
    }, actor);
    expect(solicitud.detalles[0].cantidadRechazada).toBe(2);
    expect(existencias.save).not.toHaveBeenCalled();
    expect(movimientos.save).not.toHaveBeenCalled();
  });

  it("suma al detalle existente y repetir el vínculo no vuelve a sumar", async () => {
    const { servicio, solicitud, bien, repoDetalles } = preparar();
    repoDetalles.findOne.mockResolvedValue({
      id: "detalle", productoId: producto.id, producto,
      cantidadSolicitada: 2, cantidadPendiente: 1, cantidadEntregada: 1, cantidadRechazada: 0,
    });
    await servicio.vincularBien(solicitud.id, bien.id, producto.id, actor);
    await servicio.vincularBien(solicitud.id, bien.id, producto.id, actor);
    expect(repoDetalles.save).toHaveBeenCalledTimes(1);
    expect(solicitud.detalles[0]).toMatchObject({
      cantidadSolicitada: 4, cantidadPendiente: 3, cantidadEntregada: 1,
    });
  });

  it("impide la vinculación si la medida difiere, sin modificar el pedido", async () => {
    const { servicio, solicitud, bien, repoManuales } = preparar("Unidad");
    await expect(servicio.vincularBien(solicitud.id, bien.id, producto.id, actor)).rejects.toThrow("misma unidad de medida");
    expect(repoManuales.update).not.toHaveBeenCalled();
    expect(solicitud.detalles).toHaveLength(0);
  });

  it("impide vincular un bien que pertenece a otra solicitud", async () => {
    const { servicio, solicitud, repoManuales } = preparar();
    await expect(servicio.vincularBien(solicitud.id, "otro-bien", producto.id, actor)).rejects.toThrow("no pertenece");
    expect(repoManuales.update).not.toHaveBeenCalled();
  });
});
