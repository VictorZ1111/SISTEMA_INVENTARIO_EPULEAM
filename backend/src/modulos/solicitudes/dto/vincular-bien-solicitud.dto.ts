import { IsUUID } from "class-validator";

export class VincularBienSolicitudDto {
  @IsUUID("4", { message: "Selecciona un producto válido del inventario." })
  productoId!: string;
}
