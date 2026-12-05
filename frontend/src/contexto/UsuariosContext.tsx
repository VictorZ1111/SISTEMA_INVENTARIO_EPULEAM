import axios from "axios";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  cambiarEstadoUsuarioApi,
  configurarAccesoTemporalApi,
  cancelarAccesoTemporalApi,
  crearUsuarioApi,
  editarUsuarioApi,
  eliminarAsignacionesUsuarioApi,
  eliminarUsuarioApi,
  obtenerAsignacionesApi,
  obtenerBodegasActivasApi,
  obtenerDirectorioAsignacionesApi,
  obtenerUsuarioApi,
  obtenerUsuariosApi,
  reemplazarAsignacionesUsuarioApi,
  restablecerCodigoAccesoApi,
  type BodegaBackend,
  type RolBackend,
  type UsuarioBackend,
} from "../api/usuariosApi";
import { useAuth } from "./AuthContext";
import type { Bodega } from "../tipos/bodega";
import type { EstadoUsuario, RolUsuario, Usuario } from "../tipos/usuario";
import type { HorarioSemanal } from "../tipos/horarioAcceso";

interface UsuarioFormulario {
  nombre: string;
  correo: string;
  rol: RolUsuario;
  estado?: EstadoUsuario;
  telefono?: string;
  cargo?: string;
  bodegaAsignada?: string;
  bodegasAsignadas?: string[];
  codigoAcceso?: string;
  horarioAcceso?: HorarioSemanal;
}

interface UsuariosContexto {
  usuarios: Usuario[];
  bodegasDisponibles: Bodega[];
  cargandoUsuarios: boolean;
  recargarUsuarios: () => Promise<void>;
  agregarUsuario: (usuario: UsuarioFormulario) => Promise<Usuario>;
  editarUsuario: (
    id: string | number,
    usuario: UsuarioFormulario,
  ) => Promise<Usuario>;
  cambiarEstadoUsuario: (
    id: string | number,
    estado: EstadoUsuario,
  ) => Promise<Usuario>;
  configurarAccesoTemporalUsuario: (id: string | number, permitido: boolean) => Promise<void>;
  cancelarAccesoTemporalUsuario: (id: string | number) => Promise<void>;
  eliminarUsuario: (id: string | number) => Promise<void>;
  obtenerUsuarioPorId: (id: string | number) => Usuario | undefined;
  restablecerCodigoAcceso: (
    id: string | number,
    nuevoCodigo: string,
    codigoAdministradorGeneral: string,
  ) => Promise<void>;
}

const UsuariosContext = createContext<UsuariosContexto | undefined>(undefined);

interface Props {
  children: ReactNode;
}

function convertirRolBackend(rol: RolBackend): RolUsuario {
  return rol === "administrador" ? "admin" : rol;
}

function convertirRolFrontend(rol: RolUsuario): RolBackend {
  return rol === "admin" ? "administrador" : rol;
}

function obtenerCargoPorRol(rol: RolUsuario) {
  if (rol === "admin") return "Administrador del sistema";
  if (rol === "responsable") return "Responsable de sucursal";
  return "Supervisor de bodega";
}

function obtenerMensajeError(error: unknown) {
  if (axios.isAxiosError(error)) {
    const mensaje = error.response?.data?.message;

    if (Array.isArray(mensaje)) return mensaje.join(" ");
    if (typeof mensaje === "string" && mensaje.trim()) return mensaje;
    if (!error.response) {
      return "No se pudo conectar con el servidor. Verifica que el backend esté encendido.";
    }
  }

  if (error instanceof Error && error.message.trim()) return error.message;
  return "No se pudo completar la operación de usuarios.";
}

function convertirBodega(bodega: BodegaBackend): Bodega {
  return {
    id: bodega.id,
    nombre: bodega.nombre,
    descripcion: bodega.descripcion || "",
    ubicacion: "",
    responsable: "",
    estado: bodega.estado,
    stockTotal: 0,
    tipo: bodega.tipo,
  };
}

