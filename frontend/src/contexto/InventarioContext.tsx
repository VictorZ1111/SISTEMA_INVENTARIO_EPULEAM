import { listarPrestamosApi } from "../api/prestamosApi";
import { anunciarCambioInventario, escucharCambiosInventario } from "../utilidades/actualizacionInventario";
import { cantidadValida } from "../utilidades/cantidades";
import axios from "axios";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
  type ReactNode,
} from "react";

import type { Producto } from "../tipos/producto";
import type { Movimiento } from "../tipos/movimiento";
import type {
  Solicitud,
  EstadoSolicitud,
  EntregaSolicitud,
  ResultadoAtencionSolicitud,
} from "../tipos/solicitud";

import { normalizarNombreBodega } from "../utilidades/asignacionesUsuarios";
import {
  convertirMovimientoBackend,
  convertirProductoBackend,
  convertirSolicitudBackend,
} from "../utilidades/mapeadoresInventario";
import {
  cambiarEstadoProductoApi,
  crearProductoApi,
  editarProductoApi,
  eliminarProductoApi,
  obtenerBodegasInventarioApi,
  obtenerInventarioFrontendApi,
  obtenerProductosOcultosApi,
  transferirProductoApi,
} from "../api/inventarioApi";
import {
  obtenerMovimientosApi,
  reversarMovimientoApi,
} from "../api/movimientosApi";
import {
  atenderSolicitudApi,
  crearSolicitudApi,
  editarSolicitudApi,
  obtenerSolicitudesApi,
  rechazarSolicitudApi,
  revertirSolicitudApi,
} from "../api/solicitudesApi";
import { useAuth } from "./AuthContext";
import { useConfiguracion } from "./ConfiguracionContext";

export interface InventarioBodega {
  id: string | number;
  productoId: string | number;
  codigo: string;
  descripcion: string;
  categoria: string;
  unidad: string;
  cantidad: number;
  bodega: string;
  fechaAsignacion: string;
  producto?: Producto;
}

interface DatosDistribucion {
  productoId: string | number;
  cantidad: number;
  destino: string;
  observacion: string;
}

interface DatosDistribucionAutomatica {
  productoId: string | number;
  cantidadTotal: number;
  destinos: string[];
  observacion: string;
}

type NuevaSolicitud = Omit<Solicitud, "id" | "fecha">;

interface ResultadoOperacionInventario {
  ok: boolean;
  mensaje?: string;
}

interface InventarioContexto {
  productos: Producto[];
  movimientos: Movimiento[];
  inventarioBodegas: InventarioBodega[];
  solicitudes: Solicitud[];
  recargarDatosInventario: () => Promise<void>;
  recargarSolicitudes: (signal?: AbortSignal) => Promise<void>;

  agregarProducto: (
    producto: Omit<Producto, "id" | "fechaRegistro">,
  ) => Promise<ResultadoOperacionInventario>;
  editarProducto: (
    id: string | number,
    productoActualizado: Omit<Producto, "id" | "fechaRegistro">,
    opciones: { sinAjusteCantidad?: boolean; codigoAdministradorGeneral: string },
  ) => Promise<ResultadoOperacionInventario>;
  cambiarEstadoProducto: (
    id: string | number,
    estado: Producto["estado"],
  ) => Promise<ResultadoOperacionInventario>;
  eliminarProducto: (datos: { id: string | number; observacion?: string; codigoAdministradorGeneral: string; cantidad: number; bodegaId: string }) => Promise<ResultadoOperacionInventario>;

  distribuirProducto: (datos: DatosDistribucion) => Promise<boolean>;
  distribuirAutomaticamenteConsumible: (
    datos: DatosDistribucionAutomatica
  ) => Promise<boolean>;

