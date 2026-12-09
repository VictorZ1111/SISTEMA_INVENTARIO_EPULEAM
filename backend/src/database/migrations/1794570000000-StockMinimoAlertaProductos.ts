import type { MigrationInterface, QueryRunner } from "typeorm";

export class StockMinimoAlertaProductos1794570000000 implements MigrationInterface {
  name = "StockMinimoAlertaProductos1794570000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "productos"
        ADD COLUMN "stock_minimo" numeric(15,3),
        ADD COLUMN "alerta_stock_activa" boolean NOT NULL DEFAULT false
    `);
    await queryRunner.query(`
      ALTER TABLE "productos"
        ADD CONSTRAINT "CHK_PRODUCTOS_STOCK_MINIMO"
        CHECK ("stock_minimo" IS NULL OR "stock_minimo" >= 0)
    `);
    await queryRunner.query(`
      ALTER TABLE "notificaciones_solicitudes"
        ADD COLUMN "producto_id" uuid,
        ADD COLUMN "stock_actual" numeric(15,3),
        ADD COLUMN "stock_minimo" numeric(15,3)
    `);
    await queryRunner.query(`
      ALTER TABLE "notificaciones_solicitudes"
        ADD CONSTRAINT "FK_NOTIF_SOL_PRODUCTO"
        FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE CASCADE
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_NOTIF_SOL_PRODUCTO"
      ON "notificaciones_solicitudes" ("producto_id")
      WHERE "producto_id" IS NOT NULL
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "IDX_NOTIF_SOL_PRODUCTO"');
    await queryRunner.query(`
      ALTER TABLE "notificaciones_solicitudes"
        DROP CONSTRAINT "FK_NOTIF_SOL_PRODUCTO",
        DROP COLUMN "producto_id",
        DROP COLUMN "stock_actual",
        DROP COLUMN "stock_minimo"
    `);
    await queryRunner.query(`
      ALTER TABLE "productos"
        DROP CONSTRAINT "CHK_PRODUCTOS_STOCK_MINIMO",
        DROP COLUMN "stock_minimo",
        DROP COLUMN "alerta_stock_activa"
    `);
  }
}
