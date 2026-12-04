import { Matches } from "class-validator";

export class RestablecerCodigoDto {
  @Matches(/^(?=(?:[^A-Za-z]*[A-Za-z]){2}[^A-Za-z]*$)(?=(?:\D*\d){5}\D*$)\S{8}$/, {
    message:
      "El nuevo código debe contener 2 letras, 5 números y 1 carácter especial (8 caracteres y sin espacios).",
  })
  nuevoCodigo!: string;

  @Matches(/^(?=(?:[^A-Za-z]*[A-Za-z]){2}[^A-Za-z]*$)(?=(?:\D*\d){5}\D*$)\S{8}$/, {
    message: "El código de autorización no tiene un formato válido.",
  })
  codigoAdministradorGeneral!: string;
}
