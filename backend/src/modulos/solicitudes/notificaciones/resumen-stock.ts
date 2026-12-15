import type { DataSource } from "typeorm";

export interface LineaResumenStock {
  codigo: string;
  bien: string;
  ubicacion: string;
  unidad: string;
  cantidad: number;
  nivel: 1 | 2;
}

export function obtenerResumenStockVisible(db: DataSource, avisoId: string, usuarioId: string) {
  return db.query<LineaResumenStock[]>(`
    SELECT p.codigo, p.nombre AS bien, CASE WHEN b.tipo = 'stock_supervisor'
        THEN concat_ws(' · ', 'Stock del supervisor', area.nombre)
        ELSE b.nombre END AS ubicacion, p.unidad,
      datos.cantidad::float8 AS cantidad, datos.nivel
    FROM notificaciones_solicitudes n
    CROSS JOIN LATERAL jsonb_to_recordset(n.resumen_stock)
      AS datos("productoId" uuid, "bodegaId" uuid, cantidad numeric, nivel integer)
    JOIN productos p ON p.id = datos."productoId" AND p.tipo_producto = 'consumible' AND p.estado = 'activo' AND p.estado_bien <> 'baja'
    JOIN bodegas b ON b.id = datos."bodegaId"
    LEFT JOIN bodegas area ON area.id = b.bodega_padre_id
    WHERE n.id = $1 AND n.destinatario_id = $2 AND n.evento = 'stock_resumen_semanal'
      AND EXISTS (SELECT 1 FROM destinatarios_stock(b.id) d WHERE d.usuario_id = $2)
    ORDER BY datos.nivel DESC, p.nombre, b.nombre
  `, [avisoId, usuarioId]);
}
