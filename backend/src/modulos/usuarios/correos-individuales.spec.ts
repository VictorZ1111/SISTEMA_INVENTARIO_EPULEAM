import { ConflictException } from "@nestjs/common";

import { UsuariosService } from "./usuarios.service";

/** El test no toca PostgreSQL ni requiere claves privadas reales. */
describe("Correos individuales de usuarios", () => {
  function crearServicio(cantidadEncontrada = 0) {
    const consulta = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getCount: jest.fn().mockResolvedValue(cantidadEncontrada),
    };
    const servicio = Object.create(UsuariosService.prototype) as UsuariosService;
    Object.assign(servicio, {
      correosCompartidosHeredados: new Set([
        "administrador@epuleam.com",
        "supervisor@epuleam.com",
        "responsable@epuleam.com",
      ]),
      usuariosRepository: { createQueryBuilder: jest.fn().mockReturnValue(consulta) },
    });
    return { servicio, consulta };
  }

  it("normaliza el correo sin cambiar los demás datos del usuario", async () => {
    const { servicio } = crearServicio();
    await expect(servicio["validarCorreoIndividualDisponible"]("  Persona@Ejemplo.COM ")).resolves.toBe(
      "persona@ejemplo.com",
    );
  });

  it("impide usar correos compartidos por rol en usuarios nuevos", async () => {
    const { servicio, consulta } = crearServicio();
    await expect(servicio["validarCorreoIndividualDisponible"](" Supervisor@EPULEAM.com ")).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(consulta.getCount).not.toHaveBeenCalled();
  });

  it("impide asignar el correo que ya tiene otra persona", async () => {
    const { servicio } = crearServicio(1);
    await expect(servicio["validarCorreoIndividualDisponible"]("receptor@ejemplo.com")).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it("al editar una cuenta excluye el propio usuario de la comprobación", async () => {
    const { servicio, consulta } = crearServicio();
    await expect(servicio["validarCorreoIndividualDisponible"]("personal@ejemplo.com", "usuario-1")).resolves.toBe(
      "personal@ejemplo.com",
    );
    expect(consulta.andWhere).toHaveBeenCalledWith("usuario.id <> :usuarioExcluidoId", { usuarioExcluidoId: "usuario-1" });
  });

  it("no permite que un conflicto concurrente de PostgreSQL termine como error interno", async () => {
    const { servicio } = crearServicio();
    Object.assign(servicio, {
      usuariosRepository: {
        save: jest.fn().mockRejectedValue({ driverError: { code: "23505", constraint: "UQ_USUARIOS_CORREO_INDIVIDUAL" } }),
      },
    });
    await expect(servicio["guardarConCorreoIndividual"]({} as never)).rejects.toBeInstanceOf(ConflictException);
  });
});
