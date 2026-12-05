import { IsNumber, IsUUID, Min } from "class-validator";

/** Baja de unidades efectivamente utilizadas; no desactiva el producto maestro. */
export class RegistrarConsumoDto {
  @IsUUID("4", { message: "La existencia seleccionada no es válida." })
  existenciaId!: string;

  @IsNumber({ maxDecimalPlaces: 3 }, { message: "La cantidad admite hasta tres decimales." })
  @Min(0.001, { message: "Debes registrar al menos una unidad utilizada." })
  cantidad!: number;
}
