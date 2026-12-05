import { ConflictException, NotFoundException } from "@nestjs/common";
import type { DataSource } from "typeorm";
import { UnidadesController } from "./unidades.controller";

describe("Administración de unidades de medida", () => {
  const datos = { nombre: "Galón", abreviatura: "gal", decimales: true };
  const query = jest.fn();
  const db = { query, transaction: (fn: (m: { query: typeof query }) => unknown) => fn({ query }) } as unknown as DataSource;
  const controller = new UnidadesController(db);
  beforeEach(() => query.mockReset());

  it("genera el identificador internamente y no exige estado", async () => {
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockImplementationOnce((_sql, args) => Promise.resolve([{ codigo: args[0], ...datos }]));
    const unidad = await controller.crear(datos);
    expect(unidad.codigo).toMatch(/^[0-9a-f-]{36}$/);
    expect(query.mock.calls[2][1].slice(1)).toEqual(["Galón", "gal", true]);
  });
  it("rechaza nombres o abreviaturas duplicados", async () => {
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ codigo: "gal" }]);
    await expect(controller.crear(datos)).rejects.toThrow(ConflictException);
    expect(query).toHaveBeenCalledTimes(2);
  });
  it("rechaza cambiar la precisión de una unidad utilizada", async () => {
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ decimales: false }]).mockResolvedValueOnce([{ usado: true }]);
    await expect(controller.editar("gal", datos)).rejects.toThrow(ConflictException);
  });
  it("elimina una unidad sin referencias", async () => {
    query.mockResolvedValueOnce([{ codigo: "gal" }]);
    await expect(controller.eliminar("gal")).resolves.toBeUndefined();
    expect(query.mock.calls[0][1]).toEqual(["gal"]);
  });
  it("protege la unidad predeterminada", async () => {
    await expect(controller.eliminar("Unidad")).rejects.toThrow(ConflictException);
    expect(query).not.toHaveBeenCalled();
  });
  it("rechaza eliminar una unidad en uso por integridad referencial", async () => {
    query.mockRejectedValueOnce({ driverError: { code: "23503" } });
    await expect(controller.eliminar("kg")).rejects.toThrow("asociada a bienes o solicitudes");
  });
  it("informa si la unidad ya no existe", async () => {
    query.mockResolvedValueOnce([]);
    await expect(controller.eliminar("gal")).rejects.toThrow(NotFoundException);
  });
});
