import { normalizarNombre } from "../../utilidades/normalizar-nombre";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectRepository } from "@nestjs/typeorm";
import * as bcrypt from "bcrypt";
import { createHmac } from "node:crypto";
import { cifrarCodigoAcceso, descifrarCodigoAcceso } from "./seguridad-codigos";
import { EntityManager, MoreThan, Repository } from "typeorm";

import type { UsuarioAutenticado } from "../auth/interfaces/usuario-autenticado.interface";
import { AuditoriaService } from "../auditoria/auditoria.service";
import type { EventoNotificacionCuenta } from "../solicitudes/notificaciones/notificacion-solicitud.entity";
import { registrarAvisosDeCuenta } from "../solicitudes/notificaciones/notificaciones-solicitudes.service";
import { Bodega } from "../bodegas/entities/bodega.entity";
import { TipoBodega } from "../bodegas/enums/tipo-bodega.enum";
import { Existencia } from "../inventario/entities/existencia.entity";

import { ActualizarUsuarioDto } from "./dto/actualizar-usuario.dto";
import { CrearUsuarioDto } from "./dto/crear-usuario.dto";
import { EstadoUsuario } from "./enums/estado-usuario.enum";
import { RolUsuario } from "./enums/rol-usuario.enum";
import { Usuario } from "./entities/usuario.entity";
import { estaDentroDeHorarioSemanal, validarHorarioSemanal, type HorarioSemanal } from "./horarios-acceso";

export interface UsuarioPublico {
  id: string;
  nombre: string;
  correo: string;
  telefono: string | null;
  rol: RolUsuario;
  estado: EstadoUsuario;
  esAdministradorGeneral: boolean;
  createdAt: Date;
  updatedAt: Date;
  horarioAcceso: HorarioSemanal;
  accesoTemporalPermitido: boolean | null;
  accesoTemporalHasta: Date | null;
}

@Injectable()
export class UsuariosService implements OnApplicationBootstrap {
  private readonly logger = new Logger(UsuariosService.name);
  private readonly rondasBcrypt = 12;
  /** Cuentas heredadas: pueden seguir accediendo durante la migración, no se asignan a nuevos usuarios. */
  private readonly correosCompartidosHeredados = new Set([
    "administrador@epuleam.com",
    "supervisor@epuleam.com",
    "responsable@epuleam.com",
  ]);
  /** Límite básico por sesión administrativa; se reinicia con el proceso. */
  private readonly consultasFallidas = new Map<string, { intentos: number; hasta: number }>();

  constructor(
    @InjectRepository(Usuario)
    private readonly usuariosRepository: Repository<Usuario>,
    @InjectRepository(Bodega)
    private readonly bodegasRepository: Repository<Bodega>,
    @InjectRepository(Existencia)
    private readonly existenciasRepository: Repository<Existencia>,
    private readonly configService: ConfigService,
    private readonly auditoriaService: AuditoriaService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.asegurarAdministradorGeneral();
  }

  normalizarCorreo(correo: string): string {
    return correo.trim().toLowerCase();
  }

  normalizarCodigo(codigo: string): string {
    return codigo.trim().toUpperCase();
  }

  crearHuellaCodigo(codigo: string): string {
    const pepper =
      this.configService.getOrThrow<string>("ACCESS_CODE_PEPPER");

    return createHmac("sha256", pepper)
      .update(this.normalizarCodigo(codigo))
      .digest("hex");
  }

  async crearHashCodigo(codigo: string): Promise<string> {
    return bcrypt.hash(this.normalizarCodigo(codigo), this.rondasBcrypt);
  }

  async compararCodigo(codigo: string, hash: string): Promise<boolean> {
    return bcrypt.compare(this.normalizarCodigo(codigo), hash);
  }

  async buscarParaAutenticacion(
    correo: string,
    codigo: string,
  ): Promise<Usuario | null> {
    const correoNormalizado = this.normalizarCorreo(correo);
    const huella = this.crearHuellaCodigo(codigo);

    return this.usuariosRepository
      .createQueryBuilder("usuario")
      .addSelect("usuario.codigoAccesoHash")
      .addSelect("usuario.codigoAccesoBusqueda")
      .where("LOWER(usuario.correo) = :correo", {
        correo: correoNormalizado,
      })
      .andWhere("usuario.codigoAccesoBusqueda = :huella", { huella })
      .andWhere("usuario.estado = :estado", {
        estado: EstadoUsuario.ACTIVO,
      })
      .getOne();
  }

