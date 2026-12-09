import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from "@nestjs/common";
import { Roles } from "../auth/decorators/roles.decorator";
import { UsuarioActual } from "../auth/decorators/usuario-actual.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import type { UsuarioAutenticado } from "../auth/interfaces/usuario-autenticado.interface";
import { RolUsuario } from "../usuarios/enums/rol-usuario.enum";
import { CrearPrestamoDto, RegistrarDevolucionDto, RevertirPrestamoDto } from "./prestamos.dto";
import { PrestamosService } from "./prestamos.service";

@Controller("prestamos")
@UseGuards(JwtAuthGuard, RolesGuard)
export class PrestamosController {
  constructor(private readonly servicio: PrestamosService) {}

  @Get()
  @Roles(RolUsuario.ADMINISTRADOR, RolUsuario.SUPERVISOR)
  listar(@UsuarioActual() actor: UsuarioAutenticado) {
    return this.servicio.listar(actor);
  }

  @Post()
  @Roles(RolUsuario.ADMINISTRADOR)
  crear(@Body() dto: CrearPrestamoDto, @UsuarioActual() actor: UsuarioAutenticado) {
    return this.servicio.crear(dto, actor);
  }

  @Post(":id/devolver")
  @Roles(RolUsuario.ADMINISTRADOR, RolUsuario.SUPERVISOR)
  devolver(@Param("id", ParseUUIDPipe) id: string, @Body() dto: RegistrarDevolucionDto, @UsuarioActual() actor: UsuarioAutenticado) {
    return this.servicio.devolver(id, dto, actor);
  }

  @Post(":id/revertir")
  @Roles(RolUsuario.ADMINISTRADOR)
  revertir(@Param("id", ParseUUIDPipe) id: string, @Body() dto: RevertirPrestamoDto, @UsuarioActual() actor: UsuarioAutenticado) {
    return this.servicio.revertir(id, dto.motivo, actor);
  }
}
