import type { MigrationInterface, QueryRunner } from "typeorm";

export class AlertasSoloConsumibles1794620000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE OR REPLACE FUNCTION evaluar_alerta_bodega(p_bodega uuid, p_producto uuid) RETURNS void
      LANGUAGE plpgsql AS $$
      DECLARE
        disponible numeric(15,3);
        etapa_nueva smallint;
        etapa_guardada smallint;
      BEGIN
        SELECT e.cantidad INTO disponible
        FROM existencias e JOIN productos p ON p.id = e.producto_id JOIN bodegas b ON b.id = e.bodega_id
        WHERE e.bodega_id = p_bodega AND e.producto_id = p_producto
          AND p.tipo_producto = 'consumible' AND p.estado = 'activo' AND p.estado_bien <> 'baja' AND b.estado = 'activa';

        IF NOT FOUND OR disponible > 15 THEN
          DELETE FROM ciclos_alerta_bodega WHERE bodega_id = p_bodega AND producto_id = p_producto;
          RETURN;
        END IF;
        etapa_nueva := nivel_stock(disponible);
        IF etapa_nueva = 0 THEN RETURN; END IF;

        INSERT INTO ciclos_alerta_bodega (bodega_id, producto_id, etapa)
        VALUES (p_bodega, p_producto, etapa_nueva)
        ON CONFLICT (bodega_id, producto_id) DO UPDATE SET etapa = EXCLUDED.etapa
        WHERE ciclos_alerta_bodega.etapa < EXCLUDED.etapa
        RETURNING etapa INTO etapa_guardada;

        IF etapa_guardada IS NULL THEN RETURN; END IF;

        INSERT INTO notificaciones_solicitudes (destinatario_id, producto_id, bodega_id, stock_actual, evento)
        SELECT d.usuario_id, p_producto, p_bodega, disponible,
          CASE etapa_guardada WHEN 3 THEN 'stock_agotado' WHEN 2 THEN 'stock_critico' ELSE 'stock_bajo' END
        FROM destinatarios_stock(p_bodega) d;
      END $$;
    `);
  }

  async down(): Promise<void> {
    throw new Error("Reactivar avisos de no consumibles requiere una migración explícita.");
  }
}