  async buscarActivoPorId(id: string): Promise<Usuario | null> {
    return this.usuariosRepository.findOne({
      where: {
        id,
        estado: EstadoUsuario.ACTIVO,
      },
    });
  }

  async listar(): Promise<UsuarioPublico[]> {
    const usuarios = await this.usuariosRepository.find({
      order: {
        nombre: "ASC",
        createdAt: "ASC",
      },
    });

    return usuarios.map((usuario) => this.convertirAPublico(usuario));
  }

  async buscarPublicoPorId(id: string): Promise<UsuarioPublico> {
    const usuario = await this.obtenerPorId(id);
    return this.convertirAPublico(usuario);
  }

  async crear(dto: CrearUsuarioDto, actor: UsuarioAutenticado): Promise<UsuarioPublico> {
    const correo = await this.validarCorreoIndividualDisponible(dto.correo);
    await this.validarCodigoDisponible(dto.codigoAcceso);

    const usuario = this.usuariosRepository.create({
      nombre: normalizarNombre(dto.nombre),
      correo,
      telefono: this.normalizarTelefono(dto.telefono),
      codigoAccesoHash: await this.crearHashCodigo(dto.codigoAcceso),
      codigoAccesoBusqueda: this.crearHuellaCodigo(dto.codigoAcceso),
      codigoAccesoCifrado: this.cifrarParaRecuperacion(dto.codigoAcceso),
      rol: dto.rol,
      estado: EstadoUsuario.ACTIVO,
      esAdministradorGeneral: false,
      horarioAcceso: validarHorarioSemanal(dto.horarioAcceso ?? null),
    });

    const guardado = await this.guardarConCorreoIndividual(usuario);
    await this.auditoriaService.registrar({
      usuarioId: actor.id,
      modulo: "usuarios",
      accion: "crear",
      registroId: guardado.id,
      descripcion: `Creación del usuario ${guardado.nombre} (${guardado.rol}).`,
    });
    return this.convertirAPublico(guardado);
  }

  async actualizar(
    id: string,
    dto: ActualizarUsuarioDto,
    actor: UsuarioAutenticado,
  ): Promise<UsuarioPublico> {
    const guardado = await this.usuariosRepository.manager.transaction(async (transaccion) => {
      const usuario = await this.obtenerPorId(id, transaccion);
      this.validarNoAdministradorGeneral(usuario);

      const rolAnterior = usuario.rol;
      const correoAnterior = usuario.correo;
      const horarioAnterior = usuario.horarioAcceso ?? null;

      if (dto.nombre !== undefined) {
        usuario.nombre = normalizarNombre(dto.nombre);
      }

      if (dto.telefono !== undefined) {
        usuario.telefono = this.normalizarTelefono(dto.telefono);
      }

      if (
        dto.rol !== undefined &&
        usuario.rol === RolUsuario.SUPERVISOR &&
        dto.rol !== RolUsuario.SUPERVISOR
      ) {
        await this.validarSupervisorSinStock(usuario.id);
      }

      if (dto.rol !== undefined) {
        usuario.rol = dto.rol;
      }

      if (dto.correo !== undefined) {
        usuario.correo = await this.validarCorreoIndividualDisponible(dto.correo, usuario.id);
      }

      if (dto.horarioAcceso !== undefined) {
        usuario.horarioAcceso = validarHorarioSemanal(dto.horarioAcceso);
        usuario.accesoTemporalPermitido = null;
        usuario.accesoTemporalHasta = null;
      }

      const eventos: EventoNotificacionCuenta[] = [];
      if (usuario.rol !== rolAnterior) eventos.push("rol_actualizado");
      if (usuario.correo !== correoAnterior) eventos.push("correo_actualizado");
      if (dto.horarioAcceso !== undefined &&
          JSON.stringify(horarioAnterior?.map(({ dia, activo, desde, hasta }) => [dia, activo, desde, hasta]) ?? null) !==
        JSON.stringify(usuario.horarioAcceso?.map(({ dia, activo, desde, hasta }) => [dia, activo, desde, hasta]) ?? null)) {
        eventos.push("horario_actualizado");
      }
      const guardado = await this.guardarConCorreoIndividual(usuario, transaccion.getRepository(Usuario));
      await registrarAvisosDeCuenta(transaccion, guardado.id, eventos);
      return guardado;
    });
    await this.auditoriaService.registrar({
      usuarioId: actor.id,
      modulo: "usuarios",
      accion: "editar",
      registroId: guardado.id,
      descripcion: `Edición del usuario ${guardado.nombre}.`,
    });
    return this.convertirAPublico(guardado);
  }

