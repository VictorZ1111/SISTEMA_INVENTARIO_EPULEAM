import { HttpException, HttpStatus, Injectable } from "@nestjs/common";

interface VentanaIP {
  cantidad: number;
  termina: number;
}

/**
 * Defensa adicional por dirección IP. No identifica cuentas ni almacena códigos.
 * Funciona en un proceso NestJS. Si se despliega en varias instancias,
 * reemplazar por un almacén compartido (Redis) sin alterar el bloqueo por cuenta.
 */
@Injectable()
export class LimiteSolicitudesLoginService {
  private readonly ventanaMs = 5 * 60 * 1000;
  private readonly maximoIntentos = 240;
  private readonly maximoClaves = 10_000;
  private readonly ventanas = new Map<string, VentanaIP>();

  verificar(ip: string): void {
    const ahora = Date.now();
    if (this.ventanas.size >= this.maximoClaves) {
      for (const [clave, ventana] of this.ventanas) {
        if (ventana.termina <= ahora) this.ventanas.delete(clave);
      }
      // Evitar que direcciones inventadas consuman memoria indefinidamente.
      if (this.ventanas.size >= this.maximoClaves && !this.ventanas.has(ip)) {
        throw new HttpException(
          "No fue posible procesar el ingreso en este momento. Intenta más tarde.",
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
    const ventana = this.ventanas.get(ip);
    if (!ventana || ventana.termina <= ahora) {
      this.ventanas.set(ip, { cantidad: 1, termina: ahora + this.ventanaMs });
      return;
    }
    ventana.cantidad += 1;
    if (ventana.cantidad > this.maximoIntentos) {
      throw new HttpException(
        "Se han realizado demasiados intentos de ingreso. Intenta más tarde.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
