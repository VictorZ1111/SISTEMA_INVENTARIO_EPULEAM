import {
  IsDateString,
  IsOptional,
  IsNotEmpty,
  IsString,
  MaxLength,
} from "class-validator";

export class RechazarSolicitudDto {
  @IsOptional()
  @IsDateString({ strict: true })
  versionEsperada?: string;

  @IsString()
  @IsNotEmpty({
    message: "El motivo del rechazo es obligatorio.",
  })
  @MaxLength(500, {
    message: "El motivo del rechazo no puede superar 500 caracteres.",
  })
  observacionAtencion!: string;
}
