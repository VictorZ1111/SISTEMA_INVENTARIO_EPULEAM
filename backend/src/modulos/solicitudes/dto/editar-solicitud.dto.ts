import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsOptional, IsUUID, ValidateNested } from "class-validator";
import { CrearSolicitudDto } from "./crear-solicitud.dto";
import { CrearSolicitudProductoNoCatalogadoDto } from "./crear-solicitud-producto-no-catalogado.dto";

class EditarSolicitudProductoNoCatalogadoDto extends CrearSolicitudProductoNoCatalogadoDto {
  @IsOptional()
  @IsUUID("4", { message: "El identificador del bien no registrado no es válido." })
  id?: string;
}

export class EditarSolicitudDto extends CrearSolicitudDto {
  @IsOptional()
  @IsArray({ message: "Los productos no registrados deben enviarse en una lista." })
  @ArrayMaxSize(20, { message: "Una solicitud admite hasta 20 productos no registrados." })
  @ValidateNested({ each: true })
  @Type(() => EditarSolicitudProductoNoCatalogadoDto)
  declare productosNoCatalogados?: EditarSolicitudProductoNoCatalogadoDto[];
}