export function UsuariosProvider({ children }: Props) {
  const { usuarioActual, cargandoSesion } = useAuth();
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [bodegasDisponibles, setBodegasDisponibles] = useState<Bodega[]>([]);
  const [cargandoUsuarios, setCargandoUsuarios] = useState(false);

  const recargarUsuarios = useCallback(async () => {
    if (!usuarioActual) {
      setUsuarios([]);
      setBodegasDisponibles([]);
      return;
    }

    setCargandoUsuarios(true);

    try {
      if (usuarioActual.rol === "admin") {
        const [usuariosBackend, asignacionesBackend, bodegasBackend] =
          await Promise.all([
            obtenerUsuariosApi(),
            obtenerAsignacionesApi(),
            obtenerBodegasActivasApi(),
          ]);

        const asignacionesPorUsuario = new Map<string, string[]>();

        asignacionesBackend.forEach((asignacion) => {
          const actuales =
            asignacionesPorUsuario.get(asignacion.usuario.id) || [];
          actuales.push(asignacion.bodega.nombre);
          asignacionesPorUsuario.set(asignacion.usuario.id, actuales);
        });

        const usuariosConvertidos: Usuario[] = usuariosBackend.map(
          (usuario) => {
            const rol = convertirRolBackend(usuario.rol);
            const bodegasAsignadas = Array.from(
              new Set(asignacionesPorUsuario.get(usuario.id) || []),
            );

            return {
              id: usuario.id,
              nombre: usuario.nombre,
              correo: usuario.correo,
              rol,
              estado: usuario.estado,
              telefono: usuario.telefono || "",
              cargo: obtenerCargoPorRol(rol),
              bodegasAsignadas,
              bodegaAsignada: bodegasAsignadas[0] || "",
              esAdministradorGeneral: usuario.esAdministradorGeneral,
              horarioAcceso: usuario.horarioAcceso,
              accesoTemporalPermitido: usuario.accesoTemporalPermitido,
              accesoTemporalHasta: usuario.accesoTemporalHasta,
            };
          },
        );

        setUsuarios(usuariosConvertidos);
        setBodegasDisponibles(bodegasBackend.map(convertirBodega));
        return;
      }

      const data = await obtenerDirectorioAsignacionesApi();
      const usuariosPorId = new Map<string, Usuario>();

      data.forEach((asignacion) => {
        const rol = convertirRolBackend(asignacion.usuario.rol);
        const existente = usuariosPorId.get(asignacion.usuario.id);
        const bodegasAsignadas = Array.from(
          new Set([
            ...(existente?.bodegasAsignadas || []),
            asignacion.bodega.nombre,
          ]),
        );

        usuariosPorId.set(asignacion.usuario.id, {
          id: asignacion.usuario.id,
          nombre: asignacion.usuario.nombre,
          correo: "",
          rol,
          estado: asignacion.usuario.estado,
          cargo: obtenerCargoPorRol(rol),
          bodegasAsignadas,
          bodegaAsignada: bodegasAsignadas[0] || "",
        });
      });

      setUsuarios(Array.from(usuariosPorId.values()));
      setBodegasDisponibles([]);
    } catch (error) {
      if (usuarioActual.rol !== "admin") {
        setUsuarios([]);
        setBodegasDisponibles([]);
      }
      throw new Error(obtenerMensajeError(error));
    } finally {
      setCargandoUsuarios(false);
    }
  }, [usuarioActual]);

  useEffect(() => {
    if (cargandoSesion) return;

    if (!usuarioActual) {
      setUsuarios([]);
      setBodegasDisponibles([]);
      return;
    }

    void recargarUsuarios().catch(() => undefined);
  }, [usuarioActual, cargandoSesion, recargarUsuarios]);

  const obtenerIdsBodegas = useCallback(
    (nombres: string[] = []) => {
      const ids = nombres.map((nombre) => {
        const bodega = bodegasDisponibles.find(
          (item) =>
            item.nombre.trim().toLowerCase() === nombre.trim().toLowerCase(),
        );

        if (!bodega) {
          throw new Error(`La bodega ${nombre} ya no está disponible.`);
        }

        return String(bodega.id);
      });

      return Array.from(new Set(ids));
    },
    [bodegasDisponibles],
  );

  const agregarUsuario = useCallback(
    async (nuevoUsuario: UsuarioFormulario) => {
      let usuarioCreado: UsuarioBackend | null = null;

      try {
        usuarioCreado = await crearUsuarioApi({
          nombre: nuevoUsuario.nombre.trim(),
          correo: nuevoUsuario.correo.trim().toLowerCase(),
          telefono: nuevoUsuario.telefono?.trim() || undefined,
          rol: convertirRolFrontend(nuevoUsuario.rol),
          codigoAcceso: nuevoUsuario.codigoAcceso?.trim(),
          horarioAcceso: nuevoUsuario.horarioAcceso ?? null,
        });

        if (nuevoUsuario.rol !== "admin") {
          const bodegaIds = obtenerIdsBodegas(nuevoUsuario.bodegasAsignadas);
          await reemplazarAsignacionesUsuarioApi(usuarioCreado.id, bodegaIds);
        }

        await recargarUsuarios();

        const creado = await obtenerUsuarioApi(usuarioCreado.id);
        const rol = convertirRolBackend(creado.rol);

        const usuarioFinal: Usuario = {
          id: creado.id,
          nombre: creado.nombre,
          correo: creado.correo,
          rol,
          estado: creado.estado,
          telefono: creado.telefono || "",
          cargo: obtenerCargoPorRol(rol),
          bodegasAsignadas: nuevoUsuario.bodegasAsignadas || [],
          bodegaAsignada: nuevoUsuario.bodegasAsignadas?.[0] || "",
          esAdministradorGeneral: creado.esAdministradorGeneral,
        };

        return usuarioFinal;
      } catch (error) {
        if (usuarioCreado) {
          try {
            await eliminarUsuarioApi(usuarioCreado.id);
          } catch {
            // El error original es más útil para el usuario.
          }

          await recargarUsuarios().catch(() => undefined);
        }

        throw new Error(obtenerMensajeError(error));
      }
    },
    [obtenerIdsBodegas, recargarUsuarios],
  );

  const editarUsuario = useCallback(
    async (id: string | number, usuarioActualizado: UsuarioFormulario) => {
      const idTexto = String(id);
      const usuarioAnterior = usuarios.find(
        (usuario) => String(usuario.id) === idTexto,
      );

      try {
        const bodegaIds =
          usuarioActualizado.rol === "admin"
            ? []
            : obtenerIdsBodegas(usuarioActualizado.bodegasAsignadas);

        if (
          usuarioActualizado.rol === "admin" &&
          usuarioAnterior?.rol !== "admin"
        ) {
          await eliminarAsignacionesUsuarioApi(idTexto);
        }

        const data = await editarUsuarioApi(idTexto, {
          horarioAcceso: usuarioActualizado.horarioAcceso ?? null,
          nombre: usuarioActualizado.nombre.trim(),
          correo: usuarioActualizado.correo.trim().toLowerCase(),
          telefono: usuarioActualizado.telefono?.trim() || "",
          rol: convertirRolFrontend(usuarioActualizado.rol),
        });

        if (usuarioActualizado.rol !== "admin") {
          await reemplazarAsignacionesUsuarioApi(idTexto, bodegaIds);
        }

        await recargarUsuarios();

        const rol = convertirRolBackend(data.rol);
        return {
          id: data.id,
          nombre: data.nombre,
          correo: data.correo,
          rol,
          estado: data.estado,
          telefono: data.telefono || "",
          cargo: obtenerCargoPorRol(rol),
          bodegasAsignadas: usuarioActualizado.bodegasAsignadas || [],
          bodegaAsignada: usuarioActualizado.bodegasAsignadas?.[0] || "",
          esAdministradorGeneral: data.esAdministradorGeneral,
        } satisfies Usuario;
      } catch (error) {
        await recargarUsuarios().catch(() => undefined);
        throw new Error(obtenerMensajeError(error));
      }
    },
    [obtenerIdsBodegas, recargarUsuarios, usuarios],
  );

  const cambiarEstadoUsuario = useCallback(
    async (id: string | number, estado: EstadoUsuario) => {
      try {
        const data = await cambiarEstadoUsuarioApi(String(id), estado);
        await recargarUsuarios();

        const rol = convertirRolBackend(data.rol);
        return {
          id: data.id,
          nombre: data.nombre,
          correo: data.correo,
          rol,
          estado: data.estado,
          telefono: data.telefono || "",
          cargo: obtenerCargoPorRol(rol),
          esAdministradorGeneral: data.esAdministradorGeneral,
        } satisfies Usuario;
      } catch (error) {
        throw new Error(obtenerMensajeError(error));
      }
    },
    [recargarUsuarios],
  );

  const configurarAccesoTemporalUsuario = useCallback(async (id: string | number, permitido: boolean) => {
    try {
      await configurarAccesoTemporalApi(String(id), permitido);
      await recargarUsuarios();
    } catch (error) {
      throw new Error(obtenerMensajeError(error));
    }
  }, [recargarUsuarios]);

  const cancelarAccesoTemporalUsuario = useCallback(async (id: string | number) => {
    try {
      await cancelarAccesoTemporalApi(String(id));
      await recargarUsuarios();
    } catch (error) {
      throw new Error(obtenerMensajeError(error));
    }
  }, [recargarUsuarios]);

  const eliminarUsuario = useCallback(
    async (id: string | number) => {
      try {
        await eliminarUsuarioApi(String(id));
        await recargarUsuarios();
      } catch (error) {
        throw new Error(obtenerMensajeError(error));
      }
    },
    [recargarUsuarios],
  );

  const restablecerCodigoAcceso = useCallback(
    async (
      id: string | number,
      nuevoCodigo: string,
      codigoAdministradorGeneral: string,
    ) => {
      try {
        await restablecerCodigoAccesoApi(
          String(id),
          nuevoCodigo.trim(),
          codigoAdministradorGeneral.trim(),
        );
      } catch (error) {
        throw new Error(obtenerMensajeError(error));
      }
    },
    [],
  );

  const obtenerUsuarioPorId = useCallback(
    (id: string | number) =>
      usuarios.find((usuario) => String(usuario.id) === String(id)),
    [usuarios],
  );

  const valor = useMemo(
    () => ({
      usuarios,
      bodegasDisponibles,
      cargandoUsuarios,
      recargarUsuarios,
      agregarUsuario,
      editarUsuario,
      cambiarEstadoUsuario,
      configurarAccesoTemporalUsuario,
      cancelarAccesoTemporalUsuario,
      eliminarUsuario,
      obtenerUsuarioPorId,
      restablecerCodigoAcceso,
    }),
    [
      usuarios,
      bodegasDisponibles,
      cargandoUsuarios,
      recargarUsuarios,
      agregarUsuario,
      editarUsuario,
      cambiarEstadoUsuario,
      configurarAccesoTemporalUsuario,
      cancelarAccesoTemporalUsuario,
      eliminarUsuario,
      obtenerUsuarioPorId,
      restablecerCodigoAcceso,
    ],
  );

  return (
    <UsuariosContext.Provider value={valor}>
      {children}
    </UsuariosContext.Provider>
  );
}

export function useUsuarios() {
  const contexto = useContext(UsuariosContext);

  if (!contexto) {
    throw new Error("useUsuarios debe usarse dentro de UsuariosProvider");
  }

  return contexto;
}
