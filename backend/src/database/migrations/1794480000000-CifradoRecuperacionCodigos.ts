import { MigrationInterface, QueryRunner } from "typeorm";

/** Guarda una copia cifrada recuperable; no modifica los hashes de autenticación existentes. */
export class CifradoRecuperacionCodigos1794480000000 implements MigrationInterface {
  name = "CifradoRecuperacionCodigos1794480000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "usuarios" ADD COLUMN IF NOT EXISTS "codigo_acceso_cifrado" text NULL`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "usuarios" DROP COLUMN IF EXISTS "codigo_acceso_cifrado"`,
    );
  }
}