  agregarSolicitud: (solicitud: NuevaSolicitud, claveEnvio?: string) => Promise<ResultadoAtencionSolicitud>;
  editarSolicitud: (id: string | number, solicitud: NuevaSolicitud) => Promise<ResultadoAtencionSolicitud>;
  cambiarEstadoSolicitud: (
    id: string | number,
    estado: EstadoSolicitud,
    observacionAdmin?: string,
    versionEsperada?: string,
  ) => Promise<ResultadoAtencionSolicitud>;
  atenderSolicitud: (
    id: string | number,
    entregas: EntregaSolicitud[],
    observacionAdmin?: string,
    fechaPrevista?: string,
    versionEsperada?: string,
  ) => Promise<ResultadoAtencionSolicitud>;
  reversarAtencionSolicitud: (
    id: string | number,
    observacion: string,
  ) => Promise<ResultadoAtencionSolicitud>;
  reversarMovimientoSolicitud: (
    movimientoId: string | number,
    observacion: string,
  ) => Promise<ResultadoAtencionSolicitud>;
  reversarRechazoSolicitud: (
    id: string | number,
    observacion: string,
  ) => Promise<ResultadoAtencionSolicitud>;

  obtenerProductoPorId: (id: string | number) => Producto | undefined;
  obtenerInventarioPorBodega: (nombreBodega: string) => InventarioBodega[];
}

const InventarioContext = createContext<InventarioContexto | undefined>(
  undefined
);

interface Props {
  children: ReactNode;
}

function obtenerMensajeErrorInventario(error: unknown) {
  if (axios.isAxiosError(error)) {
    const mensaje = error.response?.data?.message;
    if (Array.isArray(mensaje)) return mensaje.join(" ");
    if (typeof mensaje === "string" && mensaje.trim()) return mensaje;
    if (!error.response) {
      return "No se pudo conectar con el servidor. Verifica que el backend esté encendido.";
    }
  }

  if (error instanceof Error && error.message.trim()) return error.message;
  return "No se pudo completar la operación de inventario.";
}

