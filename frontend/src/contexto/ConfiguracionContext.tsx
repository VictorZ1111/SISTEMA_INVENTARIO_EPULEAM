import axios from "axios";
import { obtenerUnidadesApi, guardarUnidadApi, eliminarUnidadApi, type DatosUnidadMedida, type UnidadMedida } from "../api/unidadesApi";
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
  cambiarEstadoCategoriaApi,
  crearCategoriaApi,
  editarCategoriaApi,
  eliminarCategoriaApi,
  obtenerCategoriasApi,
  type CategoriaBackend,
} from "../api/categoriasApi";
import { useAuth } from "./AuthContext";

export interface CategoriaProducto {
  id: string;
  nombre: string;
  descripcion: string;
  estado: "activa" | "inactiva";
}

interface ConfiguracionContexto {
  unidades: UnidadMedida[];
  recargarUnidades: () => Promise<void>;
  guardarUnidad: (datos: DatosUnidadMedida, codigo?: string) => Promise<void>;
  eliminarUnidad: (codigo: string) => Promise<void>;
  permiteDecimales: (codigo?: string) => boolean;
  abreviarUnidad: (codigo?: string | null) => string;
  categorias: CategoriaProducto[];
  categoriasActivas: CategoriaProducto[];
  cargandoCategorias: boolean;
  recargarCategorias: () => Promise<void>;
  agregarCategoria: (
    nombre: string,
    descripcion: string,
  ) => Promise<CategoriaProducto>;
  editarCategoria: (
    id: string,
    nombre: string,
    descripcion: string,
  ) => Promise<CategoriaProducto>;
  eliminarCategoria: (id: string) => Promise<void>;
  cambiarEstadoCategoria: (
    id: string,
    estado: "activa" | "inactiva",
  ) => Promise<CategoriaProducto>;
}

const ConfiguracionContext = createContext<ConfiguracionContexto | undefined>(
  undefined,
);

interface Props {
  children: ReactNode;
}

function convertirCategoria(categoria: CategoriaBackend): CategoriaProducto {
  return {
    id: categoria.id,
    nombre: categoria.nombre,
    descripcion: categoria.descripcion || "",
    estado: categoria.estado,
  };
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
  return "No se pudo completar la operación de configuración.";
}

