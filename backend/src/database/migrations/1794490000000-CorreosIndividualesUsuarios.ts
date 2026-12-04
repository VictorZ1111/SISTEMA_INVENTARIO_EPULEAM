import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Los correos compartidos heredados se migran mediante la edición de cada usuario.
 * No cambiar correos antiguos automáticamente: podría dejar trabajadores sin acceso.
 * El índice evita condiciones de carrera al crear/editar correos individuales.
 */
export class CorreosIndividualesUsuarios1794490000000 implements MigrationInterface {
  name = "CorreosIndividualesUsuarios1794490000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_USUARIOS_CORREO_INDIVIDUAL"
      ON "usuarios" (LOWER(TRIM("correo")))
      WHERE LOWER(TRIM("correo")) NOT IN (
        'administrador@epuleam.com',
        'supervisor@epuleam.com',
        'responsable@epuleam.com'
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IF EXISTS "UQ_USUARIOS_CORREO_INDIVIDUAL"');
  }
}
