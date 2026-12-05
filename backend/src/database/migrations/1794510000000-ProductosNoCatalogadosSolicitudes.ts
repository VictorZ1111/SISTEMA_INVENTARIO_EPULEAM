import { MigrationInterface, QueryRunner } from "typeorm";

/** Adición no destructiva: las solicitudes y detalles actuales permanecen intactos. */
export class ProductosNoCatalogadosSolicitudes1794510000000 implements MigrationInterface {
  name = "ProductosNoCatalogadosSolicitudes1794510000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "solicitud_productos_no_catalogados" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "solicitud_id" uuid NOT NULL,
        "nombre_solicitado" varchar(160) NOT NULL,
        "unidad" varchar(30) NOT NULL,
        "cantidad_solicitada" numeric(12,3) NOT NULL,
        "observacion" varchar(300),
        "estado" varchar(16) NOT NULL DEFAULT 'pendiente',
        CONSTRAINT "PK_SOLICITUD_PRODUCTOS_NO_CATALOGO" PRIMARY KEY ("id"),
        CONSTRAINT "FK_SOLICITUD_PRODUCTOS_NO_CATALOGO_SOLICITUD"
          FOREIGN KEY ("solicitud_id") REFERENCES "solicitudes"("id") ON DELETE RESTRICT,
        CONSTRAINT "CHK_SOLICITUD_PRODUCTOS_NO_CATALOGO_CANTIDAD"
          CHECK ("cantidad_solicitada" > 0),
        CONSTRAINT "CHK_SOLICITUD_PRODUCTOS_NO_CATALOGO_ESTADO"
          CHECK ("estado" IN ('pendiente', 'rechazado', 'vinculado'))
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_SOLICITUD_PRODUCTOS_NO_CATALOGO_SOLICITUD"
      ON "solicitud_productos_no_catalogados" ("solicitud_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Evita perder descripciones de productos solicitados al revertir.
    const [{ total }] = await queryRunner.query(`
      SELECT COUNT(*)::int AS total FROM "solicitud_productos_no_catalogados"
    `);
    if (Number(total) > 0) {
      throw new Error("No se puede revertir: hay solicitudes de productos no registrados. Conserva los datos.");
    }
    await queryRunner.query(`DROP INDEX "IDX_SOLICITUD_PRODUCTOS_NO_CATALOGO_SOLICITUD"`);
    await queryRunner.query(`DROP TABLE "solicitud_productos_no_catalogados"`);
  }
}