  async cambiarEstado(
    id: string,
    estado: EstadoUsuario,
    actor: UsuarioAutenticado,
  ): Promise<UsuarioPublico> {
    const guardado = await this.usuariosRepository.manager.transaction(async (transaccion) => {
      const usuario = await this.obtenerPorId(id, transaccion);
      this.validarNoAdministradorGeneral(usuario);
      const reactivada = usuario.estado !== EstadoUsuario.ACTIVO && estado === EstadoUsuario.ACTIVO;
      usuario.estado = estado;
      usuario.accesoTemporalPermitido = null;
      usuario.accesoTemporalHasta = null;
      const guardado = await transaccion.getRepository(Usuario).save(usuario);
      if (reactivada) await registrarAvisosDeCuenta(transaccion, guardado.id, ["cuenta_reactivada"]);
      return guardado;
    });
    await this.auditoriaService.registrar({
      usuarioId: actor.id,
      modulo: "usuarios",
      accion: estado === EstadoUsuario.ACTIVO ? "activar" : "inactivar",
      registroId: guardado.id,
      descripcion: `${estado === EstadoUsuario.ACTIVO ? "Activación" : "Inactivación"} del usuario ${guardado.nombre}.`,
    });
    return this.convertirAPublico(guardado);
  }

  /** Permite o restringe nuevas solicitudes durante dos horas, sin suspender la cuenta. */
  async configurarAccesoTemporal(
    id: string,
    permitido: boolean,
    actor: UsuarioAutenticado,
  ): Promise<UsuarioPublico> {
    const guardado = await this.usuariosRepository.manager.transaction(async (transaccion) => {
      const usuario = await this.obtenerPorId(id, transaccion);
      this.validarNoAdministradorGeneral(usuario);
      if (usuario.estado !== EstadoUsuario.ACTIVO) {
        throw new BadRequestException("Primero debes activar la cuenta del usuario.");
      }
      if (!usuario.horarioAcceso) {
        throw new BadRequestException("Configura un horario de solicitudes para utilizar excepciones de dos horas.");
      }
      const dentro = estaDentroDeHorarioSemanal(usuario.horarioAcceso);
      if (permitido === dentro) {
        throw new BadRequestException(permitido
          ? "El usuario ya está dentro del horario de solicitudes."
          : "El usuario ya está fuera del horario de solicitudes.");
      }
      const excepcionYaVigente = usuario.accesoTemporalPermitido === permitido &&
        usuario.accesoTemporalHasta !== null && usuario.accesoTemporalHasta.getTime() > Date.now();
      usuario.accesoTemporalPermitido = permitido;
      usuario.accesoTemporalHasta = new Date(Date.now() + 2 * 60 * 60 * 1000);
      const guardado = await transaccion.getRepository(Usuario).save(usuario);
      if (!excepcionYaVigente) {
        await registrarAvisosDeCuenta(transaccion, guardado.id, [
          permitido ? "solicitudes_habilitadas" : "solicitudes_restringidas",
        ]);
      }
      return guardado;
    });
    await this.auditoriaService.registrar({
      usuarioId: actor.id, modulo: "usuarios",
      accion: permitido ? "solicitudes_temporalmente_permitidas" : "solicitudes_temporalmente_restringidas",
      registroId: guardado.id,
      descripcion: `${permitido ? "Permiso extraordinario de solicitudes" : "Restricción temporal de solicitudes"} de ${guardado.nombre} durante dos horas.`,
    });
    return this.convertirAPublico(guardado);
  }

