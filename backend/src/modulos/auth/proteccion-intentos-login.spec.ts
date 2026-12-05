import { ProteccionIntentosLoginService } from "./proteccion-intentos-login.service";
import { LimiteSolicitudesLoginService } from "./limite-solicitudes-login.service";
import { EstadoUsuario } from "../usuarios/enums/estado-usuario.enum";
import type { Usuario } from "../usuarios/entities/usuario.entity";
import type { DataSource } from "typeorm";
import type { UsuariosService } from "../usuarios/usuarios.service";

describe("Seguridad de inicio de sesión: diez errores y bloqueo en el undécimo", () => {
  const fechaBase = new Date("2026-12-04T12:00:00.000Z");

  const usuarioBase = (id: string, correo: string) => ({
    id,
    correo,
    estado: EstadoUsuario.ACTIVO,
    codigoAccesoHash: "hash-bcrypt-ficticio",
    codigoAccesoBusqueda: `huella-${id}`,
    intentosFallidosLogin: 0,
    bloqueadoHastaLogin: null as Date | null,
  });

  function prepararServicio(cuentas = [usuarioBase("u1", "persona@epuleam.com")]) {
    let correoBuscado = "";
    const bloqueos = jest.fn();
    const query = {
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockImplementation((_clausula: string, params: { correo: string }) => {
        correoBuscado = params.correo;
        return query;
      }),
      orderBy: jest.fn().mockReturnThis(),
      setLock: bloqueos.mockReturnThis(),
      getMany: jest.fn().mockImplementation(async () => cuentas.filter((c) => c.correo === correoBuscado).map((c) => ({ ...c }))),
    };
    const repo = {
      createQueryBuilder: jest.fn().mockReturnValue(query),
      update: jest.fn().mockImplementation(async (id: string, valores: Partial<(typeof cuentas)[number]>) => {
        const cuenta = cuentas.find((c) => c.id === id);
        if (cuenta) Object.assign(cuenta, valores);
      }),
    };
    const dataSource = {
      transaction: jest.fn().mockImplementation(async (_nivel: string, accion: (manager: unknown) => Promise<unknown>) => accion({ getRepository: () => repo })),
    };
    const usuariosService = {
      normalizarCorreo: (valor: string) => valor.trim().toLowerCase(),
      compararCodigo: jest.fn().mockImplementation(async (codigo: string) => codigo === "RE12345!"),
      crearHuellaCodigo: (codigo: string) => codigo,
    };
    const service = new ProteccionIntentosLoginService(
      dataSource as unknown as DataSource,
      usuariosService as unknown as UsuariosService,
    );
    return { service, cuentas, repo, query, bloqueos, usuariosService, dataSource };
  }

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(fechaBase);
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("registra errores del 1 al 10 sin bloquear", async () => {
    const { service, cuentas, bloqueos } = prepararServicio();
    for (let indice = 1; indice <= 10; indice += 1) {
      await expect(service.validarIngreso("persona@epuleam.com", "RE12340!")).resolves.toBeNull();
      expect(cuentas[0].intentosFallidosLogin).toBe(indice);
      expect(cuentas[0].bloqueadoHastaLogin).toBeNull();
    }
    expect(bloqueos).toHaveBeenCalledWith("pessimistic_write");
  });

  it("un código mal formado enviado al servidor también cuenta como intento fallido", async () => {
    const { service, cuentas } = prepararServicio();
    await expect(service.validarIngreso("persona@epuleam.com", "codigo-incorrecto")).resolves.toBeNull();
    expect(cuentas[0].intentosFallidosLogin).toBe(1);
  });

  it("bloquea exactamente en el intento 11 incorrecto durante cinco minutos", async () => {
    const { service, cuentas } = prepararServicio();
    for (let indice = 0; indice < 11; indice += 1) {
      await service.validarIngreso("persona@epuleam.com", "RE12340!");
    }
    expect(cuentas[0].bloqueadoHastaLogin?.toISOString()).toBe("2026-12-04T12:05:00.000Z");
    expect(cuentas[0].intentosFallidosLogin).toBe(0);
  });

  it("ni el código correcto permite entrar durante el bloqueo", async () => {
    const cuentas = [usuarioBase("u1", "persona@epuleam.com")];
    cuentas[0].bloqueadoHastaLogin = new Date("2026-12-04T12:05:00.000Z");
    const { service } = prepararServicio(cuentas);
    await expect(service.validarIngreso("persona@epuleam.com", "RE12345!")).resolves.toBeNull();
  });

  it("desbloquea al cumplirse cinco minutos y vuelve a contar desde cero", async () => {
    const cuentas = [usuarioBase("u1", "persona@epuleam.com")];
    cuentas[0].bloqueadoHastaLogin = new Date("2026-12-04T12:05:00.000Z");
    cuentas[0].intentosFallidosLogin = 0;
    const { service } = prepararServicio(cuentas);
    jest.setSystemTime(new Date("2026-12-04T12:05:00.000Z"));
    await service.validarIngreso("persona@epuleam.com", "RE12340!");
    expect(cuentas[0].bloqueadoHastaLogin).toBeNull();
    expect(cuentas[0].intentosFallidosLogin).toBe(1);
  });

  it("ingresar correctamente antes del intento 11 reinicia los errores", async () => {
    const cuentas = [usuarioBase("u1", "persona@epuleam.com")];
    cuentas[0].intentosFallidosLogin = 10;
    const { service } = prepararServicio(cuentas);
    const usuario = await service.validarIngreso(" PERSONA@EPULEAM.COM ", "RE12345!");
    expect(usuario?.id).toBe("u1");
    expect(cuentas[0].intentosFallidosLogin).toBe(0);
    expect(cuentas[0].bloqueadoHastaLogin).toBeNull();
  });

  it("el bloqueo de una persona no bloquea a otra", async () => {
    const cuentas = [usuarioBase("u1", "primera@epuleam.com"), usuarioBase("u2", "segunda@epuleam.com")];
    cuentas[0].bloqueadoHastaLogin = new Date("2026-12-04T12:05:00.000Z");
    const { service } = prepararServicio(cuentas);
    await expect(service.validarIngreso("primera@epuleam.com", "RE12345!")).resolves.toBeNull();
    await expect(service.validarIngreso("segunda@epuleam.com", "RE12345!")).resolves.toMatchObject({ id: "u2" });
  });

  it("las cuentas inactivas no pueden entrar ni cambian su contador", async () => {
    const cuentas = [usuarioBase("u1", "persona@epuleam.com")];
    cuentas[0].estado = EstadoUsuario.INACTIVO;
    const { service, repo } = prepararServicio(cuentas);
    await expect(service.validarIngreso("persona@epuleam.com", "RE12345!")).resolves.toBeNull();
    expect(repo.update).not.toHaveBeenCalled();
  });

  it("correo compartido heredado: no penaliza a varios usuarios por un código equivocado", async () => {
    const cuentas = [usuarioBase("u1", "responsable@epuleam.com"), usuarioBase("u2", "responsable@epuleam.com")];
    const { service, repo } = prepararServicio(cuentas);
    await expect(service.validarIngreso("responsable@epuleam.com", "RE12340!")).resolves.toBeNull();
    expect(repo.update).not.toHaveBeenCalled();
  });

  it("distingue credenciales incorrectas sin revelar información de cuentas inexistentes", async () => {
    const { service } = prepararServicio();
    await expect(service.evaluarIngreso("persona@epuleam.com", "MAL")).resolves.toEqual({ tipo: "credenciales_incorrectas" });
    await expect(service.evaluarIngreso("no-existe@epuleam.com", "MAL")).resolves.toEqual({ tipo: "credenciales_incorrectas" });
  });

  it("en el error número 11 informa bloqueo y mantiene el contador en cero", async () => {
    const { service, cuentas } = prepararServicio();
    for (let n = 0; n < 10; n += 1) {
      await expect(service.evaluarIngreso("persona@epuleam.com", "MAL")).resolves.toEqual({ tipo: "credenciales_incorrectas" });
    }
    await expect(service.evaluarIngreso("persona@epuleam.com", "MAL")).resolves.toEqual({ tipo: "bloqueo_cinco_minutos", segundosRestantes: 300 });
    expect(cuentas[0].intentosFallidosLogin).toBe(0);
  });

  it("informa cuánto resta del bloqueo sin dejar ingresar con código correcto", async () => {
    const cuentas = [usuarioBase("u1", "persona@epuleam.com")];
    cuentas[0].bloqueadoHastaLogin = new Date("2026-12-04T12:05:00.000Z");
    const { service } = prepararServicio(cuentas);
    jest.setSystemTime(new Date("2026-12-04T12:03:30.000Z"));
    await expect(service.evaluarIngreso("persona@epuleam.com", "RE12345!")).resolves.toEqual({ tipo: "bloqueo_cinco_minutos", segundosRestantes: 90 });
  });

  it("solo revela que la cuenta está inactiva tras comprobar un código correcto", async () => {
    const cuentas = [usuarioBase("u1", "persona@epuleam.com")];
    cuentas[0].estado = EstadoUsuario.INACTIVO;
    const { service } = prepararServicio(cuentas);
    await expect(service.evaluarIngreso("persona@epuleam.com", "MAL")).resolves.toEqual({ tipo: "credenciales_incorrectas" });
    await expect(service.evaluarIngreso("persona@epuleam.com", "RE12345!")).resolves.toEqual({ tipo: "cuenta_inactiva" });
  });

  it("se protege contra peticiones excesivas desde la misma IP", () => {
    const guardia = new LimiteSolicitudesLoginService();
    for (let n = 0; n < 240; n += 1) {
      expect(() => guardia.verificar("127.0.0.1")).not.toThrow();
    }
    expect(() => guardia.verificar("127.0.0.1")).toThrow();
    expect(() => guardia.verificar("127.0.0.2")).not.toThrow();
    jest.setSystemTime(new Date(fechaBase.getTime() + 5 * 60_000));
    expect(() => guardia.verificar("127.0.0.1")).not.toThrow();
  });
});
