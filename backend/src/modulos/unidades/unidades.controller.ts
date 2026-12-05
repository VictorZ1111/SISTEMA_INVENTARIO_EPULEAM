import { Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { IsBoolean, IsString, Length } from "class-validator";
import { DataSource, type EntityManager } from "typeorm";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { RolUsuario } from "../usuarios/enums/rol-usuario.enum";

class UnidadDto {
  @IsString() @Length(1,80) nombre!: string;
  @IsString() @Length(1,20) abreviatura!: string;
  @IsBoolean() decimales!: boolean;
}

const columnas = "codigo, nombre, abreviatura, decimales";
const limpiar = (valor: string) => valor.trim().replace(/\s+/g, " ");

@Controller("unidades-medida")
@UseGuards(JwtAuthGuard, RolesGuard)
export class UnidadesController {
  constructor(private readonly db: DataSource) {}

  @Get()
  @Roles(RolUsuario.ADMINISTRADOR, RolUsuario.SUPERVISOR, RolUsuario.RESPONSABLE)
  listar() {
    return this.db.query(`SELECT ${columnas} FROM unidades_medida ORDER BY nombre, codigo`);
  }

  private async validarDatos(m: EntityManager, dto: UnidadDto, codigo?: string) {
    const nombre = limpiar(dto.nombre), abreviatura = limpiar(dto.abreviatura);
    if (!nombre || !abreviatura) throw new ConflictException("Completa los datos de la unidad.");
    // Serializa las altas y ediciones para impedir duplicados concurrentes.
    await m.query("LOCK TABLE unidades_medida IN SHARE ROW EXCLUSIVE MODE");
    const [duplicada] = await m.query(`SELECT codigo FROM unidades_medida
      WHERE ($3::varchar IS NULL OR codigo <> $3) AND
      (lower(trim(nombre)) = lower($1) OR lower(trim(abreviatura)) = lower($2)) LIMIT 1`,
      [nombre, abreviatura, codigo ?? null]);
    if (duplicada) throw new ConflictException("Ya existe una unidad con ese nombre o abreviatura.");
    return { nombre, abreviatura };
  }

  @Post()
  @Roles(RolUsuario.ADMINISTRADOR)
  async crear(@Body() dto: UnidadDto) {
    return this.db.transaction(async (m) => {
      const { nombre, abreviatura } = await this.validarDatos(m, dto);
      const [fila] = await m.query(`INSERT INTO unidades_medida (codigo,nombre,abreviatura,decimales)
        VALUES ($1,$2,$3,$4) RETURNING ${columnas}`, [randomUUID(), nombre, abreviatura, dto.decimales]);
      return fila;
    });
  }

  @Patch(":codigo")
  @Roles(RolUsuario.ADMINISTRADOR)
  async editar(@Param("codigo") codigo: string, @Body() dto: UnidadDto) {
    return this.db.transaction(async (m) => {
      const { nombre, abreviatura } = await this.validarDatos(m, dto, codigo);
      const [actual] = await m.query("SELECT decimales FROM unidades_medida WHERE codigo=$1 FOR UPDATE", [codigo]);
      if (!actual) throw new NotFoundException("La unidad no existe.");
      if (codigo === "Unidad" && dto.decimales) throw new ConflictException("La unidad predeterminada debe utilizar cantidades enteras.");
      if (actual.decimales !== dto.decimales) {
        const [uso] = await m.query(`SELECT EXISTS(SELECT 1 FROM productos WHERE unidad=$1 UNION ALL SELECT 1 FROM solicitud_productos_no_catalogados WHERE unidad=$1) AS usado`, [codigo]);
        if (uso.usado) throw new ConflictException("No puedes cambiar la precisión de una unidad que ya está en uso.");
      }
      const [fila] = await m.query(`WITH actualizada AS (UPDATE unidades_medida SET nombre=$2, abreviatura=$3, decimales=$4 WHERE codigo=$1 RETURNING ${columnas}) SELECT * FROM actualizada`, [codigo,nombre,abreviatura,dto.decimales]);
      return fila;
    });
  }

  @Delete(":codigo")
  @HttpCode(204)
  @Roles(RolUsuario.ADMINISTRADOR)
  async eliminar(@Param("codigo") codigo: string): Promise<void> {
    if (codigo === "Unidad") throw new ConflictException("No se puede eliminar la unidad predeterminada del sistema.");
    try {
      // Las dos claves foráneas de la migración 26 impiden eliminar unidades en uso,
      // incluso si se registra un bien o una solicitud al mismo tiempo.
      const filas = await this.db.query(`WITH eliminada AS (DELETE FROM unidades_medida WHERE codigo=$1 RETURNING codigo) SELECT codigo FROM eliminada`, [codigo]);
      if (!filas.length) throw new NotFoundException("La unidad no existe.");
    } catch (error) {
      const fallo = error as { code?: string; driverError?: { code?: string } } | null;
      if (fallo?.code === "23503" || fallo?.driverError?.code === "23503") {
        throw new ConflictException("No puedes eliminar esta unidad porque está asociada a bienes o solicitudes.");
      }
      throw error;
    }
  }
}