  async cancelarAccesoTemporal(id: string, actor: UsuarioAutenticado): Promise<UsuarioPublico> {
    const usuario = await this.obtenerPorId(id);
    this.validarNoAdministradorGeneral(usuario);
    usuario.accesoTemporalPermitido = null;
    usuario.accesoTemporalHasta = null;
    const guardado = await this.usuariosRepository.save(usuario);
    await this.auditoriaService.registrar({
      usuarioId: actor.id, modulo: "usuarios", accion: "cancelar_excepcion_solicitudes",
      registroId: usuario.id, descripcion: `Restablecimiento del horario habitual de ${usuario.nombre}.`,
    });
    return this.convertirAPublico(guardado);
  }

  async eliminar(id: string): Promise<{ message: string }> {
    const usuario = await this.obtenerPorId(id);
    this.validarNoAdministradorGeneral(usuario);

    if (usuario.rol === RolUsuario.SUPERVISOR) {
      await this.validarSupervisorSinStock(usuario.id);
    }

    await this.usuariosRepository.remove(usuario);

    return {
      message: "Usuario eliminado correctamente.",
    };
  }

  async restablecerCodigo(
    id: string,
    nuevoCodigo: string,
    codigoAdministradorGeneral: string,
    actor: UsuarioAutenticado,
  ): Promise<{ message: string }> {
    const usuario = await this.usuariosRepository.manager.transaction(async (transaccion) => {
      const usuario = await this.obtenerPorId(id, transaccion);
      this.validarNoAdministradorGeneral(usuario);
      await this.validarAutorizacionAdministradorGeneral(codigoAdministradorGeneral);
      await this.validarCodigoDisponible(nuevoCodigo, usuario.id);

      const repositorio = transaccion.getRepository(Usuario);
      const huella = this.crearHuellaCodigo(nuevoCodigo);
      const mismoCodigo = await repositorio.existsBy({ id: usuario.id, codigoAccesoBusqueda: huella });
      usuario.codigoAccesoHash = await this.crearHashCodigo(nuevoCodigo);
      usuario.codigoAccesoBusqueda = huella;
      usuario.codigoAccesoCifrado = this.cifrarParaRecuperacion(nuevoCodigo);
      await repositorio.save(usuario);
      if (!mismoCodigo) await registrarAvisosDeCuenta(transaccion, usuario.id, ["codigo_actualizado"]);
      return usuario;
    });
    await this.auditoriaService.registrar({
      usuarioId: actor.id,
      modulo: "usuarios",
      accion: "restablecer_codigo",
      registroId: usuario.id,
      descripcion: `Restablecimiento del código de acceso del usuario ${usuario.nombre}.`,
    });

    return {
      message: "Código de acceso actualizado correctamente.",
    };
  }

  private cifrarParaRecuperacion(codigo: string): string {
    return cifrarCodigoAcceso(
      this.normalizarCodigo(codigo),
      this.configService.get<string>("ACCESS_CODE_ENCRYPTION_KEY"),
    );
  }

  /**
   * Recuperación protegida por autorización real del Administrador General.
   * Códigos antiguos no son reversibles: únicamente se recuperan los nuevos o restablecidos.
   * No almacenar el valor descifrado en auditoría ni en respuestas comunes de usuario.
   */
  async consultarCodigo(
    id: string,
    codigoAdministradorGeneral: string,
    actor: UsuarioAutenticado,
  ): Promise<{ codigo: string }> {
    if (actor.rol !== RolUsuario.ADMINISTRADOR) {
      throw new ForbiddenException("Solo los administradores pueden consultar códigos.");
    }
    const ahora = Date.now();
    const llave = actor.id;
    const bloqueo = this.consultasFallidas.get(llave);
    if (bloqueo && bloqueo.intentos >= 5 && bloqueo.hasta > ahora) {
      throw new ForbiddenException("Demasiados intentos. Vuelve a intentarlo en 15 minutos.");
    }
    if (bloqueo && bloqueo.hasta <= ahora) this.consultasFallidas.delete(llave);

    const usuario = await this.obtenerPorId(id);
    this.validarNoAdministradorGeneral(usuario);
    try {
      await this.validarAutorizacionAdministradorGeneral(codigoAdministradorGeneral);
    } catch (error) {
      const actual = this.consultasFallidas.get(llave);
      this.consultasFallidas.set(llave, {
        intentos: (actual?.intentos ?? 0) + 1,
        hasta: ahora + 15 * 60 * 1000,
      });
      throw error;
    }
    this.consultasFallidas.delete(llave);

    const cifrado = await this.usuariosRepository
      .createQueryBuilder("usuario")
      .addSelect("usuario.codigoAccesoCifrado")
      .addSelect("usuario.codigoAccesoHash")
      .where("usuario.id = :id", { id })
      .getOne();
    if (!cifrado?.codigoAccesoCifrado) {
      throw new BadRequestException(
        "Este código es anterior a la función Ver. Restablécelo una vez para habilitar su consulta.",
      );
    }
    const codigo = descifrarCodigoAcceso(
      cifrado.codigoAccesoCifrado,
      this.configService.get<string>("ACCESS_CODE_ENCRYPTION_KEY"),
    );
    if (!cifrado.codigoAccesoHash || !(await this.compararCodigo(codigo, cifrado.codigoAccesoHash))) {
      throw new BadRequestException(
        "El código cifrado no coincide con el código vigente. Restablécelo para habilitar su consulta.",
      );
    }
    await this.auditoriaService.registrar({
      usuarioId: actor.id,
      modulo: "usuarios",
      accion: "consultar_codigo",
      registroId: id,
      descripcion: `Consulta autorizada del código del usuario ${usuario.nombre}.`,
    });
    return { codigo };
  }

