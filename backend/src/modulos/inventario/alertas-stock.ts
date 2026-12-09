import type { EntityManager } from "typeorm";

/** Los movimientos y los cambios de visibilidad usan los mismos ciclos que los disparadores de existencias. */
export async function evaluarAlertaStockInventarioGeneral(
  administrador: EntityManager,
  productoId: string,
): Promise<void> {
  await administrador.query(
    `SELECT evaluar_alerta_bodega(id, $1) FROM bodegas WHERE tipo = 'inventario_general' AND estado = 'activa'`,
    [productoId],
  );
}
