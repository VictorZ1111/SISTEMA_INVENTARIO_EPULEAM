import { MigrationInterface, QueryRunner } from "typeorm";

/** No modifica correos, códigos de acceso, roles, horarios ni relaciones existentes. */
export class ProteccionIntentosLogin1794500000000 implements MigrationInterface {
  name = "ProteccionIntentosLogin1794500000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "usuarios"
      ADD COLUMN IF NOT EXISTS "intentos_fallidos_login" integer NOT NULL DEFAULT 0
    `);
    await queryRunner.query(`
      ALTER TABLE "usuarios"
      ADD COLUMN IF NOT EXISTS "bloqueado_hasta_login" timestamptz NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "usuarios"
      ADD CONSTRAINT "CHK_USUARIOS_INTENTOS_LOGIN_NO_NEGATIVOS"
      CHECK ("intentos_fallidos_login" >= 0)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "usuarios"
      DROP CONSTRAINT IF EXISTS "CHK_USUARIOS_INTENTOS_LOGIN_NO_NEGATIVOS"
    `);
    await queryRunner.query(`
      ALTER TABLE "usuarios"
      DROP COLUMN IF EXISTS "bloqueado_hasta_login"
    `);
    await queryRunner.query(`
      ALTER TABLE "usuarios"
      DROP COLUMN IF EXISTS "intentos_fallidos_login"
    `);
  }
}
