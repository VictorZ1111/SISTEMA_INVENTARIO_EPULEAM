import { ForbiddenException } from "@nestjs/common";
import { verificarSolicitudPorHorario, type HorarioDia } from "./horarios-acceso";

const horario: HorarioDia[] = Array.from({ length: 7 }, (_, indice) => ({
  dia: indice + 1,
  activo: indice === 0,
  desde: "08:00",
  hasta: "17:00",
}));

// El 7 de diciembre de 2026 es lunes. 15:00 UTC = 10:00 en Ecuador.
const dentro = new Date("2026-12-07T15:00:00.000Z");
const fuera = new Date("2026-12-08T01:00:00.000Z");

describe("Horario aplicado únicamente al envío de solicitudes", () => {
  it("permite crear solicitudes dentro de la franja", () => {
    expect(() => verificarSolicitudPorHorario(horario, dentro)).not.toThrow();
  });

  it("restringe solicitudes fuera de horario con una respuesta identificable", () => {
    try {
      verificarSolicitudPorHorario(horario, fuera);
      throw new Error("Se esperaba ForbiddenException");
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toEqual(expect.objectContaining({
        code: "HORARIO_SOLICITUDES_NO_PERMITIDO",
      }));
    }
  });

  it("respeta una autorización temporal vigente, incluso fuera de franja", () => {
    expect(() => verificarSolicitudPorHorario(horario, fuera, {
      permitido: true,
      hasta: new Date(fuera.getTime() + 120_000),
    })).not.toThrow();
  });

  it("impide solicitar temporalmente pero no modifica el estado de la cuenta", () => {
    expect(() => verificarSolicitudPorHorario(horario, dentro, {
      permitido: false,
      hasta: new Date(dentro.getTime() + 120_000),
    })).toThrow(ForbiddenException);
  });

  it("informa la restricción de solicitudes de dos horas y cómo contactar al administrador", () => {
    try {
      verificarSolicitudPorHorario(horario, dentro, {
        permitido: false,
        hasta: new Date(dentro.getTime() + 2 * 60 * 60_000),
      });
      throw new Error("Se esperaba ForbiddenException");
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenException);
      const respuesta = (error as ForbiddenException).getResponse();
      expect(respuesta).toEqual(expect.objectContaining({
        code: "SOLICITUDES_TEMPORALMENTE_RESTRINGIDAS",
        message: expect.stringContaining("Ponte en contacto con el administrador"),
      }));
    }
  });

  it("ignora una excepción caducada", () => {
    expect(() => verificarSolicitudPorHorario(horario, fuera, {
      permitido: true,
      hasta: new Date(fuera.getTime() - 1_000),
    })).toThrow(ForbiddenException);
  });
});
