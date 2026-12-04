import { HttpException, HttpStatus, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService, type JwtSignOptions } from "@nestjs/jwt";

import {
  UsuariosService,
  type UsuarioPublico,
} from "../usuarios/usuarios.service";
import { ProteccionIntentosLoginService } from "./proteccion-intentos-login.service";
import { LoginDto } from "./dto/login.dto";
import type { JwtPayload } from "./interfaces/jwt-payload.interface";

export interface RespuestaInicioSesion {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: string;
  usuario: UsuarioPublico;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usuariosService: UsuariosService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly proteccionIntentos: ProteccionIntentosLoginService,
  ) {}

  async iniciarSesion(
    loginDto: LoginDto,
  ): Promise<RespuestaInicioSesion> {
    const resultado = await this.proteccionIntentos.evaluarIngreso(
      loginDto.correo,
      loginDto.codigoAcceso,
    );

    if (resultado.tipo === "bloqueo_cinco_minutos") {
      const minutosRestantes = Math.max(1, Math.ceil(resultado.segundosRestantes / 60));
      throw new HttpException({
        code: "LOGIN_BLOQUEADO_CINCO_MINUTOS",
        message: `Has superado el límite de intentos incorrectos. Tu acceso está bloqueado durante 5 minutos. Tiempo restante aproximado: ${minutosRestantes} ${minutosRestantes === 1 ? "minuto" : "minutos"}.`,
        retryAfterSeconds: resultado.segundosRestantes,
      }, HttpStatus.TOO_MANY_REQUESTS);
    }

    if (resultado.tipo === "cuenta_inactiva") {
      throw new UnauthorizedException(
        "Tu cuenta está inactiva. Ponte en contacto con el administrador para solicitar su activación.",
      );
    }

    if (resultado.tipo === "credenciales_incorrectas") {
      // Se mantiene genérico para no distinguir un correo inexistente de un código incorrecto.
      throw new UnauthorizedException("El correo o el código de acceso son incorrectos.");
    }

    const usuario = resultado.usuario;

    const payload: JwtPayload = {
      sub: usuario.id,
      rol: usuario.rol,
      esAdministradorGeneral: usuario.esAdministradorGeneral,
    };

    const expiresIn = this.configService.getOrThrow<string>(
      "JWT_EXPIRES_IN",
    );

    const opcionesFirma: JwtSignOptions = {
      expiresIn: expiresIn as JwtSignOptions["expiresIn"],
    };

    const accessToken = await this.jwtService.signAsync(
      payload,
      opcionesFirma,
    );

    return {
      accessToken,
      tokenType: "Bearer",
      expiresIn,
      usuario: this.usuariosService.convertirAPublico(usuario),
    };
  }
}
