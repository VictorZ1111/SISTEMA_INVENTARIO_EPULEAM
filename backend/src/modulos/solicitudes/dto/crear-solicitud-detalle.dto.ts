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

  @IsNumber({ maxDecimalPlaces: 3 }, { message: "La cantidad admite hasta tres decimales." })
  @Min(0.001, {
    message: "La cantidad solicitada debe ser mayor que cero.",
  })
  cantidadSolicitada!: number;
}
