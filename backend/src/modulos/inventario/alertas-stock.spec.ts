import type { EntityManager } from "typeorm";
import { evaluarAlertaStockInventarioGeneral } from "./alertas-stock";

describe("Alertas automáticas de Inventario General", () => {
  it("evalúa en la misma transacción y restringe la ubicación a Inventario General activo", async () => {
    const query = jest.fn().mockResolvedValue([]);
    await evaluarAlertaStockInventarioGeneral({ query } as unknown as EntityManager, "producto");
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("tipo = 'inventario_general' AND estado = 'activa'"),
      ["producto"],
    );
  });
});
