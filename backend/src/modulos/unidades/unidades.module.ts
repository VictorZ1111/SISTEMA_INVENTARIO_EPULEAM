import { Module } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { UnidadesController } from "./unidades.controller";
@Module({ controllers: [UnidadesController], providers: [JwtAuthGuard, RolesGuard] })
export class UnidadesModule {}
