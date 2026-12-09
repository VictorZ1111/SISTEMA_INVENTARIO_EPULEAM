import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { PrestamosController } from "./prestamos.controller";
import { PrestamosService } from "./prestamos.service";

@Module({ imports: [AuthModule], controllers: [PrestamosController], providers: [PrestamosService], exports: [PrestamosService] })
export class PrestamosModule {}
