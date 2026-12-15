import type { ModalidadSolicitud } from "../entities/solicitud.entity";
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";

import { CrearSolicitudDetalleDto } from "./crear-solicitud-detalle.dto";
import { CrearSolicitudProductoNoCatalogadoDto } from "./crear-solicitud-producto-no-catalogado.dto";

export class CrearSolicitudDto {
  @IsOptional()
  @IsUUID("4")
  claveEnvio?: string;

  @IsOptional()
  @IsIn(["transferencia", "prestamo"])
  modalidad?: ModalidadSolicitud;

  @IsUUID("4", {
    message: "La bodega solicitante seleccionada no es válida.",
  })
  bodegaSolicitanteId!: string;

  // Referencia de un pedido recibido para generar un pedido independiente.
  @IsOptional()
  @IsUUID("4")
  solicitudBaseId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500, {
    message: "La observación no puede superar 500 caracteres.",
  })
  observacionSolicitante?: string;

  @IsArray({
    message: "Los productos deben enviarse en una lista.",
  })
  @ArrayMaxSize(50, { message: "La solicitud tiene demasiados bienes del inventario." })
  @ValidateNested({ each: true })
  @Type(() => CrearSolicitudDetalleDto)
  detalles!: CrearSolicitudDetalleDto[];

  @IsOptional()
  @IsArray({ message: "Los productos no registrados deben enviarse en una lista." })
  @ArrayMaxSize(20, { message: "Una solicitud admite hasta 20 productos no registrados." })
  @ValidateNested({ each: true })
  @Type(() => CrearSolicitudProductoNoCatalogadoDto)
  productosNoCatalogados?: CrearSolicitudProductoNoCatalogadoDto[];
}
