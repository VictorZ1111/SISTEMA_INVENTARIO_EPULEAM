import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from "@nestjs/common";
import type { Request } from "express";
import { mergeMap } from "rxjs";

import { CorreoNotificacionesService } from "./correo-notificaciones.service";

@Injectable()
export class CorreoNotificacionesInterceptor implements NestInterceptor {
  private readonly logger = new Logger(CorreoNotificacionesInterceptor.name);

  constructor(private readonly correo: CorreoNotificacionesService) {}

  intercept(contexto: ExecutionContext, siguiente: CallHandler) {
    const solicitud = contexto.switchToHttp().getRequest<Request>();
    if (!["POST", "PATCH", "PUT"].includes(solicitud.method) ||
        !/^\/api\/(solicitudes|usuarios|movimientos|productos|inventario|prestamos)(\/|$)/.test(solicitud.path)) {
      return siguiente.handle();
    }

    return siguiente.handle().pipe(mergeMap(async (respuesta: unknown) => {
      try {
        await this.correo.procesar();
      } catch {
        this.logger.warn("El envío de correo se reintentará desde la cola.");
      }
      return respuesta;
    }));
  }
}
