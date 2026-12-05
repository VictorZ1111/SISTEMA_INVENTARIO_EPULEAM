import { Body, Controller, Get, Header, Post, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";

import {
  AuthService,
  type RespuestaInicioSesion,
} from "./auth.service";
import { UsuarioActual } from "./decorators/usuario-actual.decorator";
import { LoginDto } from "./dto/login.dto";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";
import { LimiteSolicitudesLoginService } from "./limite-solicitudes-login.service";
import type { UsuarioAutenticado } from "./interfaces/usuario-autenticado.interface";

@Controller("auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly limiteSolicitudes: LimiteSolicitudesLoginService,
  ) {}

  @Post("login")
  iniciarSesion(
    @Body() loginDto: LoginDto,
    @Req() solicitud: Request,
  ): Promise<RespuestaInicioSesion> {
    // Express no confía en cabeceras X-Forwarded-For sin un proxy configurado.
    const ip = solicitud.ip || solicitud.socket.remoteAddress || "no-identificada";
    this.limiteSolicitudes.verificar(ip);
    return this.authService.iniciarSesion(loginDto);
  }

  @UseGuards(JwtAuthGuard)
  @Get("perfil")
  @Header("Cache-Control", "no-store")
  obtenerPerfil(
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): UsuarioAutenticado {
    return usuario;
  }
}
