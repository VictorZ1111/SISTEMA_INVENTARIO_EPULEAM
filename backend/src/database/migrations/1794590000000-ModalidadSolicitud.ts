import type { MigrationInterface, QueryRunner } from "typeorm";

export class ModalidadSolicitud1794590000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE solicitudes ADD COLUMN modalidad varchar(20) NOT NULL DEFAULT 'transferencia'
      CHECK (modalidad IN ('transferencia', 'prestamo'))`);
    await q.query("ALTER TABLE prestamos ADD COLUMN solicitud_id uuid REFERENCES solicitudes(id)");
    await q.query("CREATE INDEX idx_prestamos_solicitud ON prestamos (solicitud_id) WHERE solicitud_id IS NOT NULL");
  }

  async down(q: QueryRunner): Promise<void> {
    const [fila] = await q.query("SELECT EXISTS (SELECT 1 FROM solicitudes WHERE modalidad = 'prestamo') AS existen");
    if (fila.existen) throw new Error("Existen solicitudes de préstamo. Conserva su historial.");
    await q.query("ALTER TABLE prestamos DROP COLUMN solicitud_id");
    await q.query("ALTER TABLE solicitudes DROP COLUMN modalidad");
  }
}
