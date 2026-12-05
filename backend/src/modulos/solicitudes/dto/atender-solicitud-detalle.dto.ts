import {
  IsNumber,
  IsUUID,
  Min,
} from "class-validator";

export class AtenderSolicitudDetalleDto {
  @IsUUID("4", {
    message: "El detalle de solicitud seleccionado no es válido.",
  })
  detalleId!: string;

  @IsNumber({ maxDecimalPlaces: 3 }, { message: "La cantidad admite hasta tres decimales." })
  @Min(0, {
    message: "La cantidad entregada no puede ser negativa.",
  })
  cantidadEntregada!: number;

  @IsNumber({ maxDecimalPlaces: 3 }, { message: "La cantidad admite hasta tres decimales." })
  @Min(0, {
    message: "La cantidad rechazada no puede ser negativa.",
  })
  cantidadRechazada!: number;
}
