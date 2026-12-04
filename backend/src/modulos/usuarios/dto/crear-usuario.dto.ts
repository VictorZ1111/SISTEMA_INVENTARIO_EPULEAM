import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, ValidateNested, ValidateIf } from "class-validator";
import { HorarioDiaDto } from "./horario-dia.dto";
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";

import { RolUsuario } from "../enums/rol-usuario.enum";

export class CrearUsuarioDto {
  @IsString()
  @IsNotEmpty({ message: "El nombre es obligatorio." })
  @MinLength(3, { message: "El nombre debe tener al menos 3 caracteres." })
  @MaxLength(120, { message: "El nombre no puede superar 120 caracteres." })
  nombre!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20, { message: "El teléfono no puede superar 20 caracteres." })
  telefono?: string;

  @IsEnum(RolUsuario, { message: "El rol seleccionado no es válido." })
  rol!: RolUsuario;

  @Matches(/^(?=(?:[^A-Za-z]*[A-Za-z]){2}[^A-Za-z]*$)(?=(?:\D*\d){5}\D*$)\S{8}$/, {
    message:
      "El código debe contener 2 letras, 5 números y 1 carácter especial (8 caracteres y sin espacios).",
  })
  codigoAcceso!: string;
  /** null = acceso sin restricciones. */
  @ValidateIf((_obj, value: unknown) => value !== undefined && value !== null)
  @IsArray()
  @ArrayMinSize(7)
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => HorarioDiaDto)
  horarioAcceso?: HorarioDiaDto[] | null;

}
