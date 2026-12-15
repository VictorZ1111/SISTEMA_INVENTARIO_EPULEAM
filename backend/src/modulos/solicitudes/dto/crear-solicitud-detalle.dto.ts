import {
  IsNumber,
  IsUUID,
  Min,
} from "class-validator";

export class CrearSolicitudDetalleDto {
  @IsUUID("4", {
    message: "Uno de los productos seleccionados no es válido.",
  })
  productoId!: string;

  @IsNumber({ maxDecimalPlaces: 0 }, { message: "La cantidad admite un número entero." })
  @Min(0.001, {
    message: "La cantidad solicitada debe ser mayor que cero.",
  })
  cantidadSolicitada!: number;
}
