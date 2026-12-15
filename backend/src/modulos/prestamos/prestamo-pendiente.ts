import { ConflictException } from "@nestjs/common";
import type { EntityManager } from "typeorm";

/** Se consulta bajo el bloqueo del producto en la transacción que mueve el stock. */
export async function exigirBienSinPrestamo(
  administrador: EntityManager,
  productoId: string,
): Promise<void> {
  const [pendiente] = await administrador.query(
    "SELECT 1 FROM prestamos WHERE producto_id = $1 AND revertido_en IS NULL AND devuelto < cantidad LIMIT 1",
    [productoId],
  );
  if (pendiente) {
    throw new ConflictException("El bien está en préstamo. Registra su devolución completa antes de volver a asignarlo.");
  }
}
