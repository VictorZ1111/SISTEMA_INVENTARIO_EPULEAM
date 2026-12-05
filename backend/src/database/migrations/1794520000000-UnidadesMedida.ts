import { MigrationInterface, QueryRunner } from "typeorm";

export class UnidadesMedida1794520000000 implements MigrationInterface {
  name = "UnidadesMedida1794520000000";
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE unidades_medida (
      codigo varchar(60) PRIMARY KEY, nombre varchar(80) NOT NULL,
      abreviatura varchar(20) NOT NULL, decimales boolean NOT NULL DEFAULT false,
      activa boolean NOT NULL DEFAULT true
    )`);
    await q.query(`INSERT INTO unidades_medida (codigo,nombre,abreviatura,decimales) VALUES
        ('Unidad','Unidad','ud.',false),
        ('kg','Kilogramo','kg',true),
        ('g','Gramo','g',true),
        ('L','Litro','L',true),
        ('mL','Mililitro','mL',true),
        ('Paquete','Paquete','paq.',false),
        ('Caja','Caja','caja',false),
        ('Bolsa','Bolsa','bolsa',false),
        ('Saco','Saco','saco',false),
        ('Botella','Botella','bot.',false),
        ('Metro','Metro','m',true),
        ('Rollo','Rollo','rollo',false),
        ('Par','Par','par',false),
        ('Docena','Docena','doc.',false),
        ('Resma','Resma','resma',false)
    `);
    // No inferir unidades ni convertir cantidades existentes.
    await q.query(`INSERT INTO unidades_medida (codigo,nombre,abreviatura,decimales)
      SELECT unidad, unidad, left(unidad,20), true FROM (
        SELECT unidad FROM productos UNION SELECT unidad FROM solicitud_productos_no_catalogados
      ) u WHERE trim(unidad) <> '' ON CONFLICT DO NOTHING`);
    await q.query(`UPDATE productos SET unidad='Unidad' WHERE trim(unidad)=''`);
    await q.query(`UPDATE solicitud_productos_no_catalogados SET unidad='Unidad' WHERE trim(unidad)=''`);
    await q.query(`ALTER TABLE productos ADD CONSTRAINT fk_productos_unidad_medida FOREIGN KEY (unidad) REFERENCES unidades_medida(codigo)`);
    await q.query(`ALTER TABLE solicitud_productos_no_catalogados ALTER COLUMN unidad TYPE varchar(60)`);
    await q.query(`ALTER TABLE solicitud_productos_no_catalogados ADD CONSTRAINT fk_manual_unidad_medida FOREIGN KEY (unidad) REFERENCES unidades_medida(codigo)`);
    await q.query(`ALTER TABLE existencias ALTER COLUMN cantidad TYPE numeric(15,3)`);
    await q.query(`ALTER TABLE movimientos ALTER COLUMN cantidad TYPE numeric(15,3), ALTER COLUMN cantidad_anterior TYPE numeric(15,3), ALTER COLUMN cantidad_nueva TYPE numeric(15,3)`);
    await q.query(`ALTER TABLE solicitud_detalles ALTER COLUMN cantidad_solicitada TYPE numeric(15,3), ALTER COLUMN cantidad_entregada TYPE numeric(15,3), ALTER COLUMN cantidad_rechazada TYPE numeric(15,3), ALTER COLUMN cantidad_pendiente TYPE numeric(15,3)`);
    // La base protege la precisión incluso ante escrituras concurrentes o directas.
    await q.query(`CREATE FUNCTION validar_medida_cantidad() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE medida varchar(60); permite boolean; valor numeric; datos jsonb;
      BEGIN
        IF TG_TABLE_NAME = 'solicitud_productos_no_catalogados' THEN medida := NEW.unidad;
        ELSE
          IF NEW.producto_id IS NULL THEN RETURN NEW; END IF;
          SELECT unidad INTO medida FROM productos WHERE id=NEW.producto_id FOR SHARE;
        END IF;
        SELECT decimales INTO permite FROM unidades_medida WHERE codigo=medida FOR SHARE;
        IF permite IS NULL THEN RAISE EXCEPTION 'Unidad de medida no válida' USING ERRCODE='23514'; END IF;
        IF NOT permite THEN
          datos := to_jsonb(NEW);
          FOR valor IN SELECT value::numeric FROM jsonb_each_text(datos)
            WHERE key IN ('cantidad','cantidad_anterior','cantidad_nueva','cantidad_solicitada','cantidad_entregada','cantidad_rechazada','cantidad_pendiente') AND value IS NOT NULL
          LOOP
            IF valor <> trunc(valor) THEN RAISE EXCEPTION 'La unidad requiere cantidades enteras' USING ERRCODE='23514'; END IF;
          END LOOP;
        END IF;
        RETURN NEW;
      END; $$`);
    for (const tabla of ['existencias','movimientos','solicitud_detalles','solicitud_productos_no_catalogados']) {
      const campos = tabla === 'solicitud_productos_no_catalogados' ? 'unidad,cantidad_solicitada' : tabla === 'solicitud_detalles' ? 'producto_id,cantidad_solicitada,cantidad_entregada,cantidad_rechazada,cantidad_pendiente' : tabla === 'movimientos' ? 'producto_id,cantidad,cantidad_anterior,cantidad_nueva' : 'producto_id,cantidad';
      await q.query(`CREATE TRIGGER validar_medida_cantidad_trg BEFORE INSERT OR UPDATE OF ${campos} ON ${tabla} FOR EACH ROW EXECUTE FUNCTION validar_medida_cantidad()`);
    }
  }
  async down(_q: QueryRunner): Promise<void> {
    throw new Error("La reversión automática podría perder unidades o cantidades fraccionarias. Restaura una copia de seguridad verificada.");
  }
}
