import "dotenv/config";

import { DataSource } from "typeorm";
import { configuracionPostgres } from "./configuracion-postgres";

import { UsuarioBodega } from "../modulos/asignaciones/entities/usuario-bodega.entity";
import { AuditoriaAdministrativa } from "../modulos/auditoria/entities/auditoria-administrativa.entity";
import { Bodega } from "../modulos/bodegas/entities/bodega.entity";
import { Categoria } from "../modulos/categorias/entities/categoria.entity";
import { Existencia } from "../modulos/inventario/entities/existencia.entity";
import { Movimiento } from "../modulos/movimientos/entities/movimiento.entity";
import { Producto } from "../modulos/productos/entities/producto.entity";
import { ReversaSolicitud } from "../modulos/solicitudes/entities/reversa-solicitud.entity";
import { SolicitudDetalle } from "../modulos/solicitudes/entities/solicitud-detalle.entity";
import { SolicitudProductoNoCatalogado } from "../modulos/solicitudes/entities/solicitud-producto-no-catalogado.entity";
import { Solicitud } from "../modulos/solicitudes/entities/solicitud.entity";
import { NotificacionSolicitud } from "../modulos/solicitudes/notificaciones/notificacion-solicitud.entity";
import { Usuario } from "../modulos/usuarios/entities/usuario.entity";

const dataSource = new DataSource({
  type: "postgres",
  ...configuracionPostgres((nombre) => process.env[nombre], true),

  entities: [
    Usuario,
    AuditoriaAdministrativa,
    Bodega,
    UsuarioBodega,
    Categoria,
    Producto,
    Existencia,
    Movimiento,
    Solicitud,
    SolicitudDetalle,
    SolicitudProductoNoCatalogado,
    ReversaSolicitud,
    NotificacionSolicitud,
  ],
  migrations: ["src/database/migrations/*{.ts,.js}"],

  synchronize: false,
  migrationsRun: false,
  logging: ["error", "warn"],
});

export default dataSource;
