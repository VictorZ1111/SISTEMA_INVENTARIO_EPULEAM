import { IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min } from "class-validator";

/** Devolución de una existencia ubicada en una bodega o sucursal final. */
export class DevolverDesdeBodegaDto {
  @IsUUID("4", { message: "La existencia seleccionada no es válida." })
  existenciaId!: string;

  @IsNumber({ maxDecimalPlaces: 3 }, { message: "La cantidad admite hasta tres decimales." })
  @Min(0.001, { message: "Debes devolver al menos una unidad." })
  cantidad!: number;

  @IsOptional()
  @IsString()
  @MaxLength(255, { message: "La observación no puede superar los 255 caracteres." })
  observacion?: string;
}