  convertirAPublico(usuario: Usuario): UsuarioPublico {
    return {
      id: usuario.id,
      nombre: usuario.nombre,
      correo: usuario.correo,
      telefono: usuario.telefono,
      rol: usuario.rol,
      estado: usuario.estado,
      esAdministradorGeneral: usuario.esAdministradorGeneral,
      createdAt: usuario.createdAt,
      updatedAt: usuario.updatedAt,
      horarioAcceso: usuario.horarioAcceso ?? null,
      accesoTemporalPermitido: usuario.accesoTemporalPermitido ?? null,
      accesoTemporalHasta: usuario.accesoTemporalHasta ?? null,
    };
  }

  private async obtenerPorId(id: string, transaccion?: EntityManager): Promise<Usuario> {
    const repositorio = transaccion?.getRepository(Usuario) ?? this.usuariosRepository;
    const usuario = await repositorio.findOne({
      where: { id },
      lock: transaccion ? { mode: "pessimistic_write" } : undefined,
    });

    if (!usuario) {
      throw new NotFoundException("El usuario solicitado no existe.");
    }

    return usuario;
  }

  private async validarSupervisorSinStock(
    supervisorId: string,
  ): Promise<void> {
    const stocks = await this.bodegasRepository.find({
      where: {
        tipo: TipoBodega.STOCK_SUPERVISOR,
        supervisorId,
      },
      select: {
        id: true,
      },
    });

    if (stocks.length === 0) {
      return;
    }

    const existenciasPendientes = await this.existenciasRepository.count({
      where: stocks.map((stock) => ({
        bodegaId: stock.id,
        cantidad: MoreThan(0),
      })),
    });

    if (existenciasPendientes > 0) {
      throw new ConflictException(
        "No se puede eliminar ni cambiar el rol de este Supervisor mientras tenga productos en stock. Debe distribuirlos o devolverlos al Inventario General.",
      );
    }
  }

  /** Traduce el conflicto de unicidad de PostgreSQL a un mensaje que la interfaz puede mostrar. */
  private async guardarConCorreoIndividual(
    usuario: Usuario, repositorio = this.usuariosRepository,
  ): Promise<Usuario> {
    try {
      return await repositorio.save(usuario);
    } catch (error: unknown) {
      const driverError = (error as { driverError?: { code?: string; constraint?: string } })?.driverError;
      if (driverError?.code === "23505" && driverError.constraint === "UQ_USUARIOS_CORREO_INDIVIDUAL") {
        throw new ConflictException("Este correo ya pertenece a otro usuario.");
      }
      throw error;
    }
  }

