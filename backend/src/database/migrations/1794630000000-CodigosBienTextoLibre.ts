import type { MigrationInterface, QueryRunner } from "typeorm";

export class CodigosBienTextoLibre1794630000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE productos DROP CONSTRAINT "UQ_PRODUCTOS_CODIGO";
      DROP INDEX "IDX_PRODUCTOS_CODIGO_NORMALIZADO";
      ALTER TABLE productos
        ALTER COLUMN codigo TYPE text,
        ALTER COLUMN codigo_uleam TYPE text;
      ALTER TABLE prestamos ALTER COLUMN codigo TYPE text;
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE prestamos ALTER COLUMN codigo TYPE varchar(60);
      ALTER TABLE productos
        ALTER COLUMN codigo TYPE varchar(40),
        ALTER COLUMN codigo_uleam TYPE varchar(60);
      ALTER TABLE productos ADD CONSTRAINT "UQ_PRODUCTOS_CODIGO" UNIQUE (codigo);
      CREATE UNIQUE INDEX "IDX_PRODUCTOS_CODIGO_NORMALIZADO" ON productos (LOWER(TRIM(codigo)));
    `);
  }
}
