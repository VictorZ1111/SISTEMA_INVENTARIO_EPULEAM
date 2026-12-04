import { IsBoolean } from "class-validator";

export class AccesoTemporalDto {
  @IsBoolean({ message: "Indica si deseas permitir o restringir las solicitudes durante dos horas." })
  permitido!: boolean;
}
