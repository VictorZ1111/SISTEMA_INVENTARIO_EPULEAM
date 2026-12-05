import type { MigrationInterface, QueryRunner } from "typeorm";

export class CorreoNotificaciones1794560000000 implements MigrationInterface {
  name = "CorreoNotificaciones1794560000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "notificaciones_solicitudes"
        ADD COLUMN "correo_proximo_intento" timestamptz,
        ADD COLUMN "correo_intentos" smallint NOT NULL DEFAULT 0,
        ADD COLUMN "correo_aceptado_at" timestamptz,
        ADD COLUMN "correo_resultado" varchar(32)
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_NOTIF_CORREO_PENDIENTE"
      ON "notificaciones_solicitudes" ("correo_proximo_intento")
      WHERE "correo_proximo_intento" IS NOT NULL
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "IDX_NOTIF_CORREO_PENDIENTE"');
    await queryRunner.query(`
      ALTER TABLE "notificaciones_solicitudes" DROP COLUMN "correo_proximo_intento",
        DROP COLUMN "correo_intentos", DROP COLUMN "correo_aceptado_at", DROP COLUMN "correo_resultado"
    `);
  }
}
