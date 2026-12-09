import {
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";

export class DarBajaProductoDto {
  @IsString()
  @MaxLength(128)
  codigoAdministradorGeneral!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255, {
    message: "La observación no puede superar 255 caracteres.",
  })
  observacion?: string;
}
