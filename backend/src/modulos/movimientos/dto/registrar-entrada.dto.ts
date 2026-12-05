import {
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from "class-validator";

export class RegistrarEntradaDto {
  @IsUUID("4", {
    message: "El producto seleccionado no es válido.",
  })
  productoId!: string;

  @IsUUID("4", {
    message: "La bodega seleccionada no es válida.",
  })
  bodegaDestinoId!: string;

  @IsNumber({ maxDecimalPlaces: 3 }, { message: "La cantidad admite hasta tres decimales." })
  @Min(0.001, {
    message: "La cantidad debe ser mayor que cero.",
  })
  cantidad!: number;

  @IsOptional()
  @IsString()
  @MaxLength(255, {
    message: "La observación no puede superar 255 caracteres.",
  })
  observacion?: string;
}
