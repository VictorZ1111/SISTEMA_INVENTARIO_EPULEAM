import { IsEmail, Matches } from "class-validator";

export class LoginDto {
  @IsEmail({}, { message: "El correo ingresado no es válido." })
  correo!: string;

  @Matches(/^(?=(?:[^A-Za-z]*[A-Za-z]){2}[^A-Za-z]*$)(?=(?:\D*\d){5}\D*$)\S{8}$/, {
    message:
      "El código debe contener 2 letras, 5 números y 1 carácter especial (8 caracteres y sin espacios).",
  })
  codigoAcceso!: string;
}
