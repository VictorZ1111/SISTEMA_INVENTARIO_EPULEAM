import { MigrationInterface, QueryRunner } from "typeorm";

export class VincularBienesManualSolicitud1794530000000 implements MigrationInterface {
  name = "VincularBienesManualSolicitud1794530000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "solicitud_productos_no_catalogados"
        ADD COLUMN "detalle_vinculado_id" uuid,
        ADD CONSTRAINT "FK_SOLICITUD_MANUAL_DETALLE_VINCULADO"
          FOREIGN KEY ("detalle_vinculado_id") REFERENCES "solicitud_detalles"("id") ON DELETE RESTRICT
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const [vinculacion] = await queryRunner.query(`
      SELECT 1 FROM "solicitud_productos_no_catalogados" WHERE "detalle_vinculado_id" IS NOT NULL LIMIT 1
    `);
    if (vinculacion) {
      throw new Error("Hay bienes vinculados a detalles de solicitudes. La reversión perdería su trazabilidad.");
    }
    await queryRunner.query(`
      ALTER TABLE "solicitud_productos_no_catalogados"
        DROP CONSTRAINT "FK_SOLICITUD_MANUAL_DETALLE_VINCULADO",
        DROP COLUMN "detalle_vinculado_id"
    `);
  }
}