export function ConfiguracionProvider({ children }: Props) {
  const { usuarioActual, cargandoSesion } = useAuth();
  const [unidades, setUnidades] = useState<UnidadMedida[]>([]);
  const recargarUnidades = useCallback(async () => {
    if (!usuarioActual) { setUnidades([]); return; }
    setUnidades(await obtenerUnidadesApi());
  }, [usuarioActual]);
  useEffect(() => {
    if (!cargandoSesion) void recargarUnidades().catch(() => setUnidades([]));
  }, [cargandoSesion, recargarUnidades]);
  const guardarUnidad = useCallback(async (datos: DatosUnidadMedida, codigo?: string) => {
    try {
      const unidad = await guardarUnidadApi(datos, codigo);
      setUnidades(actuales => [...actuales.filter(u => u.codigo !== unidad.codigo), unidad]
        .sort((a,b) => a.nombre.localeCompare(b.nombre, "es")));
    } catch (error) { throw new Error(obtenerMensajeError(error)); }
  }, []);
  const eliminarUnidad = useCallback(async (codigo: string) => {
    try { await eliminarUnidadApi(codigo); setUnidades(actuales => actuales.filter(u => u.codigo !== codigo)); }
    catch (error) { throw new Error(obtenerMensajeError(error)); }
  }, []);
  const permiteDecimales = useCallback((codigo?: string) => unidades.find(u => u.codigo === codigo)?.decimales ?? false, [unidades]);
  const abreviarUnidad = useCallback((codigo?: string | null) => unidades.find(u => u.codigo === codigo)?.abreviatura ??
    (codigo && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(codigo) ? "—" : codigo || "Unidad"), [unidades]);
  const [categorias, setCategorias] = useState<CategoriaProducto[]>([]);
  const [cargandoCategorias, setCargandoCategorias] = useState(false);

  const recargarCategorias = useCallback(async () => {
    if (!usuarioActual) {
      setCategorias([]);
      return;
    }

    setCargandoCategorias(true);

    try {
      const data = await obtenerCategoriasApi();
      setCategorias(data.map(convertirCategoria));
    } catch (error) {
      throw new Error(obtenerMensajeError(error));
    } finally {
      setCargandoCategorias(false);
    }
  }, [usuarioActual]);

  useEffect(() => {
    if (cargandoSesion) return;

    if (!usuarioActual) {
      setCategorias([]);
      return;
    }

    void recargarCategorias().catch(() => {
      setCategorias([]);
    });
  }, [cargandoSesion, usuarioActual, recargarCategorias]);

  const categoriasActivas = useMemo(
    () => categorias.filter((categoria) => categoria.estado === "activa"),
    [categorias],
  );

  const agregarCategoria = useCallback(
    async (nombre: string, descripcion: string) => {
      try {
        const data = await crearCategoriaApi(nombre.trim(), descripcion.trim());

        const nuevaCategoria = convertirCategoria(data);
        setCategorias((actuales) =>
          [nuevaCategoria, ...actuales].sort((a, b) =>
            a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }),
          ),
        );

        return nuevaCategoria;
      } catch (error) {
        throw new Error(obtenerMensajeError(error));
      }
    },
    [],
  );

  const editarCategoria = useCallback(
    async (id: string, nombre: string, descripcion: string) => {
      try {
        const data = await editarCategoriaApi(
          id,
          nombre.trim(),
          descripcion.trim(),
        );

        const actualizada = convertirCategoria(data);
        setCategorias((actuales) =>
          actuales
            .map((categoria) =>
              categoria.id === id ? actualizada : categoria,
            )
            .sort((a, b) =>
              a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }),
            ),
        );

        return actualizada;
      } catch (error) {
        throw new Error(obtenerMensajeError(error));
      }
    },
    [],
  );

  const eliminarCategoria = useCallback(async (id: string) => {
    try {
      await eliminarCategoriaApi(id);
      setCategorias((actuales) =>
        actuales.filter((categoria) => categoria.id !== id),
      );
    } catch (error) {
      throw new Error(obtenerMensajeError(error));
    }
  }, []);

  const cambiarEstadoCategoria = useCallback(
    async (id: string, estado: "activa" | "inactiva") => {
      try {
        const data = await cambiarEstadoCategoriaApi(id, estado);

        const actualizada = convertirCategoria(data);
        setCategorias((actuales) =>
          actuales.map((categoria) =>
            categoria.id === id ? actualizada : categoria,
          ),
        );

        return actualizada;
      } catch (error) {
        throw new Error(obtenerMensajeError(error));
      }
    },
    [],
  );

  const valor = useMemo(
    () => ({
      unidades, recargarUnidades, guardarUnidad, eliminarUnidad, permiteDecimales, abreviarUnidad,
      categorias,
      categoriasActivas,
      cargandoCategorias,
      recargarCategorias,
      agregarCategoria,
      editarCategoria,
      eliminarCategoria,
      cambiarEstadoCategoria,
    }),
    [
      unidades, recargarUnidades, guardarUnidad, eliminarUnidad, permiteDecimales, abreviarUnidad,
      categorias,
      categoriasActivas,
      cargandoCategorias,
      recargarCategorias,
      agregarCategoria,
      editarCategoria,
      eliminarCategoria,
      cambiarEstadoCategoria,
    ],
  );

  return (
    <ConfiguracionContext.Provider value={valor}>
      {children}
    </ConfiguracionContext.Provider>
  );
}

export function useConfiguracion() {
  const contexto = useContext(ConfiguracionContext);

  if (!contexto) {
    throw new Error(
      "useConfiguracion debe usarse dentro de ConfiguracionProvider",
    );
  }

  return contexto;
}
