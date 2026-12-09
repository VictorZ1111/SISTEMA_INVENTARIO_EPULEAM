import type { MigrationInterface, QueryRunner } from "typeorm";

export class AlertasPorUbicacion1794600000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE notificaciones_solicitudes ADD COLUMN bodega_id uuid REFERENCES bodegas(id);
      INSERT INTO usuario_bodega (usuario_id, bodega_id, tipo_asignacion)
      SELECT ub.usuario_id, padre.id, ub.tipo_asignacion
      FROM usuario_bodega ub JOIN bodegas auxiliar ON auxiliar.id = ub.bodega_id
      JOIN bodegas padre ON padre.id = auxiliar.bodega_padre_id
      WHERE ub.tipo_asignacion = 'responsable'
        AND (auxiliar.nombre, padre.nombre) IN (
          ('Sucursal Oficina', 'Bodega Oficina'), ('Sucursal Limpieza', 'Bodega Limpieza')
        )
      ON CONFLICT DO NOTHING;

      CREATE TABLE ciclos_alerta_bodega (
        bodega_id uuid NOT NULL REFERENCES bodegas(id) ON DELETE CASCADE,
        producto_id uuid NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
        etapa smallint NOT NULL CHECK (etapa BETWEEN 0 AND 2),
        PRIMARY KEY (bodega_id, producto_id)
      );

      CREATE FUNCTION evaluar_alerta_bodega(p_bodega uuid, p_producto uuid) RETURNS void
      LANGUAGE plpgsql AS $$
      DECLARE
        ubicacion bodegas%ROWTYPE;
        disponible numeric(15,3);
        minimo numeric(15,3);
        etapa_nueva smallint;
        etapa_guardada smallint;
      BEGIN
        SELECT * INTO ubicacion FROM bodegas WHERE id = p_bodega AND estado = 'activa';
        IF NOT FOUND OR ubicacion.tipo = 'inventario_general' THEN RETURN; END IF;
        SELECT e.cantidad, p.stock_minimo
          INTO disponible, minimo
          FROM existencias e JOIN productos p ON p.id = e.producto_id
          WHERE e.bodega_id = p_bodega AND e.producto_id = p_producto
            AND p.estado = 'activo' AND p.estado_bien <> 'baja';
        etapa_nueva := CASE WHEN minimo IS NULL OR disponible > minimo THEN 0
          WHEN disponible <= 0 THEN 2 ELSE 1 END;

        INSERT INTO ciclos_alerta_bodega (bodega_id, producto_id, etapa)
        VALUES (p_bodega, p_producto, etapa_nueva)
        ON CONFLICT (bodega_id, producto_id) DO UPDATE SET etapa = EXCLUDED.etapa
        WHERE ciclos_alerta_bodega.etapa <> EXCLUDED.etapa
          AND (EXCLUDED.etapa = 0 OR EXCLUDED.etapa > ciclos_alerta_bodega.etapa)
        RETURNING etapa INTO etapa_guardada;

        IF etapa_guardada IS NULL OR etapa_guardada = 0 THEN RETURN; END IF;

        INSERT INTO notificaciones_solicitudes
          (destinatario_id, producto_id, bodega_id, stock_actual, stock_minimo, evento)
        SELECT DISTINCT u.id, p_producto, p_bodega, disponible, minimo,
          CASE WHEN etapa_guardada = 2 THEN 'stock_agotado' ELSE 'stock_bajo' END
        FROM usuarios u
        WHERE u.estado = 'activo' AND (
          (u.rol = 'supervisor' AND (
            (ubicacion.tipo = 'stock_supervisor' AND ubicacion.supervisor_id = u.id)
            OR (ubicacion.tipo IN ('principal', 'sucursal') AND EXISTS (
              SELECT 1 FROM usuario_bodega ub WHERE ub.usuario_id = u.id AND ub.tipo_asignacion = 'supervisor'
                AND ub.bodega_id IN (ubicacion.id, ubicacion.bodega_padre_id)
            ))
          )) OR
          (u.rol = 'responsable' AND ubicacion.tipo IN ('sucursal', 'principal') AND EXISTS (
            SELECT 1 FROM usuario_bodega ub JOIN bodegas asignada ON asignada.id = ub.bodega_id
            WHERE ub.usuario_id = u.id AND ub.tipo_asignacion = 'responsable' AND asignada.estado = 'activa'
              AND (asignada.id = ubicacion.id OR (
                ubicacion.nombre IN ('Bodega Oficina', 'Bodega Limpieza')
                AND asignada.bodega_padre_id = ubicacion.id
                AND asignada.nombre IN ('Sucursal Oficina', 'Sucursal Limpieza')
              ))
          ))
        );
      END $$;

      CREATE FUNCTION alertar_cambio_existencia() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        PERFORM evaluar_alerta_bodega(NEW.bodega_id, NEW.producto_id);
        RETURN NULL;
      END $$;

      CREATE CONSTRAINT TRIGGER alertas_cambio_existencia
        AFTER INSERT OR UPDATE OF cantidad ON existencias
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION alertar_cambio_existencia();

      CREATE FUNCTION alertar_cambio_producto() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        PERFORM evaluar_alerta_bodega(e.bodega_id, e.producto_id)
          FROM existencias e WHERE e.producto_id = NEW.id ORDER BY e.bodega_id;
        RETURN NULL;
      END $$;

      CREATE CONSTRAINT TRIGGER alertas_cambio_producto
        AFTER UPDATE OF stock_minimo, estado, estado_bien ON productos
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION alertar_cambio_producto();
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP TRIGGER alertas_cambio_producto ON productos;
      DROP TRIGGER alertas_cambio_existencia ON existencias;
      DROP FUNCTION alertar_cambio_producto();
      DROP FUNCTION alertar_cambio_existencia();
      DROP FUNCTION evaluar_alerta_bodega(uuid, uuid);
      DROP TABLE ciclos_alerta_bodega;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM notificaciones_solicitudes WHERE bodega_id IS NOT NULL) THEN
          RAISE EXCEPTION 'Las alertas por ubicación ya contienen historial y no se pueden retirar.';
        END IF;
      END $$;
      ALTER TABLE notificaciones_solicitudes DROP COLUMN bodega_id;
    `);
  }
}
