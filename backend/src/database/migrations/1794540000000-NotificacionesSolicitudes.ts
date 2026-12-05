import { MigrationInterface, QueryRunner } from "typeorm";

export class NotificacionesSolicitudes1794540000000 implements MigrationInterface {
  name = "NotificacionesSolicitudes1794540000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "notificaciones_solicitudes" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4() PRIMARY KEY,
        "destinatario_id" uuid NOT NULL REFERENCES "usuarios"("id") ON DELETE CASCADE,
        "solicitud_id" uuid NOT NULL REFERENCES "solicitudes"("id") ON DELETE CASCADE,
        "evento" varchar(32) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "leida_at" timestamptz
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_NOTIF_SOL_DESTINATARIO_FECHA"
      ON "notificaciones_solicitudes" ("destinatario_id", "created_at", "id")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "notificaciones_solicitudes"');
  }
}
