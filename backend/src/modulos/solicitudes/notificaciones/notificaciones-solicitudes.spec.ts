import { NotFoundException } from "@nestjs/common";
import type { EntityManager, Repository } from "typeorm";
import type { UsuarioAutenticado } from "../../auth/interfaces/usuario-autenticado.interface";
import { Usuario } from "../../usuarios/entities/usuario.entity";
import { EstadoUsuario } from "../../usuarios/enums/estado-usuario.enum";
import { RolUsuario } from "../../usuarios/enums/rol-usuario.enum";
import type { Solicitud } from "../entities/solicitud.entity";
import { EstadoSolicitud } from "../enums/estado-solicitud.enum";
import { NotificacionSolicitud } from "./notificacion-solicitud.entity";
import {
  NotificacionesSolicitudesService,
  registrarAvisoDeAbastecimiento,
  registrarAvisosDeCuenta,
  registrarAvisoDeNuevaSolicitud,
  registrarAvisoDeRespuesta,
} from "./notificaciones-solicitudes.service";

const solicitud = { id: "solicitud", usuarioSolicitanteId: "solicitante" } as Solicitud;

function prepararTransaccion() {
  const obtenerAdministradores = jest.fn().mockResolvedValue([{ id: "admin-1" }, { id: "admin-2" }]);
  const insertar = jest.fn();
  const transaccion = {
    getRepository: (entidad: unknown) => entidad === Usuario ? { find: obtenerAdministradores } : { insert: insertar },
  } as unknown as EntityManager;
  return { transaccion, obtenerAdministradores, insertar };
}

describe("Avisos de solicitudes", () => {
  it("envía la solicitud del Responsable a los supervisores de la bodega", async () => {
    const { transaccion, insertar, obtenerAdministradores } = prepararTransaccion();
    await registrarAvisoDeNuevaSolicitud(transaccion, solicitud, ["supervisor-de-la-bodega", "otro-supervisor"]);
    expect(obtenerAdministradores).not.toHaveBeenCalled();
    expect(insertar).toHaveBeenCalledWith([
      { solicitudId: solicitud.id, destinatarioId: "supervisor-de-la-bodega", evento: "nueva_responsable" },
      { solicitudId: solicitud.id, destinatarioId: "otro-supervisor", evento: "nueva_responsable" },
    ]);
  });

  it("envía la solicitud del Supervisor a las cuentas administrativas activas", async () => {
    const { transaccion, insertar, obtenerAdministradores } = prepararTransaccion();
    await registrarAvisoDeNuevaSolicitud(transaccion, solicitud, null);
    expect(obtenerAdministradores).toHaveBeenCalledWith({
      select: { id: true },
      where: { rol: RolUsuario.ADMINISTRADOR, estado: EstadoUsuario.ACTIVO },
    });
    expect(insertar).toHaveBeenCalledWith([
      { solicitudId: solicitud.id, destinatarioId: "admin-1", evento: "nueva_supervisor" },
      { solicitudId: solicitud.id, destinatarioId: "admin-2", evento: "nueva_supervisor" },
    ]);
  });

  it.each([
    [EstadoSolicitud.PARCIAL, false, "parcial"],
    [EstadoSolicitud.ATENDIDA, false, "atendida"],
    [EstadoSolicitud.RECHAZADA, true, "rechazada"],
    [EstadoSolicitud.ATENDIDA, true, "pendientes_rechazados"],
  ])("notifica el estado %s al solicitante", async (estado, rechazoPendiente, evento) => {
    const { transaccion, insertar } = prepararTransaccion();
    await registrarAvisoDeRespuesta(transaccion, { ...solicitud, estado }, rechazoPendiente);
    expect(insertar).toHaveBeenCalledWith({
      solicitudId: solicitud.id, destinatarioId: solicitud.usuarioSolicitanteId, evento,
    });
  });

  it("registra avisos de cuenta y abastecimiento sin guardar los datos modificados", async () => {
    const { transaccion, insertar } = prepararTransaccion();
    await registrarAvisosDeCuenta(transaccion, "usuario", []);
    expect(insertar).not.toHaveBeenCalled();
    await registrarAvisosDeCuenta(transaccion, "usuario", ["codigo_actualizado", "horario_actualizado"]);
    await registrarAvisoDeAbastecimiento(transaccion, "supervisor");
    expect(insertar).toHaveBeenNthCalledWith(1, [
      { destinatarioId: "usuario", evento: "codigo_actualizado", solicitudId: null },
      { destinatarioId: "usuario", evento: "horario_actualizado", solicitudId: null },
    ]);
    expect(insertar).toHaveBeenNthCalledWith(2, {
      destinatarioId: "supervisor", evento: "abastecimiento", solicitudId: null,
    });
  });

  it("solo permite marcar como leído un aviso visible y conserva la primera lectura", async () => {
    const consulta = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      setParameter: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getExists: jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true),
    };
    const update = jest.fn();
    const repositorio = { createQueryBuilder: () => consulta, update } as unknown as Repository<NotificacionSolicitud>;
    const servicio = new NotificacionesSolicitudesService(repositorio);
    const usuario = { id: "responsable", rol: RolUsuario.RESPONSABLE } as UsuarioAutenticado;
    await expect(servicio.marcarComoLeida(usuario, "aviso")).rejects.toThrow(NotFoundException);
    expect(update).not.toHaveBeenCalled();
    expect(consulta.where).toHaveBeenCalledWith("aviso.destinatarioId = :usuarioId", { usuarioId: usuario.id });
    await servicio.marcarComoLeida(usuario, "aviso");
    expect(update).toHaveBeenCalledWith(
      { id: "aviso", destinatarioId: usuario.id, leidaAt: expect.objectContaining({ type: "isNull" }) },
      { leidaAt: expect.any(Date) },
    );
  });
});
