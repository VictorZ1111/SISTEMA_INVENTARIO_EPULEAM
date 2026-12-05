import type { MigrationInterface, QueryRunner } from "typeorm";

export class AmpliarNotificaciones1794550000000 implements MigrationInterface {
  name = "AmpliarNotificaciones1794550000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "notificaciones_solicitudes" ALTER COLUMN "solicitud_id" DROP NOT NULL
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_NOTIF_EDICION_NO_LEIDA"
      ON "notificaciones_solicitudes" ("destinatario_id", "solicitud_id", "evento")
      WHERE "leida_at" IS NULL AND "evento" IN ('editada_responsable', 'editada_supervisor')
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const [avisoNuevo] = await queryRunner.query(`
      SELECT 1 FROM "notificaciones_solicitudes"
      WHERE "solicitud_id" IS NULL OR "evento" IN ('editada_responsable', 'editada_supervisor')
      LIMIT 1
    `);
    if (avisoNuevo) {
      throw new Error("La reversión eliminaría notificaciones de la nueva etapa.");
    }
    await queryRunner.query('DROP INDEX "UQ_NOTIF_EDICION_NO_LEIDA"');
    await queryRunner.query(`
      ALTER TABLE "notificaciones_solicitudes" ALTER COLUMN "solicitud_id" SET NOT NULL
    `);
  }
}
