import type { MigrationInterface, QueryRunner } from "typeorm";

export class Prestamos1794580000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query("ALTER TYPE tipo_movimiento_enum ADD VALUE IF NOT EXISTS 'prestamo'");
    await q.query("ALTER TYPE tipo_movimiento_enum ADD VALUE IF NOT EXISTS 'devolucion_prestamo'");
    await q.query(`
      CREATE TABLE prestamos (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        numero integer GENERATED ALWAYS AS IDENTITY UNIQUE,
        producto_id uuid NOT NULL REFERENCES productos(id),
        origen_id uuid NOT NULL REFERENCES bodegas(id),
        destino_id uuid NOT NULL REFERENCES bodegas(id),
        administrador_id uuid NOT NULL REFERENCES usuarios(id),
        supervisor_id uuid NOT NULL REFERENCES usuarios(id),
        bien varchar(150) NOT NULL,
        codigo varchar(60) NOT NULL,
        unidad varchar(60) NOT NULL,
        atributos jsonb NOT NULL,
        origen varchar(120) NOT NULL,
        destino varchar(120) NOT NULL,
        entregante varchar(120) NOT NULL,
        receptor varchar(120) NOT NULL,
        cantidad integer NOT NULL CHECK (cantidad > 0),
        devuelto integer NOT NULL DEFAULT 0 CHECK (devuelto >= 0 AND devuelto <= cantidad),
        fecha_prevista date NOT NULL,
        observacion varchar(255) NOT NULL DEFAULT '',
        creado_en timestamptz NOT NULL DEFAULT now(),
        revertido_en timestamptz
      )
    `);
    await q.query("CREATE INDEX idx_prestamos_supervisor ON prestamos (supervisor_id, creado_en DESC)");
    await q.query("CREATE INDEX idx_prestamos_producto ON prestamos (producto_id)");
  }

  async down(q: QueryRunner): Promise<void> {
    const [datos] = await q.query("SELECT EXISTS (SELECT 1 FROM prestamos) AS existen");
    if (datos.existen) throw new Error("Existen préstamos registrados. Conserva su historial.");
    await q.query("DROP TABLE prestamos");
    await q.query("ALTER TYPE tipo_movimiento_enum RENAME TO tipo_movimiento_enum_prestamos");
    await q.query("CREATE TYPE tipo_movimiento_enum AS ENUM ('entrada','transferencia','modificacion','baja','salida','ajuste','devolucion')");
    await q.query("ALTER TABLE movimientos ALTER COLUMN tipo TYPE tipo_movimiento_enum USING tipo::text::tipo_movimiento_enum");
    await q.query("DROP TYPE tipo_movimiento_enum_prestamos");
  }
}