  /** Asegura que un correo identifique a una sola persona, sin reescribir cuentas antiguas. */
  private async validarCorreoIndividualDisponible(
    correoRecibido: string,
    usuarioExcluidoId?: string,
  ): Promise<string> {
    const correo = this.normalizarCorreo(correoRecibido);
    if (this.correosCompartidosHeredados.has(correo)) {
      throw new ConflictException(
        "Ese correo se utilizaba para varias cuentas. Ingresa el correo individual del trabajador.",
      );
    }

    const consulta = this.usuariosRepository
      .createQueryBuilder("usuario")
      .where("LOWER(TRIM(usuario.correo)) = :correo", { correo });
    if (usuarioExcluidoId) {
      consulta.andWhere("usuario.id <> :usuarioExcluidoId", { usuarioExcluidoId });
    }

    if ((await consulta.getCount()) > 0) {
      throw new ConflictException("Este correo ya pertenece a otro usuario.");
    }

    return correo;
  }

  private normalizarTelefono(telefono?: string): string | null {
    const valor = telefono?.trim();
    return valor ? valor : null;
  }

  private validarNoAdministradorGeneral(usuario: Usuario): void {
    if (usuario.esAdministradorGeneral) {
      throw new ForbiddenException(
        "El Administrador General está protegido y no puede modificarse.",
      );
    }
  }

  private async validarCodigoDisponible(
    codigo: string,
    usuarioExcluidoId?: string,
  ): Promise<void> {
    const huella = this.crearHuellaCodigo(codigo);

    const consulta = this.usuariosRepository
      .createQueryBuilder("usuario")
      .where("usuario.codigoAccesoBusqueda = :huella", { huella });

    if (usuarioExcluidoId) {
      consulta.andWhere("usuario.id <> :usuarioExcluidoId", {
        usuarioExcluidoId,
      });
    }

    const cantidad = await consulta.getCount();

    if (cantidad > 0) {
      throw new ConflictException(
        "Ya existe un usuario con ese código de acceso.",
      );
    }
  }

  // Autorización reutilizable por operaciones administrativas sensibles.
  async autorizarCodigoAdministradorGeneral(codigo: string): Promise<void> {
    await this.validarAutorizacionAdministradorGeneral(codigo);
  }

  private async validarAutorizacionAdministradorGeneral(
    codigo: string,
  ): Promise<void> {
    const administradorGeneral = await this.usuariosRepository
      .createQueryBuilder("usuario")
      .addSelect("usuario.codigoAccesoHash")
      .where("usuario.esAdministradorGeneral = :protegido", {
        protegido: true,
      })
      .andWhere("usuario.estado = :estado", {
        estado: EstadoUsuario.ACTIVO,
      })
      .getOne();

    if (!administradorGeneral?.codigoAccesoHash) {
      throw new BadRequestException(
        "No se encontró un Administrador General activo.",
      );
    }

    const valido = await this.compararCodigo(
      codigo,
      administradorGeneral.codigoAccesoHash,
    );

    if (!valido) {
      throw new ForbiddenException(
        "El código del Administrador General es incorrecto.",
      );
    }
  }

  private async asegurarAdministradorGeneral(): Promise<void> {
    const existente = await this.usuariosRepository.findOne({
      where: { esAdministradorGeneral: true },
    });

    if (existente) {
      if (
        existente.estado !== EstadoUsuario.ACTIVO ||
        existente.rol !== RolUsuario.ADMINISTRADOR
      ) {
        existente.estado = EstadoUsuario.ACTIVO;
        existente.rol = RolUsuario.ADMINISTRADOR;
        await this.usuariosRepository.save(existente);
      }

      return;
    }

    const nombre =
      normalizarNombre(this.configService.getOrThrow<string>("ADMIN_GENERAL_NAME"));
    const correo = this.normalizarCorreo(
      this.configService.getOrThrow<string>("ADMIN_GENERAL_EMAIL"),
    );
    const codigo =
      this.configService.getOrThrow<string>("ADMIN_GENERAL_CODE");

    await this.validarCodigoDisponible(codigo);

    const administradorGeneral = this.usuariosRepository.create({
      nombre,
      correo,
      telefono: null,
      codigoAccesoHash: await this.crearHashCodigo(codigo),
      codigoAccesoBusqueda: this.crearHuellaCodigo(codigo),
      rol: RolUsuario.ADMINISTRADOR,
      estado: EstadoUsuario.ACTIVO,
      esAdministradorGeneral: true,
    });

    await this.usuariosRepository.save(administradorGeneral);

    this.logger.log(
      "Administrador General creado correctamente en PostgreSQL.",
    );
  }
}
