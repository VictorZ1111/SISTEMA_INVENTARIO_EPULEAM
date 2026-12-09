import type { MigrationInterface, QueryRunner } from "typeorm";

export class AvisosAutomaticos1794610000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE notificaciones_solicitudes
        ADD COLUMN prestamo_id uuid REFERENCES prestamos(id),
        ADD COLUMN detalle_aviso text,
        ADD COLUMN semana_stock date,
        ADD COLUMN resumen_stock jsonb;
      CREATE UNIQUE INDEX uq_aviso_resumen_semanal ON notificaciones_solicitudes (destinatario_id, semana_stock);
      CREATE UNIQUE INDEX uq_aviso_plazo_prestamo ON notificaciones_solicitudes (destinatario_id, prestamo_id, evento)
        WHERE evento IN ('prestamo_vence_hoy', 'prestamo_vencido');

      CREATE FUNCTION nivel_stock(p_cantidad numeric) RETURNS smallint
      LANGUAGE sql IMMUTABLE STRICT AS $$
        SELECT (CASE WHEN p_cantidad = 0 THEN 3 WHEN p_cantidad BETWEEN 1 AND 3 THEN 2
          WHEN p_cantidad BETWEEN 10 AND 15 THEN 1 ELSE 0 END)::smallint
      $$;

      CREATE FUNCTION destinatarios_stock(p_bodega uuid) RETURNS TABLE (usuario_id uuid)
      LANGUAGE sql STABLE AS $$
        SELECT DISTINCT u.id
        FROM bodegas b CROSS JOIN usuarios u
        WHERE b.id = p_bodega AND b.estado = 'activa' AND u.estado = 'activo' AND (
          (b.tipo = 'inventario_general' AND u.rol = 'administrador')
          OR (u.rol = 'supervisor' AND (
            (b.tipo = 'stock_supervisor' AND b.supervisor_id = u.id)
            OR (b.tipo IN ('principal', 'sucursal') AND EXISTS (
              SELECT 1 FROM usuario_bodega ub JOIN bodegas asignada ON asignada.id = ub.bodega_id
              WHERE ub.usuario_id = u.id AND ub.tipo_asignacion = 'supervisor'
                AND asignada.estado = 'activa' AND ub.bodega_id IN (b.id, b.bodega_padre_id)
            ))
          ))
          OR (u.rol = 'responsable' AND b.tipo IN ('principal', 'sucursal') AND EXISTS (
            SELECT 1 FROM usuario_bodega ub JOIN bodegas asignada ON asignada.id = ub.bodega_id
            WHERE ub.usuario_id = u.id AND ub.tipo_asignacion = 'responsable' AND asignada.estado = 'activa'
              AND (asignada.id = b.id OR (
                b.nombre IN ('Bodega Oficina', 'Bodega Limpieza')
                AND asignada.bodega_padre_id = b.id
                AND asignada.nombre IN ('Sucursal Oficina', 'Sucursal Limpieza')
              ))
          ))
        )
      $$;

      ALTER TABLE ciclos_alerta_bodega DROP CONSTRAINT ciclos_alerta_bodega_etapa_check;
      ALTER TABLE ciclos_alerta_bodega ADD CONSTRAINT ciclos_alerta_bodega_etapa_check CHECK (etapa BETWEEN 0 AND 3);
      DELETE FROM ciclos_alerta_bodega;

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
          AND p.estado = 'activo' AND p.estado_bien <> 'baja' AND b.estado = 'activa';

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
    throw new Error("Los avisos por bandas y préstamos comparten historial. Usa una migración correctiva.");
  }
}
