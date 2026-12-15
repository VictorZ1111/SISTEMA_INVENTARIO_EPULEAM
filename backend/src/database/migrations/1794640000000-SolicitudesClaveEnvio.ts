import type { MigrationInterface, QueryRunner } from "typeorm";

export class SolicitudesClaveEnvio1794640000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE solicitudes ADD COLUMN clave_envio uuid;
      CREATE UNIQUE INDEX "UQ_SOLICITUDES_CLAVE_ENVIO"
        ON solicitudes (usuario_solicitante_id, clave_envio)
        WHERE clave_envio IS NOT NULL;
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP INDEX "UQ_SOLICITUDES_CLAVE_ENVIO";
      ALTER TABLE solicitudes DROP COLUMN clave_envio;
    `);
  }
}
