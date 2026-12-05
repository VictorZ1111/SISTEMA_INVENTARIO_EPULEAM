import { Controller, Get, Headers, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { timingSafeEqual } from "node:crypto";

import { CorreoNotificacionesService } from "./correo-notificaciones.service";

@Controller("notificaciones/correo")
export class CorreoNotificacionesController {
  constructor(private readonly config: ConfigService, private readonly correo: CorreoNotificacionesService) {}

  @Get("procesar")
  async procesar(@Headers("authorization") autorizacion?: string) {
    if (!this.config.get<boolean>("CORREO_HABILITADO")) return { procesadas: 0 };
    const secreto = this.config.get<string>("CRON_SECRET");
    if (!secreto || !autorizacion) throw new UnauthorizedException();
    const recibido = Buffer.from(autorizacion);
    const esperado = Buffer.from(`Bearer ${secreto}`);
    if (recibido.length !== esperado.length || !timingSafeEqual(recibido, esperado)) {
      throw new UnauthorizedException();
    }

    let procesadas = 0;
    for (let lote = 0; lote < 3; lote += 1) {
      const cantidad = await this.correo.procesar(8);
      procesadas += cantidad;
      if (cantidad < 8) break;
    }
    return { procesadas };
  }
}
