import { BadRequestException, Controller, DefaultValuePipe, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Patch, Query, UseGuards } from "@nestjs/common";
import { UsuarioActual } from "../../auth/decorators/usuario-actual.decorator";
import { JwtAuthGuard } from "../../auth/guards/jwt-auth.guard";
import type { UsuarioAutenticado } from "../../auth/interfaces/usuario-autenticado.interface";
import { NotificacionesSolicitudesService } from "./notificaciones-solicitudes.service";

@Controller("notificaciones/solicitudes")
@UseGuards(JwtAuthGuard)
export class NotificacionesSolicitudesController {
  constructor(private readonly notificaciones: NotificacionesSolicitudesService) {}

  @Get()
  listar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Query("pagina", new DefaultValuePipe(1), ParseIntPipe) pagina: number,
  ) {
    if (!Number.isSafeInteger(pagina) || pagina < 1 || pagina > 100000) {
      throw new BadRequestException("La página de notificaciones no es válida.");
    }
    return this.notificaciones.listar(usuario, pagina);
  }

  @Patch("leidas")
  @HttpCode(204)
  marcarTodasComoLeidas(@UsuarioActual() usuario: UsuarioAutenticado) {
    return this.notificaciones.marcarTodasComoLeidas(usuario);
  }

  @Patch(":id/leida")
  @HttpCode(204)
  marcarComoLeida(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.notificaciones.marcarComoLeida(usuario, id);
  }
}
