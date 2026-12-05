import { normalizarNombreBienSolicitado } from "../normalizar-nombre-bien";
import { Transform } from "class-transformer";
import {
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";

const limpiar = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim().replace(/\s+/g, " ") : value;

/** No se crea un producto real: solo se conserva la descripción solicitada. */
export class CrearSolicitudProductoNoCatalogadoDto {
  @Transform(({ value }) => typeof value === "string" ? normalizarNombreBienSolicitado(value) : value)
  @IsString()
  @MinLength(3, { message: "Indica el nombre del bien que no encontraste." })
  @MaxLength(160)
  nombreSolicitado!: string;

  @Transform(limpiar)
  @IsString()
  @MinLength(1, { message: "Indica la unidad de medida." })
  @MaxLength(60)
  unidad!: string;

  @IsNumber({ maxDecimalPlaces: 3 }, { message: "La cantidad debe ser un número con hasta 3 decimales." })
  @Min(0.001, { message: "La cantidad debe ser mayor que cero." })
  @Max(999999999.999, { message: "La cantidad solicitada supera el máximo permitido." })
  cantidadSolicitada!: number;

  @IsOptional()
  @Transform(limpiar)
  @IsString()
  @MaxLength(300)
  observacion?: string;
}
