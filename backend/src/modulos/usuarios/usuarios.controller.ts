import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Response } from "express";

import { Roles } from "../auth/decorators/roles.decorator";
import { UsuarioActual } from "../auth/decorators/usuario-actual.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import type { UsuarioAutenticado } from "../auth/interfaces/usuario-autenticado.interface";
import { RolesGuard } from "../auth/guards/roles.guard";
import { ActualizarUsuarioDto } from "./dto/actualizar-usuario.dto";
import { CambiarEstadoUsuarioDto } from "./dto/cambiar-estado-usuario.dto";
import { AccesoTemporalDto } from "./dto/acceso-temporal.dto";
import { CrearUsuarioDto } from "./dto/crear-usuario.dto";
import { ConsultarCodigoDto } from "./dto/consultar-codigo.dto";
import { RestablecerCodigoDto } from "./dto/restablecer-codigo.dto";
import { RolUsuario } from "./enums/rol-usuario.enum";
import {
  UsuariosService,
  type UsuarioPublico,
} from "./usuarios.service";

@Controller("usuarios")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RolUsuario.ADMINISTRADOR)
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  @Get()
  listar(): Promise<UsuarioPublico[]> {
    return this.usuariosService.listar();
  }

  @Get(":id")
  buscarPorId(
    @Param("id", new ParseUUIDPipe()) id: string,
  ): Promise<UsuarioPublico> {
    return this.usuariosService.buscarPublicoPorId(id);
  }

  @Post()
  crear(
    @Body() dto: CrearUsuarioDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<UsuarioPublico> {
    return this.usuariosService.crear(dto, usuario);
  }

  @Patch(":id")
  actualizar(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: ActualizarUsuarioDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<UsuarioPublico> {
    return this.usuariosService.actualizar(id, dto, usuario);
  }

  @Patch(":id/estado")
  cambiarEstado(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: CambiarEstadoUsuarioDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<UsuarioPublico> {
    return this.usuariosService.cambiarEstado(id, dto.estado, usuario);
  }

  @Patch(":id/acceso-temporal")
  configurarAccesoTemporal(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: AccesoTemporalDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<UsuarioPublico> {
    return this.usuariosService.configurarAccesoTemporal(id, dto.permitido, usuario);
  }

  @Delete(":id/acceso-temporal")
  cancelarAccesoTemporal(
    @Param("id", new ParseUUIDPipe()) id: string,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<UsuarioPublico> {
    return this.usuariosService.cancelarAccesoTemporal(id, usuario);
  }

  /** No usar GET ni parámetros de URL para introducir secretos. */
  @Post(":id/consultar-codigo")
  consultarCodigo(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: ConsultarCodigoDto,
    @UsuarioActual() actor: UsuarioAutenticado,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<{ codigo: string }> {
    respuesta.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    respuesta.setHeader("Pragma", "no-cache");
    respuesta.setHeader("Expires", "0");
    return this.usuariosService.consultarCodigo(id, dto.codigoAdministradorGeneral, actor);
  }

  @Patch(":id/codigo")
  restablecerCodigo(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: RestablecerCodigoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<{ message: string }> {
    return this.usuariosService.restablecerCodigo(
      id,
      dto.nuevoCodigo,
      dto.codigoAdministradorGeneral,
      usuario,
    );
  }

  @Delete(":id")
  eliminar(
    @Param("id", new ParseUUIDPipe()) id: string,
  ): Promise<{ message: string }> {
    return this.usuariosService.eliminar(id);
  }
}
