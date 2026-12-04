import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, ValidateNested, ValidateIf } from "class-validator";
import { HorarioDiaDto } from "./horario-dia.dto";
import {
  IsEnum,
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";

import { RolUsuario } from "../enums/rol-usuario.enum";

export class ActualizarUsuarioDto {
  @IsOptional()
  @IsString()
  @MinLength(3, { message: "El nombre debe tener al menos 3 caracteres." })
  @MaxLength(120, { message: "El nombre no puede superar 120 caracteres." })
  nombre?: string;

  @ValidateIf((_obj, valor: unknown) => valor !== undefined && valor !== null && valor !== "")
  @IsString()
  @Matches(/^\d{10}$/, { message: "El celular debe contener exactamente 10 dígitos numéricos." })
  telefono?: string;

  @IsOptional()
  @IsEmail({}, { message: "Ingresa un correo electrónico válido para este trabajador." })
  @MaxLength(150, { message: "El correo no puede superar 150 caracteres." })
  correo?: string;

  @IsOptional()
  @IsEnum(RolUsuario, { message: "El rol seleccionado no es válido." })
  rol?: RolUsuario;
  /** null = acceso sin restricciones. */
  @ValidateIf((_obj, value: unknown) => value !== undefined && value !== null)
  @IsArray()
  @ArrayMinSize(7)
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => HorarioDiaDto)
  horarioAcceso?: HorarioDiaDto[] | null;

}
