import type { MigrationInterface, QueryRunner } from "typeorm";

export class NumeracionDocumentos1794650000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE SEQUENCE numero_reporte_seq;
      CREATE TABLE numeros_actas (
        registro_id uuid PRIMARY KEY,
        numero bigint GENERATED ALWAYS AS IDENTITY UNIQUE
      );
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE numeros_actas; DROP SEQUENCE numero_reporte_seq;`);
  }
}
