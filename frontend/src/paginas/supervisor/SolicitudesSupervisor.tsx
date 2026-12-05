import { separarObservacionSolicitud, prefijoSolicitudBase, tituloObservacionRespuesta } from "../../utilidades/observacionesSolicitud";
import CampoCantidad from "../../componentes/CampoCantidad";
import { useConfiguracion } from "../../contexto/ConfiguracionContext";
import { cantidadValida, opcionesUnidad, redondearCantidad } from "../../utilidades/cantidades";
import "../../estilos/unidades-medida.css";
import { normalizarNombreBienSolicitado } from "../../utilidades/normalizarNombreBien";
import TablasDetalleSolicitud, { BienesNoRegistradosSolicitud, GrupoBienesSolicitud, formatearCantidadSolicitud } from "../../componentes/TablasDetalleSolicitud";
import FichaInformacion, { PanelesFicha } from "../../componentes/FichaInformacion";
import axios from "axios";
import {
  ArrowDownAZ,
  ArrowUpAZ,
  Check,
  Paintbrush,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";

import CampoDesplegable from "../../componentes/CampoDesplegable";
import SelectorFechaFiltro from "../../componentes/SelectorFechaFiltro";
import {
  atenderSolicitudApi,
  obtenerSolicitudesRecibidasApi,
  type SolicitudBackend,
} from "../../api/solicitudesApi";
import {
  obtenerMiStockSupervisorApi,
  type StockSupervisorItemApi,
} from "../../api/stockSupervisorApi";
import EncabezadoPagina from "../../componentes/EncabezadoPagina";
import { useSolicitudDesdeAviso } from "../../componentes/useSolicitudDesdeAviso";
import { convertirSolicitudBackend } from "../../utilidades/mapeadoresInventario";
import TablaBase from "../../componentes/TablaBase";
import { useAuth } from "../../contexto/AuthContext";
import { useInventario } from "../../contexto/InventarioContext";
import { obtenerBodegasOperativasUsuario, obtenerBodegasPrincipalesUsuario } from "../../dominio/bodegas";
import type { Producto } from "../../tipos/producto";
import type { EstadoSolicitud, ItemSolicitud, Solicitud } from "../../tipos/solicitud";

type FiltroEstado = "todos" | "pendiente" | "parcial" | "atendida" | "rechazada";
type OrdenSolicitudes = "asc" | "desc";

function normalizarCantidadNoCatalogada(valor: string) {
  const normalizado = valor.replace(/,/g, ".");
  if (!/^\d{0,9}(?:\.\d{0,3})?$/.test(normalizado)) return null;
  return normalizado;
}

interface ItemFormularioSolicitud {
  id: string;
  productoId: string | number;
  productoSolicitado: string;
  cantidad: number;
}

interface ItemRevisionRecibida {
  unidad: string;
  detalleId: string;
  productoId: string;
  productoSolicitado: string;
  cantidadSolicitada: number;
  pendienteOriginal: number;
  cantidadEntregada: number;
  cantidadRechazada: number;
  cantidadPendiente: number;
  disponible: number;
}

interface MensajeSistema {
  tipo: "exito" | "error";
  texto: string;
}

function normalizarTexto(texto: string) {
  return texto
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function limpiarNombreBodega(bodega: string) {
  return bodega.replace(/^Bodega\s+/i, "");
}

function limpiarTextoSolicitud(texto: string) {
  const textoLimpio = texto.trim();

  return textoLimpio
    .replace(/^solicitud\s+de\s+reposici[oó]n\s+de\s+/i, "")
    .replace(/^solicitud\s+de\s+/i, "")
    .replace(/^reposici[oó]n\s+de\s+/i, "")
    .trim();
}

function formatearTextoSolicitud(texto: string) {
  const textoLimpio = limpiarTextoSolicitud(texto);

  if (!textoLimpio) return texto.trim();

  return textoLimpio.charAt(0).toUpperCase() + textoLimpio.slice(1);
}

function obtenerDiaOrden(fecha: string) {
  const fechaConvertida = new Date(fecha);

  if (Number.isNaN(fechaConvertida.getTime())) return 0;

  return Date.UTC(
    fechaConvertida.getFullYear(),
    fechaConvertida.getMonth(),
    fechaConvertida.getDate(),
  );
}

function obtenerItemsSolicitud(solicitud: Solicitud): ItemSolicitud[] {
  if (solicitud.items && solicitud.items.length > 0) {
    return solicitud.items.map((item, index) => ({
      ...item,
      id: item.id || `${solicitud.id}-${index}`,
      cantidad: Number(item.cantidad) || 1,
      cantidadEntregada: Number(item.cantidadEntregada) || 0,
      cantidadRechazada: Number(item.cantidadRechazada) || 0,
      productoSolicitado:
        item.productoSolicitado || solicitud.productoSolicitado || "No especificado",
    }));
  }

  return [
    {
      id: `${solicitud.id}-1`,
      productoId: solicitud.productoId,
      productoSolicitado:
        solicitud.productoSolicitado || solicitud.descripcion || "No especificado",
      cantidad: solicitud.cantidad || 1,
      cantidadEntregada: solicitud.cantidadEntregada || 0,
      cantidadRechazada: solicitud.cantidadRechazada || 0,
    },
  ];
}

function obtenerTextoEstado(estado: EstadoSolicitud | SolicitudBackend["estado"]) {
  if (estado === "parcial") return "Parcial";
  if (estado === "atendida") return "Atendida";
  if (estado === "rechazada") return "Rechazada";
  if (estado === "aprobada") return "Aceptada";
  return "Pendiente";
}

function obtenerClaseEstado(estado: EstadoSolicitud) {
  if (estado === "aprobada") return "atendida";
  return estado;
}

function obtenerProductoDisponible(productos: Producto[]) {
  return productos.filter((producto) => producto.estado === "activo");
}

function obtenerObservacionAdmin(solicitud: Solicitud) {
  return (solicitud as Solicitud & { observacionAdmin?: string }).observacionAdmin?.trim() || "";
}

function debeMostrarObservacionAdmin(solicitud: Solicitud) {
  const observacionAdmin = obtenerObservacionAdmin(solicitud);

  return (
    observacionAdmin !== "" &&
    ["parcial", "atendida", "rechazada"].includes(solicitud.estado)
  );
}

function obtenerDisponibilidadSupervisor(
  stockSupervisor: StockSupervisorItemApi[],
  solicitud: SolicitudBackend,
  productoId: string,
) {
  return stockSupervisor
    .filter(
      (item) =>
        item.productoId === productoId &&
        item.destinos.some((destino) => destino.id === solicitud.bodegaSolicitante.id),
    )
    .reduce((total, item) => total + item.cantidad, 0);
}

function SolicitudesSupervisor({ modo = "supervisor" }: { modo?: "supervisor" | "responsable" }) {
  const { usuarioActual } = useAuth();
  const { unidades, permiteDecimales, abreviarUnidad } = useConfiguracion();
  const esCantidadNoCatalogadaValida = (n: number, unidad: string) => n > 0 && unidades.some(u => u.codigo === unidad) && cantidadValida(n, permiteDecimales(unidad));
  const { solicitudes, productos, agregarSolicitud, editarSolicitud, recargarDatosInventario } = useInventario();

  const bodegasSolicitudUsuario = useMemo(
    () => modo === "supervisor"
      ? obtenerBodegasPrincipalesUsuario(usuarioActual)
      : obtenerBodegasOperativasUsuario(usuarioActual),
    [modo, usuarioActual],
  );

  const [bandeja, setBandeja] = useState<"mias" | "recibidas">("mias");
  const [recibidas, setRecibidas] = useState<SolicitudBackend[]>([]);
  const [stockSupervisor, setStockSupervisor] = useState<StockSupervisorItemApi[]>([]);
  const [cargandoRecibidas, setCargandoRecibidas] = useState(false);
  const [errorRecibidas, setErrorRecibidas] = useState("");

  const [busqueda, setBusqueda] = useState("");
  const [estadoFiltro, setEstadoFiltro] = useState<FiltroEstado>("pendiente");
  const [bodegaFiltro, setBodegaFiltro] = useState("todas");
  const [fechaFiltro, setFechaFiltro] = useState("");
  const [orden, setOrden] = useState<OrdenSolicitudes>("asc");

  const [busquedaRecibidas, setBusquedaRecibidas] = useState("");
  const [estadoFiltroRecibidas, setEstadoFiltroRecibidas] = useState<FiltroEstado>("pendiente");
  const [sucursalFiltroRecibidas, setSucursalFiltroRecibidas] = useState("todas");
  const [fechaFiltroRecibidas, setFechaFiltroRecibidas] = useState("");
  const [ordenRecibidas, setOrdenRecibidas] = useState<OrdenSolicitudes>("asc");

  const [modalNuevaSolicitud, setModalNuevaSolicitud] = useState(false);
  const [solicitudEditando, setSolicitudEditando] = useState<Solicitud | null>(null);
  const editandoAbastecimientoVinculado = Boolean(solicitudEditando?.solicitudOrigenId);
  const [borradoresItem, setBorradoresItem] = useState<Record<string, string>>({});
  const [borradoresNoCatalogados, setBorradoresNoCatalogados] = useState<Record<string, string>>({});
  const [modalDetalle, setModalDetalle] = useState<Solicitud | null>(null);
  const [detalleRecibida, setDetalleRecibida] = useState<SolicitudBackend | null>(null);
  const [solicitudGestion, setSolicitudGestion] = useState<SolicitudBackend | null>(null);
  const [itemsRevision, setItemsRevision] = useState<ItemRevisionRecibida[]>([]);
  // Permite dejar el campo temporalmente vacío al borrar el 0 para escribir otra cantidad.
  const [borradoresCantidades, setBorradoresCantidades] = useState<Record<string, string>>({});
  const [observacionAtencion, setObservacionAtencion] = useState("");
  const [guardandoAtencion, setGuardandoAtencion] = useState(false);
  const [mostrarObservacionRespuesta, setMostrarObservacionRespuesta] = useState(false);
  const [confirmacionAtencion, setConfirmacionAtencion] = useState<"atender" | "rechazar" | null>(null);
  // Referencia solo informativa: una solicitud basada en otra es independiente.
  const [solicitudBaseReferencia, setSolicitudBaseReferencia] = useState<string | null>(null);
  const [solicitudBaseId, setSolicitudBaseId] = useState<string | undefined>(undefined);

  const referenciaObservacion = solicitudBaseReferencia ?? separarObservacionSolicitud(solicitudEditando?.descripcion).referencia;
  const limiteObservacion = referenciaObservacion ? 500 - prefijoSolicitudBase(referenciaObservacion).length - 1 : 500;
  const [bodegaSolicitud, setBodegaSolicitud] = useState("");
  const [busquedaCatalogo, setBusquedaCatalogo] = useState("");
  const [categoriaCatalogo, setCategoriaCatalogo] = useState("todas");
  const [tipoCatalogo, setTipoCatalogo] = useState<"todos" | "consumible" | "no_consumible">("todos");
  const [estadoCatalogo, setEstadoCatalogo] = useState("todos");
  const [observacion, setObservacion] = useState("");
  const [itemsFormulario, setItemsFormulario] = useState<ItemFormularioSolicitud[]>([]);
  const [itemsNoCatalogados, setItemsNoCatalogados] = useState<Array<{
    id: string;
    nombreSolicitado: string;
    unidad: string;
    cantidadSolicitada: number;
    observacion: string;
  }>>([]);
  const [mostrarFormularioManual, setMostrarFormularioManual] = useState(false);
  const [nombreManual, setNombreManual] = useState("");
  const unidadManual = unidades.find(u => u.codigo === "Unidad")?.codigo ?? unidades[0]?.codigo ?? "";
  const [cantidadManual, setCantidadManual] = useState("1");
  const [mensajeSistema, setMensajeSistema] = useState<MensajeSistema | null>(null);

  const cargarSolicitudesRecibidas = async () => {
    setCargandoRecibidas(true);
    try {
      const [solicitudesRecibidas, stock] = await Promise.all([
        obtenerSolicitudesRecibidasApi(),
        obtenerMiStockSupervisorApi(),
      ]);
      setRecibidas(solicitudesRecibidas);
      setStockSupervisor(stock);
      setErrorRecibidas("");
    } catch {
      setErrorRecibidas("No se pudieron cargar las solicitudes recibidas.");
    } finally {
      setCargandoRecibidas(false);
    }
  };

  useEffect(() => {
    if (modo !== "supervisor") return;
    void cargarSolicitudesRecibidas();
  }, [modo]);

  const solicitudesUsuario = useMemo(() => {
    return solicitudes.filter((solicitud) => solicitud.solicitante === usuarioActual?.nombre);
  }, [solicitudes, usuarioActual?.nombre]);

  const bodegasFiltroPropias = useMemo(
    () => Array.from(new Set([
      ...bodegasSolicitudUsuario,
      ...solicitudesUsuario.map((solicitud) => solicitud.bodega),
    ])),
    [bodegasSolicitudUsuario, solicitudesUsuario],
  );

  const sucursalesRecibidas = useMemo(() => {
    return Array.from(
      new Set(recibidas.map((solicitud) => limpiarNombreBodega(solicitud.bodegaSolicitante.nombre))),
    ).sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" }));
  }, [recibidas]);

  const haySolicitudesRecibidasPendientes = useMemo(
    () => recibidas.some((solicitud) => solicitud.estado === "pendiente" || solicitud.estado === "parcial"),
    [recibidas],
  );

  const solicitudesFiltradas = useMemo(() => {
    const texto = normalizarTexto(busqueda);

    const filtradas = solicitudesUsuario.filter((solicitud) => {
      const items = obtenerItemsSolicitud(solicitud);
      const textoSolicitud = normalizarTexto(
        `${solicitud.descripcion} ${solicitud.bodega} ${solicitud.estado} ${items
          .map((item) => item.productoSolicitado)
          .join(" ")}`,
      );

      const coincideBusqueda = texto === "" || textoSolicitud.includes(texto);
      const coincideEstado = estadoFiltro === "todos" || solicitud.estado === estadoFiltro;
      const coincideBodega = bodegaFiltro === "todas" || solicitud.bodega === bodegaFiltro;
      const coincideFecha = fechaFiltro === "" || solicitud.fecha.slice(0, 10) === fechaFiltro;

      return coincideBusqueda && coincideEstado && coincideBodega && coincideFecha;
    });

    return [...filtradas].sort((a, b) => {
      const comparacionFecha = obtenerDiaOrden(b.fecha) - obtenerDiaOrden(a.fecha);

      if (comparacionFecha !== 0) return comparacionFecha;

      const comparacionAlfabetica = formatearTextoSolicitud(a.productoSolicitado).localeCompare(
        formatearTextoSolicitud(b.productoSolicitado),
        "es",
        { sensitivity: "base" },
      );

      return orden === "asc" ? comparacionAlfabetica : comparacionAlfabetica * -1;
    });
  }, [solicitudesUsuario, busqueda, estadoFiltro, bodegaFiltro, fechaFiltro, orden]);

  const solicitudesRecibidasFiltradas = useMemo(() => {
    const texto = normalizarTexto(busquedaRecibidas);

    const filtradas = recibidas.filter((solicitud) => {
      const productosTexto = [
        ...solicitud.detalles.map((detalle) => detalle.producto.nombre),
        ...(solicitud.productosNoCatalogados ?? []).map((detalle) => detalle.nombreSolicitado),
      ].join(" ");
      const textoSolicitud = normalizarTexto(
        `${solicitud.codigo} ${solicitud.usuarioSolicitante.nombre} ${solicitud.bodegaSolicitante.nombre} ${solicitud.estado} ${productosTexto} ${solicitud.observacionSolicitante || ""}`,
      );

      const sucursal = limpiarNombreBodega(solicitud.bodegaSolicitante.nombre);
      const coincideBusqueda = texto === "" || textoSolicitud.includes(texto);
      const coincideEstado = estadoFiltroRecibidas === "todos" || solicitud.estado === estadoFiltroRecibidas;
      const coincideSucursal =
        sucursalFiltroRecibidas === "todas" || sucursal === sucursalFiltroRecibidas;
      const coincideFecha =
        fechaFiltroRecibidas === "" ||
        solicitud.createdAt.slice(0, 10) === fechaFiltroRecibidas;

      return coincideBusqueda && coincideEstado && coincideSucursal && coincideFecha;
    });

    return [...filtradas].sort((a, b) => {
      const comparacionFecha = obtenerDiaOrden(b.createdAt.slice(0, 10)) - obtenerDiaOrden(a.createdAt.slice(0, 10));
      if (comparacionFecha !== 0) return comparacionFecha;

      const nombreBien = (solicitud: SolicitudBackend) =>
        [...solicitud.detalles.map((detalle) => detalle.producto.nombre),
          ...(solicitud.productosNoCatalogados ?? []).map((item) => item.nombreSolicitado)].join(", ");
      const comparacionAlfabetica = nombreBien(a).localeCompare(
        nombreBien(b),
        "es",
        { sensitivity: "base" },
      );

      return ordenRecibidas === "asc" ? comparacionAlfabetica : comparacionAlfabetica * -1;
    });
  }, [
    recibidas,
    busquedaRecibidas,
    estadoFiltroRecibidas,
    sucursalFiltroRecibidas,
    fechaFiltroRecibidas,
    ordenRecibidas,
  ]);

  const categoriasDisponibles = useMemo(() => {
    const categorias = obtenerProductoDisponible(productos)
      .map((producto) => producto.categoria)
      .filter((categoria) => categoria && categoria.trim() !== "");

    return Array.from(new Set(categorias)).sort((a, b) =>
      a.localeCompare(b, "es", { sensitivity: "base" }),
    );
  }, [productos]);

  const productosCatalogo = useMemo(() => {
    const texto = normalizarTexto(busquedaCatalogo);
    return obtenerProductoDisponible(productos)
      .filter((producto) => {
        const textoProducto = normalizarTexto(
          `${producto.codigo} ${producto.descripcion} ${producto.categoria || "Sin categoría"} ${producto.empresa || ""}`,
        );
        const coincideBusqueda = !texto || textoProducto.includes(texto);
        const coincideCategoria = categoriaCatalogo === "todas" ||
          (producto.categoria || "Sin categoría") === categoriaCatalogo;
        const coincideTipo = tipoCatalogo === "todos" || producto.tipoProducto === tipoCatalogo;
        const coincideEstado = estadoCatalogo === "todos" || producto.estadoBien === estadoCatalogo;
        return coincideBusqueda && coincideCategoria && coincideTipo && coincideEstado;
      })
      .sort((a, b) => a.descripcion.localeCompare(b.descripcion, "es", { sensitivity: "base" }));
  }, [productos, busquedaCatalogo, categoriaCatalogo, tipoCatalogo, estadoCatalogo]);

  const limpiarFiltrosCatalogo = () => {
    setBusquedaCatalogo("");
    setCategoriaCatalogo("todas");
    setTipoCatalogo("todos");
    setEstadoCatalogo("todos");
  };

  const mostrarMensaje = (tipo: MensajeSistema["tipo"], texto: string) => {
    setMensajeSistema({ tipo, texto });
    window.setTimeout(() => setMensajeSistema(null), 3200);
  };

  const esEditable = (s: Solicitud) => s.estado === "pendiente" &&
    !(s.productosNoCatalogados ?? []).some((bien) => bien.estado !== "pendiente") &&
    !s.usuarioAtencionId && !s.atendidaAt && !s.reversada && obtenerItemsSolicitud(s).every((item) =>
      (item.cantidadEntregada || 0) === 0 && (item.cantidadRechazada || 0) === 0);

  const abrirEdicion = (s: Solicitud) => {
    if (!esEditable(s)) {
      mostrarMensaje("error", "Solo puedes editar solicitudes pendientes sin atenciones previas.");
      return;
    }
    setSolicitudBaseReferencia(null);
    setSolicitudBaseId(undefined);
    setSolicitudEditando(s);
    setBodegaSolicitud(s.bodega);
    limpiarFiltrosCatalogo();
    setObservacion(separarObservacionSolicitud(s.descripcion).texto);
    setItemsNoCatalogados((s.productosNoCatalogados ?? []).map((bien) => ({
      id: bien.id,
      nombreSolicitado: bien.nombreSolicitado,
      unidad: bien.unidad,
      cantidadSolicitada: bien.cantidadSolicitada,
      observacion: bien.observacion ?? "",
    })));
    setBorradoresNoCatalogados({});
    setMostrarFormularioManual(false);
    setNombreManual("");
    setCantidadManual("1");
    setItemsFormulario(obtenerItemsSolicitud(s).filter((item) => !item.noCatalogado).map((item, i) => ({
      id: item.id || `${s.id}-${i}`,
      productoId: item.productoId || "",
      productoSolicitado: item.productoSolicitado,
      cantidad: item.cantidad,
    })));
    setBorradoresItem({});
    setModalDetalle(null);
    setModalNuevaSolicitud(true);
  };

  const abrirNuevaSolicitud = () => {
    setSolicitudBaseReferencia(null);
    setSolicitudBaseId(undefined);
    setSolicitudEditando(null);
    setBorradoresItem({});
    setBodegaSolicitud(bodegasSolicitudUsuario[0] || "");
    limpiarFiltrosCatalogo();
    setObservacion("");
    setItemsFormulario([]);
    setItemsNoCatalogados([]);
    setBorradoresNoCatalogados({});
    setMostrarFormularioManual(false);
    setNombreManual("");
    setCantidadManual("1");
    setModalNuevaSolicitud(true);
  };

  const cerrarNuevaSolicitud = () => {
    setModalNuevaSolicitud(false);
    setSolicitudBaseReferencia(null);
    setSolicitudBaseId(undefined);
    setSolicitudEditando(null);
    setBorradoresItem({});
    limpiarFiltrosCatalogo();
    setObservacion("");
    setItemsFormulario([]);
    setItemsNoCatalogados([]);
    setBorradoresNoCatalogados({});
    setMostrarFormularioManual(false);
  };

  const agregarItemSolicitud = (producto: Producto) => {
    if (editandoAbastecimientoVinculado) {
      mostrarMensaje("error", "Los bienes de este abastecimiento vinculado no pueden modificarse.");
      return;
    }
    if (itemsFormulario.some((item) => String(item.productoId) === String(producto.id))) {
      mostrarMensaje("error", "Este bien ya está agregado. Puedes ajustar su cantidad a la derecha.");
      return;
    }
    setItemsFormulario((actuales) => [
      ...actuales,
      {
        id: `catalogo-${Date.now()}-${producto.id}`,
        productoId: producto.id,
        productoSolicitado: producto.descripcion,
        cantidad: 1,
      },
    ]);
  };

  const agregarProductoNoCatalogado = () => {
    const nombreSolicitado = normalizarNombreBienSolicitado(nombreManual);
    const unidad = unidadManual.trim().replace(/\s+/g, " ");
    const cantidadSolicitada = Number(cantidadManual);
    if (nombreSolicitado.length < 3 || nombreSolicitado.length > 160) {
      mostrarMensaje("error", "Escribe un nombre de 3 a 160 caracteres.");
      return;
    }
    if (!unidades.some((opcion) => opcion.codigo === unidad)) {
      mostrarMensaje("error", "Selecciona una unidad de medida válida.");
      return;
    }
    if (!/^\d+(?:\.\d{1,3})?$/.test(cantidadManual) ||
        !esCantidadNoCatalogadaValida(cantidadSolicitada, unidad)) {
      mostrarMensaje("error", permiteDecimales(unidad)
        ? "La cantidad debe ser mayor que cero y admitir hasta tres decimales."
        : "Para esta unidad, escribe una cantidad entera mayor que cero.");
      return;
    }
    const clave = (valor: string) => normalizarTexto(valor);
    if (itemsNoCatalogados.some((item) =>
      clave(item.nombreSolicitado) === clave(nombreSolicitado) && clave(item.unidad) === clave(unidad))) {
      mostrarMensaje("error", "Ya agregaste ese producto con la misma unidad.");
      return;
    }
    if (itemsNoCatalogados.length >= 20) {
      mostrarMensaje("error", "Puedes agregar hasta 20 bienes que no aparezcan en el inventario.");
      return;
    }
    setItemsNoCatalogados((actuales) => [...actuales, {
      id: `manual-${Date.now()}-${actuales.length}`,
      nombreSolicitado,
      unidad,
      cantidadSolicitada,
      observacion: "",
    }]);
    setNombreManual("");
    setCantidadManual("1");
    setMostrarFormularioManual(false);
  };

  const actualizarCantidadNoCatalogada = (id: string, valor: string) => {
    const normalizado = normalizarCantidadNoCatalogada(valor);
    if (normalizado === null) return;
    const cantidad = normalizado ? Number(normalizado) : 0;
    if (!Number.isFinite(cantidad) || cantidad > 999999999.999) return;
    setBorradoresNoCatalogados((actual) => ({ ...actual, [id]: normalizado }));
    setItemsNoCatalogados((actual) => actual.map((item) =>
      item.id === id ? { ...item, cantidadSolicitada: cantidad } : item));
  };

  const actualizarCantidadItem = (id: string, valor: string) => {
    const item = itemsFormulario.find(i => i.id === id);
    const unidad = productos.find(p => String(p.id) === String(item?.productoId))?.unidad;
    const normalizado = normalizarCantidadNoCatalogada(valor);
    if (normalizado === null) return;
    const cantidad = Number(normalizado || 0);
    if (!cantidadValida(cantidad, permiteDecimales(unidad))) return;
    setBorradoresItem((actual) => ({ ...actual, [id]: valor }));
    setItemsFormulario((actual) => actual.map((item) => item.id === id ? { ...item, cantidad } : item));
  };

  const quitarItemSolicitud = (id: string) => {
    setItemsFormulario((itemsActuales) => itemsActuales.filter((item) => item.id !== id));
  };

  const guardarSolicitud = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!usuarioActual) return;

    if (!bodegaSolicitud) {
      mostrarMensaje("error", modo === "responsable" ? "Selecciona la sucursal para la solicitud." : "Selecciona la bodega para la solicitud.");
      return;
    }

    if (itemsFormulario.length === 0 && itemsNoCatalogados.length === 0) {
      mostrarMensaje("error", "Agrega al menos un bien a la solicitud.");
      return;
    }

    if (itemsFormulario.some((item) => !item.productoId || !cantidadValida(item.cantidad, permiteDecimales(productos.find(p => String(p.id) === String(item.productoId))?.unidad)) || item.cantidad <= 0)) {
      mostrarMensaje("error", "Cada cantidad debe ser válida para su unidad de medida y mayor que cero.");
      return;
    }
    if (itemsNoCatalogados.some((item) => !esCantidadNoCatalogadaValida(item.cantidadSolicitada, item.unidad))) {
      mostrarMensaje("error", "Revisa las cantidades de los bienes no registrados en inventario: deben ser mayores que cero, con decimales solo en unidades de medida que los admitan.");
      return;
    }
    const clavesManuales = itemsNoCatalogados.map(item => `${normalizarTexto(item.nombreSolicitado)}::${normalizarTexto(item.unidad)}`);
    if (new Set(clavesManuales).size !== clavesManuales.length) {
      mostrarMensaje("error", "No repitas un bien no registrado con la misma medida.");
      return;
    }
    const cantidadTotal = itemsFormulario.reduce((total, item) => total + item.cantidad, 0) +
      itemsNoCatalogados.reduce((total, item) => total + item.cantidadSolicitada, 0);
    const totalBienes = itemsFormulario.length + itemsNoCatalogados.length;

    const payload: Omit<Solicitud, "id" | "fecha"> = {
      tipo: "producto",
      solicitudBaseId,
      solicitante: usuarioActual.nombre,
      bodega: bodegaSolicitud,
      productoSolicitado:
        totalBienes === 1
          ? itemsFormulario[0]?.productoSolicitado || itemsNoCatalogados[0]?.nombreSolicitado || "Bien solicitado"
          : `${totalBienes} bienes solicitados`,
      cantidad: cantidadTotal,
      cantidadEntregada: 0,
      unidad: "",
      descripcion: [prefijoSolicitudBase(separarObservacionSolicitud(solicitudEditando?.descripcion).referencia), observacion.trim()].filter(Boolean).join(" "),
      estado: "pendiente",
      productosNoCatalogados: itemsNoCatalogados.map(({ id, nombreSolicitado, unidad, cantidadSolicitada, observacion }) => ({
        id, estado: "pendiente" as const, nombreSolicitado,
        unidad,
        cantidadSolicitada,
        observacion,
      })),
      items: itemsFormulario.map((item) => ({
        productoId: item.productoId,
        productoSolicitado: item.productoSolicitado,
        cantidad: item.cantidad,
        cantidadEntregada: 0,
      })),
    };
    const resultado = solicitudEditando
      ? await editarSolicitud(solicitudEditando.id, payload)
      : await agregarSolicitud(payload);

    if (!resultado.exito) {
      mostrarMensaje("error", resultado.mensaje);
      return;
    }

    const fueBasadaEnOtra = Boolean(solicitudBaseReferencia);
    cerrarNuevaSolicitud();
    mostrarMensaje("exito", fueBasadaEnOtra
      ? "Nueva solicitud enviada al Administrador. Puedes seguirla en Mis solicitudes."
      : resultado.mensaje);
  };

  const limpiarFiltros = () => {
    setBusqueda("");
    setEstadoFiltro("pendiente");
    setBodegaFiltro("todas");
    setFechaFiltro("");
    setOrden("asc");
  };

  const limpiarFiltrosRecibidas = () => {
    setBusquedaRecibidas("");
    setEstadoFiltroRecibidas("pendiente");
    setSucursalFiltroRecibidas("todas");
    setFechaFiltroRecibidas("");
    setOrdenRecibidas("asc");
  };

  const filtrosActivos =
    busqueda.trim() !== "" ||
    estadoFiltro !== "pendiente" ||
    bodegaFiltro !== "todas" ||
    fechaFiltro !== "" ||
    orden !== "asc";

  const filtrosRecibidasActivos =
    busquedaRecibidas.trim() !== "" ||
    estadoFiltroRecibidas !== "pendiente" ||
    sucursalFiltroRecibidas !== "todas" ||
    fechaFiltroRecibidas !== "" ||
    ordenRecibidas !== "asc";

  const abrirGestionSolicitud = (solicitud: SolicitudBackend, stock = stockSupervisor) => {
    setSolicitudGestion(solicitud);
    setBorradoresCantidades({});
    setDetalleRecibida(null);
    setObservacionAtencion("");
    setMostrarObservacionRespuesta(false);
    setConfirmacionAtencion(null);
    setItemsRevision(
      solicitud.detalles.map((detalle) => ({
        detalleId: detalle.id,
        productoId: detalle.producto.id,
        unidad: detalle.producto.unidad,
        productoSolicitado: detalle.producto.nombre,
        cantidadSolicitada: detalle.cantidadSolicitada,
        pendienteOriginal: detalle.cantidadPendiente,
        cantidadEntregada: 0,
        cantidadRechazada: 0,
        cantidadPendiente: detalle.cantidadPendiente,
        disponible: obtenerDisponibilidadSupervisor(stock, solicitud, detalle.producto.id),
      })),
    );
  };

  useSolicitudDesdeAviso(async (solicitud, signal) => {
    const esRecibida = modo === "supervisor" && solicitud.usuarioSolicitante.rol === "responsable";
    if (!esRecibida) {
      setBandeja("mias");
      setModalDetalle(convertirSolicitudBackend(solicitud));
      return;
    }
    if (solicitud.estado === "pendiente" || solicitud.estado === "parcial") {
      const stock = await obtenerMiStockSupervisorApi();
      if (signal.aborted) return;
      setStockSupervisor(stock);
      abrirGestionSolicitud(solicitud, stock);
    } else {
      setDetalleRecibida(solicitud);
    }
    setBandeja("recibidas");
  }, () => mostrarMensaje("error", "No se pudo abrir la solicitud de la notificación."));

  const cerrarGestionSolicitud = () => {
    setSolicitudGestion(null);
    setItemsRevision([]);
    setBorradoresCantidades({});
    setObservacionAtencion("");
    setGuardandoAtencion(false);
    setMostrarObservacionRespuesta(false);
    setConfirmacionAtencion(null);
  };

  // Reutilizamos la creación NORMAL de solicitudes del Supervisor.
  // No creamos un abastecimiento vinculado ni bloqueamos otro pedido por
  // existir uno anterior. El código de origen se guarda en la observación.
  const abrirSolicitudBasadaEnRecibida = () => {
    if (!solicitudGestion || modo !== "supervisor") return;

    const sucursal = limpiarNombreBodega(solicitudGestion.bodegaSolicitante.nombre);
    // Una solicitud recibida de Tasty se usa como base de un pedido a Gastronomía.
    const areaSolicitud = normalizarTexto(sucursal).startsWith("tasty ")
      ? "Gastronomía"
      : normalizarTexto(sucursal).includes("limpieza")
        ? "Bodega Limpieza"
        : normalizarTexto(sucursal).includes("oficina")
          ? "Bodega Oficina"
          : sucursal;
    const bodegaAsignada = bodegasSolicitudUsuario.find((nombre) =>
      normalizarTexto(limpiarNombreBodega(nombre)) ===
        normalizarTexto(limpiarNombreBodega(areaSolicitud)),
    );
    if (!bodegaAsignada) {
      mostrarMensaje("error", "No tienes asignada la bodega principal de esta solicitud.");
      return;
    }

    // Puede crear una solicitud al Administrador aunque tenga stock;
    // cuando hay faltantes, los precarga para evitar introducirlos a mano.
    const faltantes = itemsRevision.filter((item) => item.pendienteOriginal > item.disponible);

    // Se precargan exclusivamente las cantidades que faltan del pedido;
    // luego el Supervisor puede agregar, quitar o modificar bienes.
    const precargados = faltantes.map((item) => ({
      id: `base-${item.detalleId}`,
      productoId: item.productoId,
      productoSolicitado: item.productoSolicitado,
      cantidad: redondearCantidad(item.pendienteOriginal - item.disponible),
    }));

    setSolicitudEditando(null);
    setSolicitudBaseReferencia(solicitudGestion.codigo);
    setSolicitudBaseId(solicitudGestion.id);
    setBodegaSolicitud(bodegaAsignada);
    limpiarFiltrosCatalogo();
    setObservacion("");
    setItemsFormulario(precargados);
    setItemsNoCatalogados((solicitudGestion.productosNoCatalogados ?? [])
      .filter(item => item.estado === "pendiente")
      .map(item => ({
        id: `base-manual-${item.id}`,
        nombreSolicitado: normalizarNombreBienSolicitado(item.nombreSolicitado),
        unidad: item.unidad,
        cantidadSolicitada: item.cantidadSolicitada,
        observacion: item.observacion ?? "",
      })));
    setNombreManual("");
    setCantidadManual("1");
    setBorradoresNoCatalogados({});
    setMostrarFormularioManual(false);
    setBorradoresItem({});

    // El formulario existente se renderiza en la pestaña "Mis solicitudes".
    cerrarGestionSolicitud();
    setBandeja("mias");
    setModalNuevaSolicitud(true);
  };

  const actualizarRevision = (
    detalleId: string,
    campo: "cantidadEntregada" | "cantidadRechazada",
    valor: string,
  ) => {
    const numero = Math.max(0, Number(valor) || 0);

    setItemsRevision((itemsActuales) =>
      itemsActuales.map((item) => {
        if (item.detalleId !== detalleId) return item;

        const siguiente = { ...item, [campo]: numero };
        const total = redondearCantidad(siguiente.cantidadEntregada + siguiente.cantidadRechazada);

        if (total > item.pendienteOriginal) {
          if (campo === "cantidadEntregada") {
            siguiente.cantidadEntregada = Math.max(0, redondearCantidad(item.pendienteOriginal - siguiente.cantidadRechazada));
          } else {
            siguiente.cantidadRechazada = Math.max(0, redondearCantidad(item.pendienteOriginal - siguiente.cantidadEntregada));
          }
        }

        if (siguiente.cantidadEntregada > Math.min(item.disponible, item.pendienteOriginal)) {
          siguiente.cantidadEntregada = Math.min(item.disponible, item.pendienteOriginal);
        }

        siguiente.cantidadPendiente = Math.max(
          0,
          redondearCantidad(item.pendienteOriginal - siguiente.cantidadEntregada - siguiente.cantidadRechazada),
        );

        return siguiente;
      }),
    );
  };

  const cambiarCantidadRevision = (
    detalleId: string,
    campo: "cantidadEntregada" | "cantidadRechazada",
    valor: string,
  ) => {
    const item = itemsRevision.find((revision) => revision.detalleId === detalleId);
    if (!item || normalizarCantidadNoCatalogada(valor) === null) return;

    const numero = valor === "" ? 0 : Number(valor);
    if (!cantidadValida(numero, permiteDecimales(item.unidad))) return;

    const maximo = campo === "cantidadEntregada"
      ? Math.max(0, Math.min(item.disponible, item.pendienteOriginal - item.cantidadRechazada))
      : Math.max(0, item.pendienteOriginal - item.cantidadEntregada);
    const cantidad = redondearCantidad(Math.min(numero, maximo));
    const clave = `${detalleId}:${campo}`;

    // Mientras edita, el campo puede quedar vacío; al guardar se usa la cantidad validada.
    setBorradoresCantidades((actual) => ({
      ...actual,
      [clave]: valor === "" ? "" : numero <= maximo ? valor : String(cantidad),
    }));
    actualizarRevision(detalleId, campo, String(cantidad));
  };

  const terminarEdicionCantidad = (
    detalleId: string,
    campo: "cantidadEntregada" | "cantidadRechazada",
  ) => {
    const clave = `${detalleId}:${campo}`;
    setBorradoresCantidades((actual) => {
      const siguiente = { ...actual };
      delete siguiente[clave];
      return siguiente;
    });
  };

  const mostrarHistorialRecibida = Boolean(solicitudGestion?.detalles.some(item => item.cantidadEntregada > 0 || item.cantidadRechazada > 0));
  const tieneManualesPendientesRecibida = Boolean(solicitudGestion?.productosNoCatalogados?.some(item => item.estado === "pendiente"));

  const prepararRechazoRecibida = () => {
    setConfirmacionAtencion("rechazar");
  };

  const prepararAtencionRecibida = () => {
    if (!itemsRevision.some((item) => item.cantidadEntregada + item.cantidadRechazada > 0)) {
      mostrarMensaje("error", "Indica una cantidad a entregar o rechazar.");
      return;
    }
    setConfirmacionAtencion("atender");
  };

  const guardarAtencionRecibida = async () => {
    if (!solicitudGestion || !confirmacionAtencion) return;

    const detalles = itemsRevision
      .map((item) => ({
        detalleId: item.detalleId,
        cantidadEntregada: confirmacionAtencion === "rechazar" ? 0 : item.cantidadEntregada,
        cantidadRechazada: confirmacionAtencion === "rechazar"
          ? item.pendienteOriginal
          : item.cantidadRechazada,
      }))
      .filter((item) => item.cantidadEntregada + item.cantidadRechazada > 0);

    if (detalles.length === 0) {
      mostrarMensaje("error", "Indica al menos una cantidad a entregar o rechazar.");
      return;
    }

    const errorDisponibilidad = itemsRevision.find(
      (item) => item.cantidadEntregada > item.disponible,
    );
    if (errorDisponibilidad) {
      mostrarMensaje(
        "error",
        `No hay stock suficiente de "${errorDisponibilidad.productoSolicitado}" para entregar esa cantidad.`,
      );
      return;
    }

    setGuardandoAtencion(true);
    try {
      await atenderSolicitudApi(solicitudGestion.id, {
        detalles,
        observacionAtencion: observacionAtencion.trim() || undefined,
      });
      await Promise.all([recargarDatosInventario(), cargarSolicitudesRecibidas()]);
      cerrarGestionSolicitud();
      window.dispatchEvent(new Event("epuleam:solicitudes-actualizadas"));
      mostrarMensaje("exito", "La solicitud del Responsable fue actualizada correctamente.");
    } catch (error) {
      let mensajeApi: string | null = null;

      if (axios.isAxiosError(error)) {
        const respuesta = error.response?.data as { message?: string | string[] } | undefined;
        if (Array.isArray(respuesta?.message)) {
          mensajeApi = respuesta.message.join(" ");
        } else if (typeof respuesta?.message === "string") {
          mensajeApi = respuesta.message;
        }
      }

      mostrarMensaje(
        "error",
        typeof mensajeApi === "string" && mensajeApi.trim()
          ? mensajeApi
          : error instanceof Error
            ? error.message
            : "No se pudo guardar la atención.",
      );
    } finally {
      setGuardandoAtencion(false);
    }
  };

  const botonesBandeja = modo === "supervisor" && (
    <div className="responsable-filtros solicitudes-bandeja-tabs" style={{ marginBottom: 16 }}>
      <button
        type="button"
        className="boton-filtro"
        onClick={() => setBandeja("mias")}
        aria-pressed={bandeja === "mias"}
      >
        Mis solicitudes
      </button>
      <button
        type="button"
        className="boton-filtro boton-filtro-tab-alerta"
        onClick={() => setBandeja("recibidas")}
        aria-pressed={bandeja === "recibidas"}
      >
        <span>Solicitudes recibidas</span>
        {haySolicitudesRecibidasPendientes ? <span className="boton-filtro-alerta">!</span> : null}
      </button>
    </div>
  );

  return (
    <div className="pagina-admin pagina-responsable">
      <EncabezadoPagina
        titulo="Solicitudes"
        descripcion={
          modo === "responsable"
            ? "Solicita bienes al Supervisor de tu sucursal y consulta el estado de tus pedidos."
            : "Crea solicitudes para tus bodegas asignadas, revisa el estado de tus pedidos y atiende las solicitudes de Responsables."
        }
      />

      {mensajeSistema && (
        <div className={`mensaje-flotante mensaje-flotante-${mensajeSistema.tipo}`}>
          {mensajeSistema.texto}
        </div>
      )}

      {botonesBandeja}

      {modo === "supervisor" && bandeja === "recibidas" && (
        <section className="seccion-dashboard">
          <div className="seccion-dashboard-header solicitudes-header-simple">
            <div>
              <h2>Solicitudes recibidas</h2>
              <p>Pedidos enviados por Responsables de tus sucursales asignadas.</p>
            </div>

          </div>

          <div className="solicitudes-rol-filtros">
            <div className="buscador-input-contenedor solicitudes-rol-buscador">
              <Search size={18} />
              <input
                value={busquedaRecibidas}
                onChange={(e) => setBusquedaRecibidas(e.target.value)}
                placeholder="Buscar solicitud recibida..."
              />
            </div>

            <CampoDesplegable
              valor={estadoFiltroRecibidas}
              alCambiar={(valor) => setEstadoFiltroRecibidas(valor as FiltroEstado)}
              ariaLabel="Filtrar solicitudes recibidas por estado"
              opciones={[
                { valor: "pendiente", texto: "Pendientes", alerta: recibidas.some((item) => item.estado === "pendiente") },
                { valor: "parcial", texto: "Parciales", alerta: recibidas.some((item) => item.estado === "parcial") },
                { valor: "atendida", texto: "Atendidas" },
                { valor: "rechazada", texto: "Rechazadas" },
                { valor: "todos", texto: "Todas" },
              ]}
              anchoMinimo={190}
            />

            <CampoDesplegable
              valor={sucursalFiltroRecibidas}
              alCambiar={setSucursalFiltroRecibidas}
              ariaLabel="Filtrar solicitudes recibidas por sucursal"
              opciones={[
                { valor: "todas", texto: "Todas las sucursales" },
                ...sucursalesRecibidas.map((sucursal) => ({ valor: sucursal, texto: sucursal })),
              ]}
              anchoMinimo={220}
            />

            <SelectorFechaFiltro
              valor={fechaFiltroRecibidas}
              alCambiar={setFechaFiltroRecibidas}
              ariaLabel="Filtrar solicitudes recibidas por fecha"
              className="solicitudes-rol-fecha-selector"
            />

            <button
              className="boton-filtro boton-filtro-icono"
              type="button"
              title={
                ordenRecibidas === "asc" ? "Orden A-Z dentro de cada fecha" : "Orden Z-A dentro de cada fecha"
              }
              onClick={() => setOrdenRecibidas((actual) => (actual === "asc" ? "desc" : "asc"))}
            >
              {ordenRecibidas === "asc" ? <ArrowDownAZ size={18} /> : <ArrowUpAZ size={18} />}
            </button>

            <button
              className="boton-filtro boton-filtro-icono"
              type="button"
              title="Limpiar filtros"
              disabled={!filtrosRecibidasActivos}
              onClick={limpiarFiltrosRecibidas}
            >
              <Paintbrush size={18} />
            </button>
          </div>

          {errorRecibidas ? <p role="alert">{errorRecibidas}</p> : null}

          <div className="responsable-tabla-scroll solicitudes-rol-tabla-scroll">
            <TablaBase
              columnas={[
                "Bien solicitado",
                "Solicitante",
                "Sucursal",
                "Fecha",
                "Estado",
                "Acciones",
              ]}
              mensajeVacio={cargandoRecibidas ? "Cargando solicitudes..." : "No tienes solicitudes recibidas"}
            >
              {solicitudesRecibidasFiltradas.map((solicitud) => {
                const manualesPendientes = (solicitud.productosNoCatalogados ?? []).filter((bien) => bien.estado !== "vinculado");
                const totalBienes = solicitud.detalles.length + manualesPendientes.length;
                return (
                <tr key={solicitud.id}>
                  <td>
                    <strong>
                      {totalBienes === 1
                        ? solicitud.detalles[0]?.producto.nombre || normalizarNombreBienSolicitado(manualesPendientes[0]?.nombreSolicitado || "")
                        : `${totalBienes} bienes solicitados`}
                    </strong>
                  </td>
                  <td>{solicitud.usuarioSolicitante.nombre}</td>
                  <td>{limpiarNombreBodega(solicitud.bodegaSolicitante.nombre)}</td>
                  <td>{solicitud.createdAt.slice(0, 10)}</td>
                  <td>
                    <span className={`badge-solicitud badge-solicitud-${solicitud.estado}`}>
                      {obtenerTextoEstado(solicitud.estado)}
                    </span>
                  </td>
                  <td>
                    <div className="acciones-tabla acciones-solicitudes">
                      <button
                        className="boton-icono-tabla boton-icono-alerta"
                        type="button"
                        title="Ver solicitud y gestionar su atención"
                        aria-label={`Ver solicitud ${solicitud.codigo}`}
                        onClick={() => {
                          if (solicitud.estado === "pendiente" || solicitud.estado === "parcial") {
                            abrirGestionSolicitud(solicitud);
                          } else {
                            setDetalleRecibida(solicitud);
                          }
                        }}
                      >
                        !
                      </button>
                    </div>
                  </td>
                </tr>
                );
              })}
            </TablaBase>
          </div>
        </section>
      )}

      {(modo === "responsable" || bandeja === "mias") && (
        <>
          <section className="seccion-dashboard">
            <div className="seccion-dashboard-header solicitudes-header-simple">
              <div>
                <h2>Mis solicitudes</h2>
                <p>
                  {modo === "responsable"
                    ? "Solicitudes enviadas al Supervisor de tu sucursal."
                    : "Consulta pendientes, parciales, atendidas o rechazadas."}
                </p>
              </div>

              <button className="boton-principal" type="button" onClick={abrirNuevaSolicitud}>
                <Plus size={18} /> Nueva solicitud
              </button>
            </div>

            <div className="solicitudes-rol-filtros">
              <div className="buscador-input-contenedor solicitudes-rol-buscador">
                <Search size={18} />
                <input
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar solicitud..."
                />
              </div>

              <CampoDesplegable
                valor={estadoFiltro}
                alCambiar={(valor) => setEstadoFiltro(valor as FiltroEstado)}
                ariaLabel="Filtrar por estado"
                opciones={[
                  { valor: "pendiente", texto: "Pendientes" },
                  { valor: "parcial", texto: "Parciales" },
                  { valor: "atendida", texto: "Atendidas" },
                  { valor: "rechazada", texto: "Rechazadas" },
                  { valor: "todos", texto: "Todas" },
                ]}
                anchoMinimo={210}
              />

              <CampoDesplegable
                valor={bodegaFiltro}
                alCambiar={setBodegaFiltro}
                ariaLabel={modo === "responsable" ? "Filtrar por sucursal" : "Filtrar por bodega"}
                opciones={[
                  { valor: "todas", texto: modo === "responsable" ? "Todas mis sucursales" : "Todas mis bodegas" },
                  ...bodegasFiltroPropias.map((bodega) => ({
                    valor: bodega,
                    texto: limpiarNombreBodega(bodega),
                  })),
                ]}
                anchoMinimo={220}
              />

              <SelectorFechaFiltro
                valor={fechaFiltro}
                alCambiar={setFechaFiltro}
                ariaLabel="Filtrar solicitudes por fecha"
                className="solicitudes-rol-fecha-selector"
              />

              <button
                className="boton-filtro boton-filtro-icono"
                type="button"
                title={orden === "asc" ? "Orden A-Z dentro de cada fecha" : "Orden Z-A dentro de cada fecha"}
                onClick={() => setOrden((actual) => (actual === "asc" ? "desc" : "asc"))}
              >
                {orden === "asc" ? <ArrowDownAZ size={18} /> : <ArrowUpAZ size={18} />}
              </button>

              <button
                className="boton-filtro boton-filtro-icono"
                type="button"
                title="Limpiar filtros"
                disabled={!filtrosActivos}
                onClick={limpiarFiltros}
              >
                <Paintbrush size={18} />
              </button>
            </div>

            <div className="responsable-tabla-scroll solicitudes-rol-tabla-scroll">
              <TablaBase
                columnas={["Bien solicitado", modo === "responsable" ? "Sucursal" : "Bodega", "Fecha", "Estado", "Acciones"]}
                mensajeVacio="No tienes solicitudes registradas"
              >
                {solicitudesFiltradas.length > 0
                  ? solicitudesFiltradas.map((solicitud) => {
                      const items = obtenerItemsSolicitud(solicitud);

                      return (
                        <tr key={solicitud.id}>
                          <td>
                            <div className="celda-producto">
                              <strong>
                                {items.length === 1 ? items[0].productoSolicitado : `${items.length} bienes solicitados`}
                              </strong>
                            </div>
                          </td>
                          <td>{limpiarNombreBodega(solicitud.bodega)}</td>
                          <td>{solicitud.fecha}</td>
                          <td>
                            <span className={`badge-solicitud badge-solicitud-${obtenerClaseEstado(solicitud.estado)}`}>
                              {obtenerTextoEstado(solicitud.estado)}
                            </span>
                          </td>
                          <td>
                            <div className="acciones-tabla acciones-solicitudes">
                              <button
                                className="boton-icono-tabla boton-icono-alerta"
                                type="button"
                                title="Ver detalle"
                                aria-label="Ver detalle de solicitud"
                                onClick={() => setModalDetalle(solicitud)}
                              >
                                !
                              </button>
                              {esEditable(solicitud) && (
                                <button
                                  className="boton-icono-tabla"
                                  type="button"
                                  title="Editar solicitud"
                                  aria-label="Editar solicitud"
                                  onClick={() => abrirEdicion(solicitud)}
                                >
                                  <Pencil size={16} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  : null}
              </TablaBase>
            </div>
          </section>

          {modalNuevaSolicitud && (
            <div className="modal-fondo">
              <div className="modal-contenedor modal-responsable-solicitud modal-responsable-solicitud-amplio modal-solicitud-catalogo">
                <div className="modal-header">
                  <div>
                    <h2>{solicitudEditando ? "Editar solicitud" : "Nueva solicitud"}</h2>
                    <p>
                      {editandoAbastecimientoVinculado
                        ? "Este abastecimiento está vinculado al pedido de un Responsable: puedes ajustar las cantidades y la observación, pero no cambiar los bienes."
                        : solicitudEditando
                        ? "Puedes agregar bienes, ajustar cantidades o cambiar la observación."
                        : solicitudBaseReferencia
                        ? `Pedido nuevo basado en ${solicitudBaseReferencia}. Puedes cambiar bienes, cantidades y observación antes de enviarlo al Administrador.`
                        : modo === "responsable"
                        ? "Selecciona tu sucursal y los bienes que solicitarás al Supervisor."
                        : "Selecciona una bodega y agrega los bienes que necesitas."}
                    </p>
                  </div>
                  <button className="modal-cerrar" type="button" onClick={cerrarNuevaSolicitud}>
                    <X size={20} />
                  </button>
                </div>

                <form className="formulario-modal formulario-solicitud-catalogo" onSubmit={guardarSolicitud}>
                  <div className="solicitud-distribucion-dos-paneles">
                    <section className="solicitud-catalogo-panel" aria-label="Inventario general para solicitar">
                      <div className="solicitud-panel-cabecera">
                        <div>
                          <h3>Inventario general</h3>
                          <p>Selecciona los bienes que necesitas y pulsa + para agregarlos.</p>
                        </div>
                      </div>
                      <div className="solicitud-catalogo-filtros">
                        <label className="solicitud-catalogo-busqueda">
                          <Search size={18} />
                          <input
                            type="search"
                            placeholder="Buscar por código o nombre..."
                            aria-label="Buscar bien en Inventario general"
                            value={busquedaCatalogo}
                            onChange={(event) => setBusquedaCatalogo(event.target.value)}
                          />
                        </label>
                        <div className="solicitud-catalogo-selectores">
                          <CampoDesplegable
                            valor={categoriaCatalogo}
                            alCambiar={setCategoriaCatalogo}
                            ariaLabel="Filtrar categoría del Inventario general"
                            anchoMinimo={0}
                            opciones={[
                              { valor: "todas", texto: "Todas las categorías" },
                              ...categoriasDisponibles.map((categoria) => ({ valor: categoria, texto: categoria })),
                            ]}
                          />
                          <CampoDesplegable
                            valor={tipoCatalogo}
                            alCambiar={(valor) => setTipoCatalogo(valor as "todos" | "consumible" | "no_consumible")}
                            ariaLabel="Filtrar tipo de bien"
                            anchoMinimo={0}
                            opciones={[
                              { valor: "todos", texto: "Todo tipo" },
                              { valor: "consumible", texto: "Consumible" },
                              { valor: "no_consumible", texto: "No consumible" },
                            ]}
                          />
                          <CampoDesplegable
                            valor={estadoCatalogo}
                            alCambiar={setEstadoCatalogo}
                            ariaLabel="Filtrar estado del bien"
                            anchoMinimo={0}
                            opciones={[
                              { valor: "todos", texto: "Todo estado" },
                              { valor: "bueno", texto: "Bueno" },
                              { valor: "regular", texto: "Medio" },
                              { valor: "malo", texto: "Malo" },
                            ]}
                          />
                        </div>
                      </div>
                      <div className="solicitud-catalogo-tabla-contenedor">
                        <table className="solicitud-catalogo-tabla tabla-con-acciones">
                          <thead>
                            <tr>
                              <th>Código</th>
                              <th>Bien</th>
                              <th>Atributo</th>
                              <th className="tabla-celda-medida">Medida</th>
                              <th>Estado</th>
                              <th>Acciones</th>
                            </tr>
                          </thead>
                          <tbody>
                            {productosCatalogo.length ? productosCatalogo.map((producto) => {
                              const agregado = itemsFormulario.some((item) => String(item.productoId) === String(producto.id));
                              const bloqueado = agregado || editandoAbastecimientoVinculado;
                              const estadoTexto = producto.estadoBien === "regular" ? "Medio" : producto.estadoBien === "malo" ? "Malo" : "Bueno";
                              return (
                                <tr key={producto.id}>
                                  <td>{producto.codigo}</td>
                                  <td title={producto.descripcion}>{producto.descripcion}</td>
                                  <td>{producto.tipoProducto === "no_consumible" ? producto.empresa || "Sin atributo" : "No aplica"}</td>
                                  <td className="tabla-celda-medida">{abreviarUnidad(producto.unidad)}</td>
                                  <td><span className={`estado-bien estado-bien-${producto.estadoBien}`}>{estadoTexto}</span></td>
                                  <td>
                                    <button
                                      className="solicitud-catalogo-agregar"
                                      type="button"
                                      disabled={bloqueado}
                                      onClick={() => agregarItemSolicitud(producto)}
                                      title={editandoAbastecimientoVinculado ? "Este abastecimiento tiene los bienes definidos" : agregado ? "Bien agregado" : "Agregar a la solicitud"}
                                      aria-label={agregado ? `${producto.descripcion} ya agregado` : `Agregar ${producto.descripcion}`}
                                    >
                                      {agregado ? <Check size={16} /> : <Plus size={18} />}
                                    </button>
                                  </td>
                                </tr>
                              );
                            }) : (
                              <tr><td className="solicitud-catalogo-vacio" colSpan={6}>No hay bienes que coincidan con los filtros.</td></tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                      {!editandoAbastecimientoVinculado && (
                        <div className="solicitud-manual-bloque">
                          {!mostrarFormularioManual ? (
                            <button className="solicitud-manual-enlace" type="button"
                              onClick={() => setMostrarFormularioManual(true)}>
                              <Plus size={16} /> No encuentro el bien
                            </button>
                          ) : (
                            <div className="solicitud-manual-formulario" aria-label="Producto no encontrado">
                              <div className="solicitud-manual-cabecera">
                                <strong>Agregar bien que no aparece en el inventario</strong>
                                <button type="button" aria-label="Cerrar registro manual" onClick={() => setMostrarFormularioManual(false)}><X size={16}/></button>
                              </div>
                              <div className="solicitud-manual-campos solicitud-manual-campos-compactos">
                                <label className="solicitud-manual-nombre">Nombre del bien
                                  <input type="text" maxLength={160} value={nombreManual} placeholder="Ej. Carne de res"
                                    onChange={(e) => setNombreManual(e.target.value)} />
                                </label>
                                <div className="solicitud-manual-cantidad">
                                  <label htmlFor="solicitud-cantidad-inicial">Cantidad inicial</label>
                                  <CampoCantidad id="solicitud-cantidad-inicial" decimales={permiteDecimales(unidadManual)} min={permiteDecimales(unidadManual) ? 0.001 : 1}
                                    value={cantidadManual} placeholder="1" aria-label="Cantidad inicial"
                                    alCambiar={(entrada) => {
                                      const valor = normalizarCantidadNoCatalogada(entrada);
                                      if (valor !== null) setCantidadManual(valor);
                                    }} />
                                </div>
                              </div>
                              <div className="solicitud-manual-pie">
                                <button type="button" className="boton-principal" onClick={agregarProductoNoCatalogado}>
                                  <Plus size={16} /> Agregar
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </section>

                    <section className="solicitud-formulario-panel" aria-label="Formulario de solicitud">
                      <div className="solicitud-panel-cabecera">
                        <div>
                          <h3>Datos de la solicitud</h3>
                          <p>Ajusta las cantidades de los bienes seleccionados.</p>
                        </div>
                        <span className="solicitud-items-contador">{itemsFormulario.length + itemsNoCatalogados.length} bienes</span>
                      </div>
                      <div className="campo-formulario solicitud-bodega-formulario">
                        <label>{modo === "responsable" ? "Sucursal solicitante" : "Bodega solicitante"} *</label>
                        <CampoDesplegable
                          valor={bodegaSolicitud}
                          alCambiar={setBodegaSolicitud}
                          deshabilitado={Boolean(solicitudEditando)}
                          ariaLabel="Seleccionar destino de la solicitud"
                          opciones={(solicitudEditando ? [solicitudEditando.bodega] : bodegasSolicitudUsuario).map((bodega) => ({
                            valor: bodega,
                            texto: limpiarNombreBodega(bodega),
                          }))}
                          mostrarIconoFiltro={false}
                          anchoMinimo={0}
                        />
                      </div>
                      {editandoAbastecimientoVinculado && (
                        <p className="solicitud-bienes-bloqueados">El abastecimiento vinculado conserva sus bienes; puedes editar las cantidades y la observación.</p>
                      )}
                      <div className="solicitud-grupo-unidades"><h4>Bienes del inventario · {itemsFormulario.length}</h4>
                      <div className="tabla-card tabla-solicitud-items solicitud-formulario-tabla-contenedor">
                        <div className="tabla-contenedor">
                          <table className={editandoAbastecimientoVinculado ? undefined : "tabla-con-acciones"}>
                            <thead>
                              <tr>
                                <th>Código</th>
                                <th>Bien</th>
                                <th>Atributo</th><th className="tabla-celda-medida">Medida</th>
                                <th>Cantidad</th>
                                {!editandoAbastecimientoVinculado && <th>Acciones</th>}
                              </tr>
                            </thead>
                            <tbody>
                              {itemsFormulario.map((item) => {
                                const producto = productos.find((productoActual) => String(productoActual.id) === String(item.productoId));
                                return (
                                  <tr key={item.id}>
                                    <td>{producto?.codigo || "S/C"}</td>
                                    <td>{item.productoSolicitado}</td>
                                    <td>{producto?.tipoProducto === "no_consumible" ? producto.empresa || "Sin atributo" : "No aplica"}</td>
                                    <td className="tabla-celda-medida">{abreviarUnidad(producto?.unidad)}</td>
                                    <td>
                                      <CampoCantidad
                                        className="input-cantidad-tabla"

                                        min={permiteDecimales(producto?.unidad) ? "0.001" : "1"}
                                        decimales={permiteDecimales(producto?.unidad)}
                                        max={999999999.999}
                                        aria-label={`Cantidad solicitada de ${item.productoSolicitado}`}
                                        value={borradoresItem[item.id] ?? item.cantidad}
                                        onFocus={(event) => event.currentTarget.select()}
                                        alCambiar={(valor) => actualizarCantidadItem(item.id, valor)}
                                        onBlur={() => setBorradoresItem((actual) => {
                                          const copia = { ...actual };
                                          delete copia[item.id];
                                          return copia;
                                        })}
                                      />
                                    </td>
                                    {!editandoAbastecimientoVinculado && (
                                      <td>
                                        <button
                                          className="boton-icono-tabla boton-icono-peligro"
                                          type="button"
                                          onClick={() => quitarItemSolicitud(item.id)}
                                          title="Quitar bien"
                                          aria-label={`Quitar ${item.productoSolicitado}`}
                                        ><Trash2 size={17} /></button>
                                      </td>
                                    )}
                                  </tr>
                                );
                              })}
                              {!itemsFormulario.length && <tr><td className="tabla-vacia" colSpan={editandoAbastecimientoVinculado ? 5 : 6}>Selecciona bienes del inventario.</td></tr>}
                            </tbody></table></div></div></div>
                      {!editandoAbastecimientoVinculado && <div className="solicitud-grupo-unidades"><h4>Bienes no registrados · {itemsNoCatalogados.length}</h4>
                        <div className="tabla-card tabla-solicitud-items solicitud-formulario-tabla-contenedor"><div className="tabla-contenedor"><table className="tabla-con-acciones"><thead><tr><th>Bien solicitado</th><th className="tabla-celda-medida">Medida</th><th>Cantidad</th><th>Acciones</th></tr></thead><tbody>
                              {itemsNoCatalogados.map((item) => (
                                <tr key={item.id} className="solicitud-manual-fila">
                                  <td>
                                    <strong>{item.nombreSolicitado}</strong>
                                  </td>
                                  <td className="tabla-celda-medida"><CampoDesplegable valor={item.unidad} opciones={opcionesUnidad(unidades, item.unidad)} mostrarIconoFiltro={false} anchoMinimo={0} ariaLabel={`Unidad de ${item.nombreSolicitado}`} alCambiar={(unidad) => {
                                    setItemsNoCatalogados(actual => actual.map(i => i.id === item.id ? {...i, unidad, cantidadSolicitada: cantidadValida(i.cantidadSolicitada, permiteDecimales(unidad)) ? i.cantidadSolicitada : 1} : i));
                                    setBorradoresNoCatalogados(actual => { const copia = {...actual}; delete copia[item.id]; return copia; });
                                  }}/></td>
                                  <td>
                                    <CampoCantidad
                                      className="input-cantidad-tabla"
                                       min={permiteDecimales(item.unidad) ? "0.001" : "1"} decimales={permiteDecimales(item.unidad)}
                                      max={999999999.999}
                                      aria-label={`Cantidad solicitada de ${item.nombreSolicitado} en ${abreviarUnidad(item.unidad)}`}
                                      value={borradoresNoCatalogados[item.id] ?? item.cantidadSolicitada}
                                      onFocus={(event) => event.currentTarget.select()}
                                      alCambiar={(valor) => actualizarCantidadNoCatalogada(item.id, valor)}
                                      onBlur={() => setBorradoresNoCatalogados((actual) => {
                                        const copia = { ...actual };
                                        delete copia[item.id];
                                        return copia;
                                      })}
                                    />
                                  </td>
                                  {!editandoAbastecimientoVinculado && <td>
                                    <button type="button" className="boton-icono-tabla boton-icono-peligro"
                                      onClick={() => {
                                        setItemsNoCatalogados((actuales) => actuales.filter((dato) => dato.id !== item.id));
                                        setBorradoresNoCatalogados((actual) => {
                                          const copia = { ...actual };
                                          delete copia[item.id];
                                          return copia;
                                        });
                                      }}
                                      title="Quitar bien no registrado" aria-label={`Quitar ${item.nombreSolicitado}`}><Trash2 size={17}/></button>
                                  </td>}
                                </tr>
                              ))}
                              {itemsNoCatalogados.length === 0 && (
                                <tr><td className="tabla-vacia" colSpan={4}>Usa «No encuentro el bien» si necesitas otro bien.</td></tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                      </div>}
                      <div className="campo-formulario campo-completo solicitud-observacion-final">
                        <label htmlFor="solicitud-observacion">Observación</label>
                        <textarea
                          id="solicitud-observacion"
                          maxLength={limiteObservacion}
                          value={observacion}
                          onChange={(event) => setObservacion(event.target.value)}
                          placeholder="Motivo o aclaraciones sobre la solicitud"
                        />
                      </div>
                    </section>
                  </div>
                  <div className="modal-acciones solicitud-catalogo-acciones">
                    <button className="boton-secundario" type="button" onClick={cerrarNuevaSolicitud}>Cancelar</button>
                    <button className="boton-principal" type="submit">{solicitudEditando ? "Guardar cambios" : "Enviar solicitud"}</button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {modalDetalle && (
        <FichaInformacion
          titulo="Detalle de solicitud"
          descripcion="Estado y entrega de la solicitud registrada."
          estado={<span className={`badge-solicitud badge-solicitud-${obtenerClaseEstado(modalDetalle.estado)}`}>{obtenerTextoEstado(modalDetalle.estado)}</span>}
          secciones={[
            { titulo: "Datos de la solicitud", campos: [
              { etiqueta: "Solicitante", valor: modalDetalle.solicitante },
              { etiqueta: modo === "responsable" ? "Sucursal" : "Bodega", valor: limpiarNombreBodega(modalDetalle.bodega) },
              { etiqueta: "Fecha", valor: modalDetalle.fecha },
              { etiqueta: "Código", valor: modalDetalle.codigo },
              ...(separarObservacionSolicitud(modalDetalle.descripcion).referencia ? [{ etiqueta: "Basada en", valor: separarObservacionSolicitud(modalDetalle.descripcion).referencia }] : []),
            ] },
          ]}
          observacionLateral={{ titulo: "Observación", contenido: separarObservacionSolicitud(modalDetalle.descripcion).texto }}
          observaciones={[
            ...(debeMostrarObservacionAdmin(modalDetalle)
              ? [{ titulo: "Observación de respuesta", contenido: obtenerObservacionAdmin(modalDetalle) }]
              : []),
          ]}
          contenidoExtra={<TablasDetalleSolicitud
            bienes={obtenerItemsSolicitud(modalDetalle).filter(item => !item.noCatalogado).map((item, indice) => {
              const producto = productos.find(p => p.id === item.productoId);
              return { id: item.id || String(indice), nombre: item.productoSolicitado,
                atributo: producto?.tipoProducto === "no_consumible" ? producto.empresa || "No registrado" : "No aplica",
                unidad: item.unidad || producto?.unidad || "Unidad", cantidad: item.cantidad,
                entregado: item.cantidadEntregada || 0, rechazado: item.cantidadRechazada || 0,
                pendiente: Math.max(0, redondearCantidad(item.cantidad - (item.cantidadEntregada || 0) - (item.cantidadRechazada || 0))) };
            })}
            manuales={modalDetalle.productosNoCatalogados ?? []} abreviarUnidad={abreviarUnidad} />}
          onCerrar={() => setModalDetalle(null)}
          ancho="amplio"
        />
          )}
        </>
      )}

      {detalleRecibida && (
        <FichaInformacion
          titulo="Detalle de solicitud recibida"
          descripcion="Solicitud enviada por el Responsable de una sucursal asignada."
          estado={<span className={`badge-solicitud badge-solicitud-${detalleRecibida.estado}`}>{obtenerTextoEstado(detalleRecibida.estado)}</span>}
          secciones={[
            { titulo: "Origen de la solicitud", campos: [
              { etiqueta: "Solicitante", valor: detalleRecibida.usuarioSolicitante.nombre },
              { etiqueta: "Sucursal", valor: limpiarNombreBodega(detalleRecibida.bodegaSolicitante.nombre) },
              { etiqueta: "Fecha", valor: new Date(detalleRecibida.createdAt).toLocaleDateString("es-EC") },
              { etiqueta: "Código", valor: detalleRecibida.codigo },
            ] },
          ]}
          observacionLateral={{ titulo: "Observación del solicitante", contenido: detalleRecibida.observacionSolicitante }}
          observaciones={[
            ...(detalleRecibida.observacionAtencion
              ? [{ titulo: tituloObservacionRespuesta(usuarioActual?.id, detalleRecibida.usuarioAtencion?.id), contenido: detalleRecibida.observacionAtencion }]
              : []),
          ]}
          contenidoExtra={<TablasDetalleSolicitud
            bienes={detalleRecibida.detalles.map(item => ({ id: item.id, nombre: item.producto.nombre,
              atributo: item.producto.tipoProducto === "no_consumible" ? item.producto.atributo || "No registrado" : "No aplica",
              unidad: item.producto.unidad, cantidad: item.cantidadSolicitada, entregado: item.cantidadEntregada,
              rechazado: item.cantidadRechazada, pendiente: item.cantidadPendiente,
              disponible: obtenerDisponibilidadSupervisor(stockSupervisor, detalleRecibida, item.producto.id) }))}
            manuales={detalleRecibida.productosNoCatalogados ?? []} abreviarUnidad={abreviarUnidad} mostrarDisponible />}
          onCerrar={() => setDetalleRecibida(null)}
          ancho="amplio"
        />
      )}
      {solicitudGestion && (
        <div className="modal-fondo">
          <div className="modal-contenedor modal-solicitud-detalle modal-solicitud-atencion modal-solicitud-recibida-supervisor ficha-atencion-info">
            <div className="modal-header">
              <div>
                <h2>Solicitud</h2>
                <p>Atiende los bienes desde tu stock de Supervisor hacia la sucursal solicitante.</p>
              </div>
              <div className="modal-solicitud-header-acciones">
                <span className={`badge-solicitud badge-solicitud-${solicitudGestion.estado}`}>
                  {obtenerTextoEstado(solicitudGestion.estado)}
                </span>
                <button className="modal-cerrar" type="button" onClick={cerrarGestionSolicitud}>
                  <X size={20} />
                </button>
              </div>
            </div>

            <div className="solicitud-atencion-contenido">
              <PanelesFicha secciones={[{ titulo: "Datos de la solicitud", campos: [
                { etiqueta: "Solicitante", valor: solicitudGestion.usuarioSolicitante.nombre },
                { etiqueta: "Sucursal", valor: limpiarNombreBodega(solicitudGestion.bodegaSolicitante.nombre) },
                { etiqueta: "Fecha", valor: new Date(solicitudGestion.createdAt).toLocaleDateString("es-EC") },
                { etiqueta: "Código", valor: solicitudGestion.codigo },
              ] }]} observacionLateral={{ titulo: "Observación del solicitante", contenido: solicitudGestion.observacionSolicitante }} />
              {solicitudGestion.observacionAtencion && <section className="ficha-informacion-panel ficha-observacion-lateral"><h3>{tituloObservacionRespuesta(usuarioActual?.id, solicitudGestion.usuarioAtencion?.id)}</h3><p>{solicitudGestion.observacionAtencion}</p></section>}
            {itemsRevision.length > 0 && <GrupoBienesSolicitud titulo="Bienes del inventario">
            <div className="tabla-card tabla-solicitud-atencion tabla-solicitud-revision-supervisor">
              <div className="tabla-contenedor">
                <table>
                  <thead>
                    <tr>
                      <th>Bien solicitado</th>
                      <th>Atributo</th>
                      <th className="tabla-celda-medida">Medida</th>
                      <th>Cantidad</th>
                      {mostrarHistorialRecibida && <><th>Entregado</th><th>Rechazado</th><th>Pendiente</th></>}
                      <th>Disponible</th>
                      <th>A entregar</th>
                      <th>A rechazar</th>
                      <th>Revisión</th>
                    </tr>
                  </thead>
                  <tbody>
                    {itemsRevision.map((item) => {
                      const disponibleCompleto = item.disponible >= item.pendienteOriginal;
                      const textoRevision = item.pendienteOriginal === 0
                        ? "Resuelto"
                        : disponibleCompleto
                          ? "Disponible"
                          : item.disponible > 0
                            ? "Stock insuficiente"
                            : "Sin stock";
                      return (
                        <tr key={item.detalleId}>
                          <td>{item.productoSolicitado}</td>
                          <td>{solicitudGestion.detalles.find(detalle => detalle.id === item.detalleId)?.producto.atributo || "No aplica"}</td>
                          <td className="tabla-celda-medida">{abreviarUnidad(item.unidad)}</td>
                          <td>{formatearCantidadSolicitud(item.cantidadSolicitada)}</td>
                          {mostrarHistorialRecibida && <>
                            <td>{formatearCantidadSolicitud(solicitudGestion.detalles.find(detalle => detalle.id === item.detalleId)?.cantidadEntregada || 0)}</td>
                            <td>{formatearCantidadSolicitud(solicitudGestion.detalles.find(detalle => detalle.id === item.detalleId)?.cantidadRechazada || 0)}</td>
                            <td>{formatearCantidadSolicitud(item.pendienteOriginal)}</td>
                          </>}
                          <td>{formatearCantidadSolicitud(item.disponible)}</td>
                          <td>
                            <CampoCantidad
                              className="input-cantidad-tabla"

                              min="0"
                              decimales={permiteDecimales(item.unidad)}
                              max={Math.min(item.disponible, item.pendienteOriginal)}
                              disabled={item.pendienteOriginal === 0 || tieneManualesPendientesRecibida}
                              value={borradoresCantidades[`${item.detalleId}:cantidadEntregada`] ?? item.cantidadEntregada}
                              aria-label={`Cantidad a entregar de ${item.productoSolicitado}`}
                              onFocus={(e) => e.currentTarget.select()}
                              alCambiar={(valor) => cambiarCantidadRevision(item.detalleId, "cantidadEntregada", valor)}
                              onBlur={() => terminarEdicionCantidad(item.detalleId, "cantidadEntregada")}
                            />
                          </td>
                          <td>
                            <CampoCantidad
                              className="input-cantidad-tabla"

                              min="0"
                              decimales={permiteDecimales(item.unidad)}
                              max={item.pendienteOriginal}
                              disabled={item.pendienteOriginal === 0 || tieneManualesPendientesRecibida}
                              value={borradoresCantidades[`${item.detalleId}:cantidadRechazada`] ?? item.cantidadRechazada}
                              aria-label={`Cantidad a rechazar de ${item.productoSolicitado}`}
                              onFocus={(e) => e.currentTarget.select()}
                              alCambiar={(valor) => cambiarCantidadRevision(item.detalleId, "cantidadRechazada", valor)}
                              onBlur={() => terminarEdicionCantidad(item.detalleId, "cantidadRechazada")}
                            />
                          </td>
                          <td>
                            <span className={`estado-entrega-item ${disponibleCompleto ? "cumple" : item.disponible > 0 ? "no-cumple" : "sin-stock"}`}>
                              {disponibleCompleto ? <Check size={16} /> : <X size={16} />}
                              {textoRevision}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {itemsRevision.some((item) => item.pendienteOriginal > 0) && (
              <p className={`solicitud-stock-aviso ${
                itemsRevision.some((item) => item.pendienteOriginal > 0 && item.disponible === 0)
                  ? "solicitud-stock-aviso-sin"
                  : itemsRevision.some((item) => item.pendienteOriginal > item.disponible)
                    ? "solicitud-stock-aviso-insuficiente"
                    : "solicitud-stock-aviso-suficiente"
              }`} role="status" aria-live="polite">
                {itemsRevision.some((item) => item.pendienteOriginal > 0 && item.disponible === 0)
                  ? "No cuentas con existencias de uno o más bienes del inventario solicitados."
                  : itemsRevision.some((item) => item.pendienteOriginal > item.disponible)
                    ? "Tu stock es insuficiente para cubrir todos los bienes del inventario solicitados."
                    : "Cuentas con existencias suficientes para los bienes del inventario solicitados."}
                {itemsRevision.some((item) => item.pendienteOriginal > item.disponible) &&
                  " Puedes crear una solicitud al Administrador con los bienes faltantes."}
              </p>
            )}
            </GrupoBienesSolicitud>}
            <BienesNoRegistradosSolicitud key={solicitudGestion.id}
              items={solicitudGestion.productosNoCatalogados ?? []} abreviarUnidad={abreviarUnidad}
              avisoPendiente="Puedes incluir estos bienes en un pedido al Administrador. Vincula los bienes pendientes antes de registrar la entrega."
              vinculacion={{
                solicitudId: solicitudGestion.id,
                alVincular: (actualizada) => {
                  setRecibidas((anteriores) => anteriores.map((solicitud) => solicitud.id === actualizada.id ? actualizada : solicitud));
                  abrirGestionSolicitud(actualizada);
                },
              }}
            />

            <div className="bloque-observacion-admin-solicitud">
              {mostrarObservacionRespuesta ? (
                <div className="campo-observacion-admin-solicitud">
                  <label htmlFor="observacion-respuesta-supervisor">Observación</label>
                  <textarea
                    id="observacion-respuesta-supervisor"
                    maxLength={500}
                    value={observacionAtencion}
                    onChange={(e) => setObservacionAtencion(e.target.value)}
                    placeholder="Escribe una observación sobre la atención."
                  />
                  <button
                    className="boton-cancelar-observacion-solicitud"
                    type="button"
                    onClick={() => { setObservacionAtencion(""); setMostrarObservacionRespuesta(false); }}
                  >Cancelar</button>
                </div>
              ) : (
                <button
                  className="boton-agregar-observacion-solicitud"
                  type="button"
                  onClick={() => setMostrarObservacionRespuesta(true)}
                >+ Agregar observación</button>
              )}
            </div>

            </div>
            <div className="modal-acciones modal-acciones-solicitud">
              <button
                className="boton-secundario"
                type="button"
                disabled={guardandoAtencion || (!solicitudGestion.productosNoCatalogados?.some((item) => item.estado === "pendiente") && !itemsRevision.some((item) => item.pendienteOriginal > 0))}
                onClick={abrirSolicitudBasadaEnRecibida}
              >
                Solicitar al Administrador
              </button>
              <button className="boton-secundario" type="button" disabled={guardandoAtencion || (solicitudGestion.productosNoCatalogados?.some((item) => item.estado === "pendiente") ?? false)} onClick={prepararRechazoRecibida}>
                Rechazar
              </button>
              <button
                className="boton-principal"
                type="button"
                disabled={guardandoAtencion || (solicitudGestion.productosNoCatalogados?.some((item) => item.estado === "pendiente") ?? false) || !itemsRevision.some((item) => item.cantidadEntregada + item.cantidadRechazada > 0)}
                onClick={prepararAtencionRecibida}
              >
                {tieneManualesPendientesRecibida
                  ? "Atender solicitud"
                  : !itemsRevision.some(item => item.cantidadEntregada + item.cantidadRechazada > 0)
                    ? "Indica cantidades"
                    : itemsRevision.every(item => item.cantidadPendiente === 0)
                      ? "Aceptar solicitud"
                      : "Aceptar parcialmente"}
              </button>
            </div>
          </div>
        </div>
      )}

      {solicitudGestion && confirmacionAtencion && (
        <div className="modal-fondo modal-fondo-confirmacion">
          <div className="modal-contenedor modal-confirmacion-solicitud">
            <div className="modal-header">
              <div>
                <h2>{confirmacionAtencion === "rechazar" ? "Rechazar solicitud" : "Confirmar atención"}</h2>
                <p>{confirmacionAtencion === "rechazar"
                  ? "Se rechazarán solamente las cantidades pendientes. Las entregas anteriores no se modificarán."
                  : "Se registrarán las cantidades seleccionadas y se descontará únicamente el stock realmente entregado."}</p>
              </div>
              <button className="modal-cerrar" type="button" onClick={() => setConfirmacionAtencion(null)}><X size={20} /></button>
            </div>
            <div className="modal-acciones">
              <button className="boton-secundario" type="button" onClick={() => setConfirmacionAtencion(null)}>Cancelar</button>
              <button
                className={`boton-principal ${confirmacionAtencion === "rechazar" ? "boton-confirmar-rechazo" : ""}`}
                type="button"
                disabled={guardandoAtencion}
                onClick={() => void guardarAtencionRecibida()}
              >{guardandoAtencion ? "Guardando..." : "Confirmar"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default SolicitudesSupervisor;
