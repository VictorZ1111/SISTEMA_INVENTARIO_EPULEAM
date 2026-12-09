import type { DataSource, EntityManager } from "typeorm";

export async function programarAvisosDelDia(db: DataSource) {
  const [resultado] = await db.query<{ generados: number }[]>(`
    WITH hoy AS (
      SELECT fecha, date_trunc('week', fecha::timestamp)::date AS semana
      FROM (SELECT (now() AT TIME ZONE 'America/Guayaquil')::date AS fecha) d
    ), resumen AS (
      INSERT INTO notificaciones_solicitudes (destinatario_id, evento, semana_stock, resumen_stock)
      SELECT destinatario.usuario_id, 'stock_resumen_semanal', h.semana,
        jsonb_agg(jsonb_build_object('productoId', p.id, 'bodegaId', b.id, 'cantidad', e.cantidad,
          'nivel', nivel_stock(e.cantidad)) ORDER BY nivel_stock(e.cantidad) DESC, p.nombre, b.nombre)
      FROM existencias e
      JOIN productos p ON p.id = e.producto_id AND p.tipo_producto = 'consumible' AND p.estado = 'activo' AND p.estado_bien <> 'baja'
      JOIN bodegas b ON b.id = e.bodega_id AND b.estado = 'activa'
      CROSS JOIN hoy h CROSS JOIN LATERAL destinatarios_stock(b.id) destinatario
      WHERE nivel_stock(e.cantidad) IN (1, 2)
      GROUP BY destinatario.usuario_id, h.semana
      ON CONFLICT DO NOTHING RETURNING id
    ), plazos AS (
      INSERT INTO notificaciones_solicitudes (destinatario_id, prestamo_id, evento, detalle_aviso)
      SELECT destinatario.id, p.id,
        CASE WHEN p.fecha_prevista = h.fecha THEN 'prestamo_vence_hoy' ELSE 'prestamo_vencido' END,
        concat('PRE-', p.numero, ' · ', p.bien, ' · ', p.destino, ' · Pendiente: ', p.cantidad - p.devuelto)
      FROM prestamos p CROSS JOIN hoy h
      JOIN usuarios destinatario ON destinatario.estado = 'activo' AND (
        (destinatario.id = p.supervisor_id AND destinatario.rol = 'supervisor') OR
        (destinatario.id = p.administrador_id AND destinatario.rol = 'administrador')
      )
      WHERE p.revertido_en IS NULL AND p.devuelto < p.cantidad AND p.fecha_prevista <= h.fecha
      ON CONFLICT DO NOTHING RETURNING id
    )
    SELECT ((SELECT count(*) FROM resumen) + (SELECT count(*) FROM plazos))::int AS generados
  `);
  return resultado.generados;
}

export async function registrarAvisoPrestamo(
  tx: EntityManager,
  destinatario: string,
  prestamoId: string,
  evento: "prestamo_entregado" | "prestamo_devuelto_parcial" | "prestamo_devuelto" | "prestamo_revertido",
  detalle: string,
) {
  await tx.query(`
    INSERT INTO notificaciones_solicitudes (destinatario_id, prestamo_id, evento, detalle_aviso)
    SELECT id, $2, $3, $4 FROM usuarios WHERE id = $1 AND estado = 'activo'
  `, [destinatario, prestamoId, evento, detalle]);
}
