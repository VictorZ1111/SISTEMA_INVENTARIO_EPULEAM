import { PrestamosModule } from "../prestamos/prestamos.module";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { CorreoNotificacionesController } from "./notificaciones/correo-notificaciones.controller";
import { CorreoNotificacionesInterceptor } from "./notificaciones/correo-notificaciones.interceptor";
import { CorreoNotificacionesService } from "./notificaciones/correo-notificaciones.service";
import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { UsuarioBodega } from "../asignaciones/entities/usuario-bodega.entity";
import { AuditoriaAdministrativa } from "../auditoria/entities/auditoria-administrativa.entity";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { Bodega } from "../bodegas/entities/bodega.entity";
import { Producto } from "../productos/entities/producto.entity";
import { ReversaSolicitud } from "./entities/reversa-solicitud.entity";
import { SolicitudDetalle } from "./entities/solicitud-detalle.entity";
import { SolicitudProductoNoCatalogado } from "./entities/solicitud-producto-no-catalogado.entity";
import { Solicitud } from "./entities/solicitud.entity";
import { SolicitudesController } from "./solicitudes.controller";
import { SolicitudesService } from "./solicitudes.service";
import { NotificacionSolicitud } from "./notificaciones/notificacion-solicitud.entity";
import { NotificacionesSolicitudesService } from "./notificaciones/notificaciones-solicitudes.service";
import { NotificacionesSolicitudesController } from "./notificaciones/notificaciones-solicitudes.controller";
import { UsuariosModule } from "../usuarios/usuarios.module";

@Module({
  imports: [
    UsuariosModule,
    PrestamosModule,
    TypeOrmModule.forFeature([
      Solicitud,
      SolicitudDetalle,
      SolicitudProductoNoCatalogado,
      ReversaSolicitud,
      NotificacionSolicitud,
      Producto,
      Bodega,
      UsuarioBodega,
      AuditoriaAdministrativa,
    ]),
  ],
  controllers: [SolicitudesController, NotificacionesSolicitudesController, CorreoNotificacionesController],
  providers: [
    SolicitudesService,
    NotificacionesSolicitudesService,
    CorreoNotificacionesService,
    { provide: APP_INTERCEPTOR, useClass: CorreoNotificacionesInterceptor },
    JwtAuthGuard,
    RolesGuard,
  ],
  exports: [
    TypeOrmModule,
    SolicitudesService,
  ],
})
export class SolicitudesModule {}
