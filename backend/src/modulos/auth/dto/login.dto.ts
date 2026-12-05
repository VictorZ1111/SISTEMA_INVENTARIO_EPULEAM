import { IsEmail, IsString, MaxLength, MinLength } from "class-validator";

export class LoginDto {
  @IsEmail({}, { message: "El correo ingresado no es válido." })
  correo!: string;

  // Los códigos válidos se generan con el formato institucional. Al ingresar,
  // cualquier código no vacío cuenta como intento, aunque esté mal formado.
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  codigoAcceso!: string;
}
