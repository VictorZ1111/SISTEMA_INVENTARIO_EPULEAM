import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import * as bcrypt from "bcrypt";

import { EstadoUsuario } from "../usuarios/enums/estado-usuario.enum";
import { Usuario } from "../usuarios/entities/usuario.entity";
import { UsuariosService } from "../usuarios/usuarios.service";

export type ResultadoIngreso =
  | { tipo: "autorizado"; usuario: Usuario }
  | { tipo: "credenciales_incorrectas" }
  | { tipo: "cuenta_inactiva" }
  | { tipo: "bloqueo_cinco_minutos"; segundosRestantes: number };

/**
 * Diez errores seguidos son tolerados. Si el intento número once también
 * es incorrecto, el inicio de sesión de ESTA cuenta se suspende cinco minutos.
 * La operación y sus contadores se serializan con bloqueo de fila en PostgreSQL;
 * nunca se guarda un código de acceso en logs ni en la respuesta HTTP.
 */
@Injectable()
export class ProteccionIntentosLoginService {
  private readonly erroresPermitidos = 10;
  private readonly bloqueoMilisegundos = 5 * 60 * 1000;

  // Hash falso para reducir diferencias de tiempo al consultar correos inexistentes.
  // Se genera una vez; el valor no es una credencial utilizable.
  private readonly hashSimulado = bcrypt.hash("CODIGO_FICTICIO_NO_USAR_PARA_INGRESAR", 12);

  constructor(
    private readonly dataSource: DataSource,
    private readonly usuariosService: UsuariosService,
  ) {}

  // API previa para pruebas y compatibilidad; los detalles se consumen desde AuthService.
  async validarIngreso(correoRecibido: string, codigo: string): Promise<Usuario | null> {
    const resultado = await this.evaluarIngreso(correoRecibido, codigo);
    return resultado.tipo === "autorizado" ? resultado.usuario : null;
  }

  async evaluarIngreso(correoRecibido: string, codigo: string): Promise<ResultadoIngreso> {
    const correo = this.usuariosService.normalizarCorreo(correoRecibido);

    return this.dataSource.transaction<ResultadoIngreso>("READ COMMITTED", async (administrador) => {
      const repositorio = administrador.getRepository(Usuario);
      const posibles = await repositorio
        .createQueryBuilder("usuario")
        .addSelect("usuario.codigoAccesoHash")
        .addSelect("usuario.codigoAccesoBusqueda")
        .addSelect("usuario.intentosFallidosLogin")
        .addSelect("usuario.bloqueadoHastaLogin")
        .where("LOWER(TRIM(usuario.correo)) = :correo", { correo })
        .orderBy("usuario.id", "ASC")
        .setLock("pessimistic_write")
        .getMany();

      if (posibles.length === 0) {
        await bcrypt.compare(codigo, await this.hashSimulado);
        return { tipo: "credenciales_incorrectas" };
      }

      // Compatibilidad temporal para correos de rol antiguos aún compartidos.
      // El código individual identifica una cuenta, pero un error no puede
      // atribuirse a una persona concreta: nunca bloquear a todo el grupo.
      const cuenta = posibles.length === 1
        ? posibles[0]
        : posibles.find((candidata) => candidata.codigoAccesoBusqueda === this.usuariosService.crearHuellaCodigo(codigo));

      if (!cuenta?.codigoAccesoHash) {
        await bcrypt.compare(codigo, await this.hashSimulado);
        return { tipo: "credenciales_incorrectas" };
      }

      const codigoCorrecto = await this.usuariosService.compararCodigo(codigo, cuenta.codigoAccesoHash);
      if (cuenta.estado !== EstadoUsuario.ACTIVO) {
        // Solo informamos la inactivación cuando ya se demostró conocer el código;
        // un código incorrecto nunca permite descubrir el estado de una cuenta.
        return codigoCorrecto ? { tipo: "cuenta_inactiva" } : { tipo: "credenciales_incorrectas" };
      }

      const ahora = new Date();
      const hasta = cuenta.bloqueadoHastaLogin ? new Date(cuenta.bloqueadoHastaLogin) : null;
      if (hasta && hasta.getTime() > ahora.getTime()) {
        // Ni siquiera un código correcto permite el acceso mientras siga el bloqueo.
        return {
          tipo: "bloqueo_cinco_minutos",
          segundosRestantes: Math.max(1, Math.ceil((hasta.getTime() - ahora.getTime()) / 1000)),
        };
      }

      if (codigoCorrecto) {
        // No hacemos que un login altere nombre, rol, horarios o existencias.
        await repositorio.update(cuenta.id, {
          intentosFallidosLogin: 0,
          bloqueadoHastaLogin: null,
        });
        return { tipo: "autorizado", usuario: cuenta };
      }

      // Un correo compartido no permite identificar quién erró el código.
      // Al pasar a correos individuales, cada cuenta dispone de su propio contador.
      if (posibles.length !== 1) return { tipo: "credenciales_incorrectas" };

      const erroresAnteriores = hasta ? 0 : Math.max(0, cuenta.intentosFallidosLogin ?? 0);
      const erroresNuevos = erroresAnteriores + 1;
      if (erroresNuevos > this.erroresPermitidos) {
        await repositorio.update(cuenta.id, {
          intentosFallidosLogin: 0,
          bloqueadoHastaLogin: new Date(ahora.getTime() + this.bloqueoMilisegundos),
        });
        // Responder DESPUÉS de confirmar la transacción para no perder el contador.
        return { tipo: "bloqueo_cinco_minutos", segundosRestantes: 300 };
      }

      await repositorio.update(cuenta.id, {
        intentosFallidosLogin: erroresNuevos,
        bloqueadoHastaLogin: null,
      });
      return { tipo: "credenciales_incorrectas" };
    });
  }
}
