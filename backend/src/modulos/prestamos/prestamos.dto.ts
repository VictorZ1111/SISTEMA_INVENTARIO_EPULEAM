import { IsDateString, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from "class-validator";

export class RegistrarDevolucionDto {
  @IsInt()
  @Min(1)
  @Max(2147483647)
  cantidad!: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  observacion?: string;
}

export class CrearPrestamoDto extends RegistrarDevolucionDto {
  @IsUUID()
  productoId!: string;

  @IsUUID()
  bodegaId!: string;

  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fechaPrevista!: string;
}

export class RevertirPrestamoDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(255)
  motivo!: string;
}
