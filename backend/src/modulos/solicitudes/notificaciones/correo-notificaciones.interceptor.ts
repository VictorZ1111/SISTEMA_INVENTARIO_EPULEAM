import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from "@nestjs/common";
import { waitUntil } from "@vercel/functions";
import type { Request } from "express";
import { tap } from "rxjs";

import { CorreoNotificacionesService } from "./correo-notificaciones.service";

@Injectable()
export class CorreoNotificacionesInterceptor implements NestInterceptor {
  private readonly logger = new Logger(CorreoNotificacionesInterceptor.name);
  private procesando?: Promise<void>;
  private hayCambios = false;

  constructor(private readonly correo: CorreoNotificacionesService) {}

  intercept(contexto: ExecutionContext, siguiente: CallHandler) {
    const solicitud = contexto.switchToHttp().getRequest<Request>();
    if (!["POST", "PATCH", "PUT", "DELETE"].includes(solicitud.method) ||
        !/^\/api\/(solicitudes|usuarios|movimientos|productos|inventario|prestamos)(\/|$)/.test(solicitud.path)) {
      return siguiente.handle();
    }

    return siguiente.handle().pipe(tap(() => {
      this.hayCambios = true;
      this.procesando ??= this.procesarEnCola();
      waitUntil(this.procesando);
    }));
  }

  private async procesarEnCola() {
    try {
      const lote = 4;
      for (let ronda = 0; ronda < 16 && this.hayCambios; ronda++) {
        this.hayCambios = false;
        const procesados = await this.correo.procesar(lote);
        if (procesados === lote) this.hayCambios = true;
      }
    } catch {
      this.logger.warn("El envío de correo se reintentará desde la cola.");
    } finally {
      this.procesando = undefined;
    }
  }
}
