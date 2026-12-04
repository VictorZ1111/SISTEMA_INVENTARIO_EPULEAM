import { IsNotEmpty, IsString } from "class-validator";

export class ConsultarCodigoDto {
  @IsString()
  @IsNotEmpty()
  codigoAdministradorGeneral!: string;
}
