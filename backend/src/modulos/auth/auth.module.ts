import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";

import { UsuariosModule } from "../usuarios/usuarios.module";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtStrategy } from "./strategies/jwt.strategy";
import { ProteccionIntentosLoginService } from "./proteccion-intentos-login.service";
import { LimiteSolicitudesLoginService } from "./limite-solicitudes-login.service";

@Module({
  imports: [
    UsuariosModule,
    PassportModule.register({ defaultStrategy: "jwt" }),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>("JWT_SECRET"),
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, ProteccionIntentosLoginService, LimiteSolicitudesLoginService],
  exports: [JwtModule, PassportModule, AuthService],
})
export class AuthModule {}