export function InventarioProvider({ children }: Props) {
  const { usuarioActual, cargandoSesion } = useAuth();
  const { categoriasActivas, permiteDecimales } = useConfiguracion();

  const [productos, setProductos] = useState<Producto[]>([]);
  const [inventarioBodegas, setInventarioBodegas] = useState<InventarioBodega[]>([]);

  const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
  const [solicitudes, setSolicitudes] = useState<Solicitud[]>([]);

  const lecturaSolicitudes = useRef(0);

  const recargarSolicitudes = useCallback(async (signal?: AbortSignal) => {
    const lectura = ++lecturaSolicitudes.current;
    if (!usuarioActual) {
      setSolicitudes([]);
      return;
    }

    try {
      const datos = await obtenerSolicitudesApi(usuarioActual.rol === "admin", signal);
      if (!signal?.aborted && lectura === lecturaSolicitudes.current) {
        setSolicitudes(datos.map(convertirSolicitudBackend));
      }
    } catch (error) {
      if (!signal?.aborted) throw new Error(obtenerMensajeErrorInventario(error));
    }
  }, [usuarioActual]);

  const recargarMovimientos = useCallback(async () => {
    if (!usuarioActual) {
      setMovimientos([]);
      return;
    }
    try {
      const datos = await obtenerMovimientosApi(usuarioActual.rol === "admin");
      setMovimientos(datos.map(convertirMovimientoBackend));
    } catch (error) {
      throw new Error(obtenerMensajeErrorInventario(error));
    }
  }, [usuarioActual]);

  const recargarSolicitudesMovimientos = useCallback(async () => {
    await Promise.all([recargarSolicitudes(), recargarMovimientos()]);
  }, [recargarSolicitudes, recargarMovimientos]);

  const lecturaInventario = useRef(0);
  const recargarProductosInventario = useCallback(async () => {
    const lectura = ++lecturaInventario.current;
    if (!usuarioActual) {
      setProductos([]);
      setInventarioBodegas([]);
      return;
    }

    try {
      const [data, ocultos, prestamos] = await Promise.all([
        obtenerInventarioFrontendApi(),
        usuarioActual.rol === "admin" ? obtenerProductosOcultosApi() : Promise.resolve([]),
        usuarioActual.rol === "admin" ? listarPrestamosApi() : Promise.resolve([]),
      ]);

      if (lectura !== lecturaInventario.current) return;
      const esAdmin = usuarioActual.rol === "admin";
      const itemsNormalizados = data.map((item) => ({
        ...item,
        bodega: normalizarNombreBodega(item.bodega),
      }));

      // Vista lógica del Inventario General:
      // consumibles con stock en General (o en 0 para Admin si están inactivos o tienen stock mínimo);
      // no consumibles permanecen en el registro maestro mostrando su ubicación actual.
      const prioridadInventario = ({ cantidad, bodega }: { cantidad: number; bodega: string }) => {
        if (cantidad <= 0) return 0;
        return esAdmin && bodega === "Inventario General" ? 2 : 1;
      };
      const prestamosPendientes = new Map(prestamos.filter(p => !p.revertidoEn && p.devuelto < p.cantidad).map(p => [p.productoId, p]));
      const productosInventarioGeneral = Array.from(
        new Map(
          itemsNormalizados
            .filter((item) => {
              const enGeneralConCeroPermitido =
                esAdmin &&
                item.bodega === "Inventario General";
              if (item.cantidad <= 0 && !enGeneralConCeroPermitido) {
                return false;
              }
              return (
                item.producto.tipoProducto === "no_consumible" ||
                item.bodega === "Inventario General"
              );
            })
            .sort((a, b) => prioridadInventario(a) - prioridadInventario(b))
            .map((item) => [
              item.productoId,
              { ...convertirProductoBackend(item.producto, item.cantidad, item.bodega), bodegaId: item.bodegaId },

            ] as const),
        ).values(),
      );

      const otrosInventarios: InventarioBodega[] = itemsNormalizados
        .filter((item) => item.cantidad > 0 && item.bodega !== "Inventario General")
        .map((item) => {
          const producto = convertirProductoBackend(
            item.producto,
            item.cantidad,
            item.bodega,
          );

          return {
            id: item.id,
            productoId: item.productoId,
            codigo: item.codigo,
            descripcion: item.descripcion,
            categoria: item.categoria,
            unidad: item.unidad,
            cantidad: item.cantidad,
            bodega: item.bodega,
            fechaAsignacion: item.fechaAsignacion,
            producto,
          };
        });

      // Los bienes ocultos también se administran cuando no tienen saldo en General.
      const productosPresentes = new Set(productosInventarioGeneral.map(({ id }) => id));
      const ocultosSinExistenciaVisible = ocultos
        .filter(({ id }) => !productosPresentes.has(id))
        .map((producto) => convertirProductoBackend(
          producto,
          0,
          producto.tipoProducto === "consumible" ? "Inventario General" : producto.ubicacion || "Inventario General",
        ));

      setProductos([...productosInventarioGeneral, ...ocultosSinExistenciaVisible].map(producto => {
        const prestamo = prestamosPendientes.get(String(producto.id));
        if (!prestamo) return producto;
        return { ...producto, prestamoActivo: {
          cantidad: prestamo.cantidad - prestamo.devuelto,
          bodega: normalizarNombreBodega(prestamo.destino),
        } };
      }));
      setInventarioBodegas(otrosInventarios);
    } catch (error) {
      if (lectura !== lecturaInventario.current) return;
      setProductos([]);
      setInventarioBodegas([]);
      throw new Error(obtenerMensajeErrorInventario(error));
    }
  }, [usuarioActual]);

  useEffect(() => {
    if (cargandoSesion || !usuarioActual || usuarioActual.rol === "admin") return;
    return escucharCambiosInventario(() => { void recargarProductosInventario().catch(() => undefined); });
  }, [cargandoSesion, usuarioActual, recargarProductosInventario]);

  useEffect(() => {
    if (cargandoSesion) return;

    if (!usuarioActual) {
      setProductos([]);
      setInventarioBodegas([]);
      return;
    }

    void recargarProductosInventario().catch(() => {
      setProductos([]);
      setInventarioBodegas([]);
    });
  }, [cargandoSesion, usuarioActual, recargarProductosInventario]);

  useEffect(() => {
    if (cargandoSesion) return;

    if (!usuarioActual) {
      setSolicitudes([]);
      setMovimientos([]);
      return;
    }

    const controlador = new AbortController();
    void recargarSolicitudes(controlador.signal).catch(() => undefined);
    void recargarMovimientos().catch(() => undefined);
    return () => controlador.abort();
  }, [cargandoSesion, usuarioActual, recargarSolicitudes, recargarMovimientos]);

  const buscarCategoriaId = useCallback(
    (nombre: string) =>
      categoriasActivas.find(
        (categoria) =>
          categoria.nombre.localeCompare(nombre, "es", { sensitivity: "base" }) === 0,
      )?.id,
    [categoriasActivas],
  );

  const buscarBodegaPorNombre = useCallback(
    async (nombre: string) => {
      const bodegas = await obtenerBodegasInventarioApi();
      const nombreNormalizado = normalizarNombreBodega(nombre);
      return bodegas.find(
        (bodega) =>
          normalizarNombreBodega(bodega.nombre).localeCompare(
            nombreNormalizado,
            "es",
            { sensitivity: "base" },
          ) === 0,
      );
    },
    [],
  );

  const agregarProducto = async (
    nuevoProducto: Omit<Producto, "id" | "fechaRegistro">
  ): Promise<ResultadoOperacionInventario> => {
    const categoriaId =
      nuevoProducto.categoriaId || buscarCategoriaId(nuevoProducto.categoria);

    if (!categoriaId) {
      return {
        ok: false,
        mensaje: "La categoría seleccionada ya no está disponible. Vuelve a seleccionarla.",
      };
    }

    try {
      await crearProductoApi({
        codigo: nuevoProducto.codigo,
        nombre: nuevoProducto.descripcion,
        descripcion: nuevoProducto.descripcion,
        categoriaId,
        tipoProducto: nuevoProducto.tipoProducto,
        empresa: nuevoProducto.empresa ?? null,
        serie: nuevoProducto.serie,
        modelo: nuevoProducto.modelo,
        marca: nuevoProducto.marca,
        material: nuevoProducto.material,
        color: nuevoProducto.color,
        dimensiones: nuevoProducto.dimensiones,
        estadoBien: nuevoProducto.estadoBien,
        ubicacion: "Inventario General",
        custodioActual: nuevoProducto.custodioActual,
        procedencia: nuevoProducto.procedencia,
        codigoUleam: nuevoProducto.codigoUleam,
        unidad: nuevoProducto.unidad,
        observacion: nuevoProducto.observacion,
        cantidad: nuevoProducto.cantidad,
        stockMinimo: nuevoProducto.stockMinimo ?? null,
        estado: nuevoProducto.estado,
      });

      try {
        await recargarProductosInventario();
      } catch {
        // La próxima recarga volverá a consultar el inventario real.
      }
      await recargarSolicitudesMovimientos().catch(() => undefined);

      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        mensaje: obtenerMensajeErrorInventario(error),
      };
    }
  };

  const editarProducto = async (
    id: string | number,
    productoActualizado: Omit<Producto, "id" | "fechaRegistro">,
    opciones: { sinAjusteCantidad?: boolean; codigoAdministradorGeneral: string },
  ): Promise<ResultadoOperacionInventario> => {
    const productoOriginal =
      productos.find((producto) => producto.id === id) ||
      inventarioBodegas.find((item) => item.productoId === id)?.producto;

    if (!productoOriginal) {
      return { ok: false, mensaje: "No se encontró el producto que intentas editar." };
    }

    const categoriaId =
      productoActualizado.categoriaId ||
      buscarCategoriaId(productoActualizado.categoria);
    if (!categoriaId) {
      return {
        ok: false,
        mensaje: "La categoría seleccionada ya no está disponible. Vuelve a seleccionarla.",
      };
    }

    try {
      const cambiaCantidad = !opciones?.sinAjusteCantidad && productoActualizado.cantidad !== productoOriginal.cantidad;
      const bodegaAjuste = cambiaCantidad
        ? await buscarBodegaPorNombre(productoOriginal.ubicacion)
        : null;
      if (cambiaCantidad && !bodegaAjuste) {
        return {
          ok: false,
          mensaje: "No se encontró la bodega actual del producto para ajustar la cantidad.",
        };
      }

      await editarProductoApi(String(id), {
        codigoAdministradorGeneral: opciones.codigoAdministradorGeneral,
        codigo: productoActualizado.codigo,
        nombre: productoActualizado.descripcion,
        descripcion: productoActualizado.descripcion,
        categoriaId,
        tipoProducto: productoActualizado.tipoProducto,
        empresa: productoActualizado.empresa ?? null,
        serie: productoActualizado.serie,
        modelo: productoActualizado.modelo,
        marca: productoActualizado.marca,
        material: productoActualizado.material,
        color: productoActualizado.color,
        dimensiones: productoActualizado.dimensiones,
        estadoBien: productoActualizado.estadoBien,
        ubicacion: productoOriginal.ubicacion,
        custodioActual: productoActualizado.custodioActual,
        procedencia: productoActualizado.procedencia,
        codigoUleam: productoActualizado.codigoUleam,
        unidad: productoActualizado.unidad,
        observacion: productoActualizado.observacion,
        stockMinimo: productoActualizado.stockMinimo ?? null,
        ...(cambiaCantidad
          ? { cantidad: productoActualizado.cantidad, bodegaAjusteId: bodegaAjuste!.id }
          : {}),
      });

      try {
        await recargarProductosInventario();
      } catch {
        // La próxima recarga volverá a consultar el inventario real.
      }
      await recargarSolicitudesMovimientos().catch(() => undefined);

      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        mensaje: obtenerMensajeErrorInventario(error),
      };
    }
  };

  const cambiarEstadoProducto = async (
    id: string | number,
    estado: Producto["estado"],
  ): Promise<ResultadoOperacionInventario> => {
    try {
      await cambiarEstadoProductoApi(String(id), estado);
    } catch (error) {
      return { ok: false, mensaje: obtenerMensajeErrorInventario(error) };
    }

    anunciarCambioInventario();
    const recargas = await Promise.allSettled([
      recargarProductosInventario(),
      recargarSolicitudesMovimientos(),
    ]);
    return {
      ok: true,
      mensaje: recargas.some(({ status }) => status === "rejected")
        ? "Se guardó la visibilidad del bien. Actualiza la página para recargar los datos."
        : undefined,
    };
  };

  const eliminarProducto = async (datos: {
    id: string | number;
    observacion?: string;
    codigoAdministradorGeneral: string;
    cantidad: number;
    bodegaId: string;
  }): Promise<ResultadoOperacionInventario> => {
    try {
      await eliminarProductoApi(
        String(datos.id),
        datos.observacion?.trim() ||
          "Bien dado de baja desde Inventario General.",
        datos.codigoAdministradorGeneral,
        datos.cantidad,
        datos.bodegaId,
      );

      anunciarCambioInventario();
      await recargarProductosInventario();
      await recargarSolicitudesMovimientos().catch(() => undefined);
      return { ok: true };
    } catch (error) {
      return { ok: false, mensaje: obtenerMensajeErrorInventario(error) };
    }
  };

  const distribuirProducto = async (
    datos: DatosDistribucion
  ): Promise<boolean> => {
    const productoEncontrado =
      productos.find((producto) => producto.id === datos.productoId) ||
      inventarioBodegas.find((item) => item.productoId === datos.productoId)?.producto;

    if (!productoEncontrado) return false;
    if (datos.cantidad <= 0) return false;
    if (productoEncontrado.estado === "inactivo") return false;
    if (!datos.destino.trim()) return false;
    if (datos.cantidad > productoEncontrado.cantidad) return false;

    try {
      const [bodegaOrigen, bodegaDestino] = await Promise.all([
        buscarBodegaPorNombre(productoEncontrado.ubicacion),
        buscarBodegaPorNombre(datos.destino),
      ]);

      if (!bodegaOrigen || !bodegaDestino) return false;
      if (bodegaOrigen.id === bodegaDestino.id) return false;

      await transferirProductoApi({
        productoId: String(datos.productoId),
        bodegaOrigenId: bodegaOrigen.id,
        bodegaDestinoId: bodegaDestino.id,
        cantidad: datos.cantidad,
        observacion:
          datos.observacion.trim() ||
          `Transferencia de ${productoEncontrado.descripcion} hacia ${datos.destino}.`,
      });

      await recargarProductosInventario();
      await recargarSolicitudesMovimientos().catch(() => undefined);
      return true;
    } catch (error) {
      console.error(obtenerMensajeErrorInventario(error));
      return false;
    }
  };

  const distribuirAutomaticamenteConsumible = async (
    datos: DatosDistribucionAutomatica
  ): Promise<boolean> => {
    const productoEncontrado = productos.find(
      (producto) => producto.id === datos.productoId
    );

    if (!productoEncontrado) return false;
    if (productoEncontrado.tipoProducto !== "consumible") return false;
    if (productoEncontrado.estado === "inactivo") return false;
    if (datos.cantidadTotal <= 0) return false;
    if (datos.destinos.length === 0) return false;
    if (datos.cantidadTotal > productoEncontrado.cantidad) return false;

    const cantidadPorDestino = datos.cantidadTotal / datos.destinos.length;
    if (!cantidadValida(cantidadPorDestino, permiteDecimales(productoEncontrado.unidad))) return false;

    try {
      const bodegaOrigen = await buscarBodegaPorNombre("Inventario General");
      if (!bodegaOrigen) return false;

      const bodegas = await obtenerBodegasInventarioApi();
      const destinos = datos.destinos.map((nombre) => {
        const normalizado = normalizarNombreBodega(nombre);

        return bodegas.find(
          (bodega) =>
            normalizarNombreBodega(bodega.nombre).localeCompare(
              normalizado,
              "es",
              { sensitivity: "base" },
            ) === 0,
        );
      });

      if (destinos.some((destino) => !destino)) return false;

      for (const destino of destinos) {
        if (!destino || destino.id === bodegaOrigen.id) return false;

        await transferirProductoApi({
          productoId: String(datos.productoId),
          bodegaOrigenId: bodegaOrigen.id,
          bodegaDestinoId: destino.id,
          cantidad: cantidadPorDestino,
          observacion:
            datos.observacion.trim() ||
            `Asignación de ${productoEncontrado.descripcion}: ${cantidadPorDestino} hacia ${destino.nombre}.`,
        });
      }

      await recargarProductosInventario();
      await recargarSolicitudesMovimientos().catch(() => undefined);
      return true;
    } catch (error) {
      console.error(obtenerMensajeErrorInventario(error));
      return false;
    }
  };

  const agregarSolicitud = async (
    solicitud: NuevaSolicitud,
    claveEnvio?: string,
  ): Promise<ResultadoAtencionSolicitud> => {
    try {
      const bodega = await buscarBodegaPorNombre(solicitud.bodega);

      if (!bodega) {
        return {
          exito: false,
          mensaje: "No se encontró la bodega seleccionada en el servidor.",
        };
      }

      const items = solicitud.items?.length
        ? solicitud.items
        : [
            {
              productoId: solicitud.productoId,
              productoSolicitado: solicitud.productoSolicitado,
              cantidad: solicitud.cantidad,
            },
          ];

      const detalles = items
        .filter((item) => item.productoId && item.cantidad > 0)
        .map((item) => ({
          productoId: String(item.productoId),
          cantidadSolicitada: item.cantidad,
        }));

      const productosNoCatalogados = (solicitud.productosNoCatalogados ?? []).map((item) => ({
        nombreSolicitado: item.nombreSolicitado,
        unidad: item.unidad,
        cantidadSolicitada: item.cantidadSolicitada,
        observacion: item.observacion?.trim() || undefined,
      }));

      if (detalles.length === 0 && productosNoCatalogados.length === 0) {
        return {
          exito: false,
          mensaje: "Agrega al menos un bien válido a la solicitud.",
        };
      }

      const enviada = await crearSolicitudApi({
        claveEnvio,
        solicitudBaseId: solicitud.solicitudBaseId,
        modalidad: solicitud.modalidad,
        bodegaSolicitanteId: bodega.id,
        observacionSolicitante: solicitud.descripcion?.trim() || undefined,
        detalles,
        productosNoCatalogados,
      });

      const confirmada = convertirSolicitudBackend(enviada);
      lecturaSolicitudes.current++;
      setSolicitudes((listado) => [confirmada, ...listado.filter((item) => item.id !== confirmada.id)]);

      return {
        exito: true,
        estado: "pendiente",
        mensaje: "Solicitud enviada correctamente.",
      };
    } catch (error) {
      return {
        exito: false,
        mensaje: obtenerMensajeErrorInventario(error),
      };
    }
  };

  const editarSolicitud = async (id: string | number, solicitud: NuevaSolicitud): Promise<ResultadoAtencionSolicitud> => {
    try {
      const bodega = await buscarBodegaPorNombre(solicitud.bodega);
      if (!bodega) return { exito: false, mensaje: "No se encontró la bodega solicitante." };
      const detalles = (solicitud.items || []).map((item) => ({
        productoId: String(item.productoId || ""),
        cantidadSolicitada: item.cantidad,
      }));
      const solicitudActual = solicitudes.find((item) => String(item.id) === String(id));
      const idsManualesGuardados = new Set(solicitudActual?.productosNoCatalogados?.map((item) => item.id));
      const productosNoCatalogados = solicitud.productosNoCatalogados?.map((item) => ({
        id: idsManualesGuardados.has(item.id) ? item.id : undefined,
        nombreSolicitado: item.nombreSolicitado,
        unidad: item.unidad,
        cantidadSolicitada: item.cantidadSolicitada,
        observacion: item.observacion?.trim() || undefined,
      }));
      if (detalles.length + (productosNoCatalogados?.length ?? idsManualesGuardados.size) === 0) {
        return { exito: false, mensaje: "Agrega al menos un bien a la solicitud." };
      }
      if (detalles.some((item) => !item.productoId || !cantidadValida(item.cantidadSolicitada, true) || item.cantidadSolicitada <= 0)) {
        return { exito: false, mensaje: "Agrega bienes con cantidades válidas mayores que cero." };
      }
      await editarSolicitudApi(String(id), {
        modalidad: solicitud.modalidad,
        bodegaSolicitanteId: bodega.id,
        observacionSolicitante: solicitud.descripcion.trim() || undefined,
        detalles,
        productosNoCatalogados,
      });
      await recargarSolicitudesMovimientos();
      return { exito: true, estado: "pendiente", mensaje: "Solicitud actualizada correctamente." };
    } catch (error) {
      return { exito: false, mensaje: obtenerMensajeErrorInventario(error) };
    }
  };

  const cambiarEstadoSolicitud = async (
    id: string | number,
    estado: EstadoSolicitud,
    observacionAdmin = "",
    versionEsperada?: string,
  ): Promise<ResultadoAtencionSolicitud> => {
    if (estado !== "rechazada") {
      return {
        exito: false,
        mensaje: "El cambio solicitado debe realizarse mediante la atención de la solicitud.",
      };
    }

    try {
      const data = await rechazarSolicitudApi(
        String(id),
        observacionAdmin.trim(),
        versionEsperada,
      );

      await Promise.all([
        recargarSolicitudesMovimientos(),
        recargarProductosInventario(),
      ]);

      return {
        exito: true,
        estado: data.estado,
        mensaje: "Solicitud rechazada.",
      };
    } catch (error) {
      return {
        exito: false,
        mensaje: obtenerMensajeErrorInventario(error),
      };
    }
  };


  const atenderSolicitud = async (
    id: string | number,
    entregas: EntregaSolicitud[],
    observacionAdmin = "",
    fechaPrevista?: string,
    versionEsperada?: string,
  ): Promise<ResultadoAtencionSolicitud> => {
    const detalles = entregas
      .filter((entrega) => (entrega.cantidad > 0 || (entrega.cantidadRechazada || 0) > 0) && entrega.itemId)
      .map((entrega) => ({
        detalleId: String(entrega.itemId),
        cantidadEntregada: entrega.cantidad,
        cantidadRechazada: entrega.cantidadRechazada || 0,
      }));

    if (detalles.length === 0) {
      return {
        exito: false,
        mensaje: "No hay cantidades disponibles para atender esta solicitud.",
      };
    }

    try {
      const data = await atenderSolicitudApi(String(id), {
        detalles,
        fechaPrevista,
        versionEsperada,
        observacionAtencion: observacionAdmin.trim() || undefined,
      });

      await Promise.all([
        recargarSolicitudesMovimientos(),
        recargarProductosInventario(),
      ]);

      return {
        exito: true,
        estado: data.estado,
        entregasRealizadas: detalles.length,
        mensaje:
          data.estado === "parcial"
            ? "Solicitud atendida parcialmente. Quedaron cantidades pendientes."
            : "Solicitud atendida correctamente.",
      };
    } catch (error) {
      return {
        exito: false,
        mensaje: obtenerMensajeErrorInventario(error),
      };
    }
  };

  const reversarSolicitudReal = async (
    id: string | number,
    observacion: string,
  ): Promise<ResultadoAtencionSolicitud> => {
    const motivo = observacion.trim();

    if (!motivo) {
      return {
        exito: false,
        mensaje: "Debes escribir el motivo de la reversión.",
      };
    }

    try {
      const data = await revertirSolicitudApi(String(id), motivo);

      await Promise.all([
        recargarSolicitudesMovimientos(),
        recargarProductosInventario(),
      ]);

      return {
        exito: true,
        estado: data.estado,
        mensaje: "La solicitud fue reversada y volvió a pendiente.",
      };
    } catch (error) {
      return {
        exito: false,
        mensaje: obtenerMensajeErrorInventario(error),
      };
    }
  };

  const reversarAtencionSolicitud = (
    id: string | number,
    observacion: string,
  ) => reversarSolicitudReal(id, observacion);

  const reversarRechazoSolicitud = (
    id: string | number,
    observacion: string,
  ) => reversarSolicitudReal(id, observacion);

  const reversarMovimientoSolicitud = async (
    movimientoId: string | number,
    observacion: string,
  ): Promise<ResultadoAtencionSolicitud> => {
    const motivo = observacion.trim();

    if (!motivo) {
      return {
        exito: false,
        mensaje: "Debes escribir el motivo de la reversión.",
      };
    }

    try {
      await reversarMovimientoApi(String(movimientoId), motivo);

      await Promise.all([
        recargarSolicitudesMovimientos(),
        recargarProductosInventario(),
      ]);

      return {
        exito: true,
        mensaje: "Movimiento reversado correctamente.",
      };
    } catch (error) {
      return {
        exito: false,
        mensaje: obtenerMensajeErrorInventario(error),
      };
    }
  };

  const recargarDatosInventario = useCallback(async () => {
    await Promise.all([
      recargarSolicitudesMovimientos(),
      recargarProductosInventario(),
    ]);
  }, [recargarProductosInventario, recargarSolicitudesMovimientos]);

  const obtenerProductoPorId = (id: string | number) => {
    return (
      productos.find((producto) => producto.id === id) ||
      inventarioBodegas.find((item) => item.productoId === id)?.producto
    );
  };

  const obtenerInventarioPorBodega = (nombreBodega: string) => {
    return inventarioBodegas.filter((item) => item.bodega === nombreBodega);
  };


  const valor: InventarioContexto = {
    productos,
    movimientos,
    inventarioBodegas,
    solicitudes,
    recargarDatosInventario,
    recargarSolicitudes,
    agregarProducto,
    editarProducto,
    cambiarEstadoProducto,
    eliminarProducto,
    distribuirProducto,
    distribuirAutomaticamenteConsumible,
    agregarSolicitud,
    editarSolicitud,
    cambiarEstadoSolicitud,
    atenderSolicitud,
    reversarAtencionSolicitud,
    reversarMovimientoSolicitud,
    reversarRechazoSolicitud,
    obtenerProductoPorId,
    obtenerInventarioPorBodega,
  };

  return (
    <InventarioContext.Provider value={valor}>
      {children}
    </InventarioContext.Provider>
  );
}

export function useInventario() {
  const contexto = useContext(InventarioContext);

  if (!contexto) {
    throw new Error("useInventario debe usarse dentro de InventarioProvider");
  }

  return contexto;
}