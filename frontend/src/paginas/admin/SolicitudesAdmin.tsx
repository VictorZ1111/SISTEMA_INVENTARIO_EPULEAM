import { fechaCalendarioEcuador } from "../../utilidades/fechas";
import { fechaPrestamoLocal } from "../../api/prestamosApi";
import { convertirSolicitudBackend } from "../../utilidades/mapeadoresInventario";
import { separarObservacionSolicitud, tituloObservacionRespuesta } from "../../utilidades/observacionesSolicitud";
import { PanelesFicha } from "../../componentes/FichaInformacion";
import { BienesNoRegistradosSolicitud, GrupoBienesSolicitud, formatearCantidadSolicitud } from "../../componentes/TablasDetalleSolicitud";
import CampoCantidad from "../../componentes/CampoCantidad";
import { useConfiguracion } from "../../contexto/ConfiguracionContext";
import { cantidadValida, redondearCantidad } from "../../utilidades/cantidades";
import {
  ArrowDownAZ,
  ArrowUpAZ,
  Check,
  Paintbrush,
  RotateCcw,
  Search,
  X,
} from "lucide-react";

import { useEffect, useMemo, useState } from "react";

import EncabezadoPagina from "../../componentes/EncabezadoPagina";
import { useSolicitudDesdeAviso } from "../../componentes/useSolicitudDesdeAviso";

import TablaBase from "../../componentes/TablaBase";

import CampoDesplegable from "../../componentes/CampoDesplegable";
import SelectorFechaFiltro from "../../componentes/SelectorFechaFiltro";

import { useAuth } from "../../contexto/AuthContext";
import { useInventario } from "../../contexto/InventarioContext";

import { useUsuarios } from "../../contexto/UsuariosContext";

import { LIMITE_REVERSA_MS } from "../../dominio/reversiones";

import { obtenerFechaIso } from "../../utilidades/fechas";

import type {
  EstadoSolicitud,
  ItemSolicitud,
  Solicitud,
} from "../../tipos/solicitud";

type FiltroEstadoSolicitud =
  | "todos"
  | "pendiente"
  | "parcial"
  | "atendida"
  | "rechazada";

type OrdenSolicitudes = "asc" | "desc";

interface MensajeSistema {
  tipo: "exito" | "error";
  texto: string;
}

interface ConfirmacionSolicitud {
  tipo: "rechazar" | "atender" | "reversar";
  titulo: string;
  mensaje: string;
}

interface ItemRevisionSolicitud extends ItemSolicitud {
  disponible: number;
  pendiente: number;
  cantidadAEntregar: number;
  cantidadARechazar: number;
  productoIdDisponible?: string | number;
}

function obtenerClaseEstadoSolicitud(estado: EstadoSolicitud) {
  return estado;
}

function obtenerTextoEstado(estado: EstadoSolicitud) {
  if (estado === "aprobada") return "Aceptada";
  if (estado === "rechazada") return "Rechazada";
  if (estado === "atendida") return "Atendida";
  if (estado === "parcial") return "Parcial";
  return "Pendiente";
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

function normalizarTexto(texto: string) {
  return texto
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/^solicitud\s+de\s+reposicion\s+de\s+/i, "")
    .replace(/^solicitud\s+de\s+/i, "")
    .replace(/^reposicion\s+de\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function obtenerDiaOrden(fecha: string) {
  const fechaConvertida = new Date(fecha);
  if (Number.isNaN(fechaConvertida.getTime())) return 0;
  return Date.UTC(
    fechaConvertida.getFullYear(),
    fechaConvertida.getMonth(),
    fechaConvertida.getDate()
  );
}

function obtenerItemsSolicitud(solicitud: Solicitud): ItemSolicitud[] {
  if (solicitud.items && solicitud.items.length > 0) {
    return solicitud.items.map((item, index) => ({
      ...item,
      id: item.id || `${solicitud.id}-${index}`,
      productoSolicitado:
        item.productoSolicitado || solicitud.productoSolicitado || "No especificado",
      cantidad: Number(item.cantidad) || solicitud.cantidad || 1,
      cantidadEntregada: Number(item.cantidadEntregada) || 0,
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

function SolicitudesAdmin() {
  const { usuarioActual } = useAuth();
  const { permiteDecimales, abreviarUnidad } = useConfiguracion();
  const {
    solicitudes,
    productos,
    cambiarEstadoSolicitud,
    atenderSolicitud,
    reversarAtencionSolicitud,
    reversarRechazoSolicitud,
    recargarDatosInventario,
    recargarSolicitudes,
  } = useInventario();
  const { bodegasDisponibles } = useUsuarios();
  const [cargandoListado, setCargandoListado] = useState(true);
  const [errorListado, setErrorListado] = useState("");

  useEffect(() => {
    const controlador = new AbortController();
    let enCurso = false;

    const actualizarListado = async () => {
      if (enCurso || controlador.signal.aborted || document.hidden) return;
      enCurso = true;
      try {
        await recargarSolicitudes(controlador.signal);
        if (!controlador.signal.aborted) setErrorListado("");
      } catch (error) {
        if (!controlador.signal.aborted) {
          setErrorListado(error instanceof Error ? error.message : "Intenta recargar la página.");
        }
      } finally {
        enCurso = false;
        if (!controlador.signal.aborted) setCargandoListado(false);
      }
    };

    void actualizarListado();
    const intervalo = window.setInterval(actualizarListado, 15000);
    window.addEventListener("focus", actualizarListado);
    document.addEventListener("visibilitychange", actualizarListado);
    return () => {
      controlador.abort();
      window.clearInterval(intervalo);
      window.removeEventListener("focus", actualizarListado);
      document.removeEventListener("visibilitychange", actualizarListado);
    };
  }, [recargarSolicitudes]);

  const [busqueda, setBusqueda] = useState("");
  const [bodegaFiltro, setBodegaFiltro] = useState("todas");
  const [estadoFiltro, setEstadoFiltro] =
    useState<FiltroEstadoSolicitud>("pendiente");
  const [fechaFiltro, setFechaFiltro] = useState(fechaCalendarioEcuador);
  const [ordenSolicitudes, setOrdenSolicitudes] =
    useState<OrdenSolicitudes>("asc");
  const [solicitudDetalle, setSolicitudDetalle] = useState<Solicitud | null>(
    null
  );
  const [fechaPrevista, setFechaPrevista] = useState("");
  const [itemsRevision, setItemsRevision] = useState<ItemRevisionSolicitud[]>([]);
  const [borradoresCantidades, setBorradoresCantidades] = useState<Record<string, string>>({});
  const [mensajeSistema, setMensajeSistema] =
    useState<MensajeSistema | null>(null);
  const [confirmacionSolicitud, setConfirmacionSolicitud] =
    useState<ConfirmacionSolicitud | null>(null);
  const [observacionAdmin, setObservacionAdmin] = useState("");
  const [mostrarObservacionAdmin, setMostrarObservacionAdmin] = useState(false);
  const [motivoReversion, setMotivoReversion] = useState("");
  const [solicitudReversion, setSolicitudReversion] = useState<Solicitud | null>(null);
  const bodegasFiltro = useMemo(() => {
    const bodegasBase = bodegasDisponibles
      .filter((bodega) => bodega.nombre !== "Inventario General")
      .map((bodega) => bodega.nombre);
    const bodegasSolicitudes = solicitudes.map((solicitud) => solicitud.bodega);
    return Array.from(new Set([...bodegasBase, ...bodegasSolicitudes])).sort(
      (a, b) => a.localeCompare(b, "es", { sensitivity: "base" })
    );
  }, [bodegasDisponibles, solicitudes]);
  const haySolicitudesPendientes = solicitudes.some(
    (solicitud) => solicitud.estado === "pendiente"
  );
  const haySolicitudesParciales = solicitudes.some(
    (solicitud) => solicitud.estado === "parcial"
  );
  const opcionesEstadoFiltro: { valor: FiltroEstadoSolicitud; texto: string; alerta: boolean }[] = [
    { valor: "pendiente", texto: "Pendientes", alerta: haySolicitudesPendientes },
    { valor: "parcial", texto: "Parciales", alerta: haySolicitudesParciales },
    { valor: "atendida", texto: "Atendidas", alerta: false },
    { valor: "rechazada", texto: "Rechazadas", alerta: false },
    { valor: "todos", texto: "Todas", alerta: false },
  ];
  const solicitudesFiltradas = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    const filtradas = solicitudes.filter((solicitud) => {
      const items = obtenerItemsSolicitud(solicitud);
      const coincideBusqueda =
        texto === "" ||
        solicitud.codigo?.toLowerCase().includes(texto) ||
        solicitud.solicitante.toLowerCase().startsWith(texto) ||
        solicitud.bodega.toLowerCase().startsWith(texto) ||
        items.some((item) =>
          formatearTextoSolicitud(item.productoSolicitado)
            .toLowerCase()
            .startsWith(texto)
        );
      const coincideBodega =
        bodegaFiltro === "todas" ? true : solicitud.bodega === bodegaFiltro;
      const coincideEstado =
        estadoFiltro === "todos" ? true : solicitud.estado === estadoFiltro;
      const coincideFecha =
        fechaFiltro === ""
          ? true
          : obtenerFechaIso(solicitud.fecha) === fechaFiltro;
      return coincideBusqueda && coincideBodega && coincideEstado && coincideFecha;
    });
    return [...filtradas].sort((a, b) => {
      const comparacionFecha = obtenerDiaOrden(b.fecha) - obtenerDiaOrden(a.fecha);
      if (comparacionFecha !== 0) return comparacionFecha;
      const comparacionAlfabetica = formatearTextoSolicitud(
        a.productoSolicitado
      ).localeCompare(formatearTextoSolicitud(b.productoSolicitado), "es", {
        sensitivity: "base",
      });
      return ordenSolicitudes === "asc"
        ? comparacionAlfabetica
        : comparacionAlfabetica * -1;
    });
  }, [
    solicitudes,
    busqueda,
    bodegaFiltro,
    estadoFiltro,
    fechaFiltro,
    ordenSolicitudes,
  ]);
  const mostrarMensaje = (tipo: MensajeSistema["tipo"], texto: string) => {
    setMensajeSistema({ tipo, texto });
    window.setTimeout(() => {
      setMensajeSistema(null);
    }, 3000);
  };
  const obtenerDisponibilidadItem = (item: ItemSolicitud) => {
    if (item.noCatalogado) return { productoIdDisponible: undefined, disponible: 0 };
    const productoDisponible = productos.find((producto) => {
      const coincideId = item.productoId ? producto.id === item.productoId : false;
      const coincideNombre =
        normalizarTexto(producto.descripcion).includes(
          normalizarTexto(item.productoSolicitado)
        ) ||
        normalizarTexto(item.productoSolicitado).includes(
          normalizarTexto(producto.descripcion)
        );
      const estaDisponible =
        producto.estado !== "inactivo" &&
        (!producto.ubicacion || producto.ubicacion === "Inventario General");
      return estaDisponible && (item.productoId ? coincideId : coincideNombre);
    });
    return {
      productoIdDisponible: productoDisponible?.id,
      disponible: productoDisponible?.cantidad || 0,
    };
  };
  const prepararRevisionSolicitud = (solicitud: Solicitud) => {
    setFechaPrevista("");
    const manualesPendientes = Boolean(solicitud.productosNoCatalogados?.some(item => item.estado === "pendiente"));
    const items = obtenerItemsSolicitud(solicitud).filter(item => !item.noCatalogado).map((item) => {
      const pendiente = Math.max(
        0,
        redondearCantidad(item.cantidad - (item.cantidadEntregada || 0) - (item.cantidadRechazada || 0))
      );
      const disponibilidad = obtenerDisponibilidadItem(item);
      const cantidadAEntregar = manualesPendientes ? 0 : Math.min(pendiente, disponibilidad.disponible);
      return {
        ...item,
        pendiente,
        disponible: disponibilidad.disponible,
        productoIdDisponible: disponibilidad.productoIdDisponible,
        cantidadAEntregar,
        cantidadARechazar: 0,
      };
    });
    setItemsRevision(items);
    setBorradoresCantidades({});
    setSolicitudDetalle(solicitud);
    const observacionGuardada = (solicitud as Solicitud & { observacionAdmin?: string }).observacionAdmin || "";
    setObservacionAdmin(observacionGuardada);
    setMostrarObservacionAdmin(false);
    setMotivoReversion("");
  };
  useSolicitudDesdeAviso(
    (solicitud) => prepararRevisionSolicitud(convertirSolicitudBackend(solicitud)),
    () => mostrarMensaje("error", "No se pudo abrir la solicitud de la notificación."),
  );

  const cerrarDetalle = () => {
    setSolicitudDetalle(null);
    setItemsRevision([]);
    setBorradoresCantidades({});
    setObservacionAdmin("");
    setMostrarObservacionAdmin(false);
  };
  const rechazarSolicitudDirecta = async (solicitud: Solicitud) => {
    if (
      solicitud.estado === "rechazada" ||
      solicitud.estado === "atendida" ||
      solicitud.pendientesRechazados
    ) return;
    const resultado = await cambiarEstadoSolicitud(
      solicitud.id,
      "rechazada",
      mostrarObservacionAdmin ? observacionAdmin.trim() : "",
    );
    if (!resultado.exito) {
      mostrarMensaje("error", resultado.mensaje);
      return;
    }
    cerrarDetalle();
    setConfirmacionSolicitud(null);
    mostrarMensaje(
      "exito",
      solicitud.estado === "parcial"
        ? "Se rechazó únicamente lo que seguía pendiente."
        : resultado.mensaje,
    );
  };
  const pedirConfirmacionRechazo = (solicitud: Solicitud) => {
    if (
      solicitud.estado === "rechazada" ||
      solicitud.estado === "atendida" ||
      solicitud.pendientesRechazados
    ) return;
    setConfirmacionSolicitud({
      tipo: "rechazar",
      titulo:
        solicitud.estado === "parcial"
          ? "Rechazar cantidades pendientes"
          : "Rechazar solicitud",
      mensaje:
        solicitud.estado === "parcial"
          ? "¿Seguro que deseas rechazar únicamente lo que sigue pendiente? Lo ya entregado permanecerá en la bodega."
          : "¿Seguro que deseas rechazar esta solicitud? Esta acción dejará constancia del rechazo.",
    });
  };
  const cambiarCantidad = (id: string | undefined, campo: "cantidadAEntregar" | "cantidadARechazar", valor: string) => {
    if (!id || (valor !== "" && !/^\d*(?:\.\d{0,3})?$/.test(valor))) return;
    const numero = valor === "" ? 0 : Number(valor);
    const item = itemsRevision.find((dato) => dato.id === id);
    if (!item || !cantidadValida(numero, permiteDecimales(item.unidad))) return;
    const maximo = campo === "cantidadAEntregar"
      ? Math.min(item.disponible, Math.max(0, item.pendiente - item.cantidadARechazar))
      : Math.max(0, item.pendiente - item.cantidadAEntregar);
    const cantidad = redondearCantidad(Math.min(numero, maximo));
    setBorradoresCantidades((anterior) => ({ ...anterior, [`${id}:${campo}`]: valor === "" ? "" : numero <= maximo ? valor : String(cantidad) }));
    setItemsRevision((anterior) => anterior.map((dato) => dato.id === id ? { ...dato, [campo]: cantidad } : dato));
  };

  const finalizarEdicion = (id: string | undefined, campo: string) => {
    if (!id) return;
    setBorradoresCantidades((anterior) => {
      const copia = { ...anterior };
      delete copia[`${id}:${campo}`];
      return copia;
    });
  };

  const atenderDisponible = async () => {
    if (!solicitudDetalle || tieneBienesSinRegistrar) return;
    const entregas = itemsRevision
      .filter((item) => item.cantidadAEntregar + item.cantidadARechazar > 0)
      .map((item) => ({
        itemId: item.id,
        productoId: item.productoId || item.productoIdDisponible,
        productoSolicitado: item.productoSolicitado,
        cantidad: item.cantidadAEntregar,
        cantidadRechazada: item.cantidadARechazar,
      }));
    const resultado = await atenderSolicitud(
      solicitudDetalle.id,
      entregas,
      mostrarObservacionAdmin ? observacionAdmin.trim() : "",
      solicitudDetalle.modalidad === "prestamo" ? fechaPrevista || undefined : undefined,
    );
    if (!resultado.exito) {
      mostrarMensaje("error", resultado.mensaje);
      return;
    }
    cerrarDetalle();
    setConfirmacionSolicitud(null);
    mostrarMensaje("exito", resultado.mensaje);
  };
  const pedirConfirmacionAtencion = () => {
    if (!solicitudDetalle || !puedeAtenderDisponible) return;
    if (solicitudDetalle.modalidad === "prestamo" && itemsRevision.some((item) => item.cantidadAEntregar > 0)
      && (!fechaPrevista || fechaPrevista < fechaPrestamoLocal(new Date()))) {
      mostrarMensaje("error", "Selecciona una fecha válida de devolución para el préstamo.");
      return;
    }
    setConfirmacionSolicitud({
      tipo: "atender",
      titulo: solicitudCompletaDisponible
        ? "Atender solicitud"
        : "Aceptar parcialmente",
      mensaje: solicitudCompletaDisponible
        ? "¿Confirmas las cantidades a entregar y rechazar? Solo las unidades entregadas se transferirán a su destino."
        : "¿Confirmas esta atención parcial? Las cantidades no entregadas ni rechazadas seguirán pendientes.",
    });
  };
  const solicitudEstaDentroDeTiempo = (solicitud: Solicitud) => {
    if (!solicitud.atendidaAt || solicitud.reversada) return false;
    const fechaAtencion = new Date(solicitud.atendidaAt).getTime();
    if (Number.isNaN(fechaAtencion)) return false;
    return Date.now() - fechaAtencion <= LIMITE_REVERSA_MS;
  };
  const esSolicitudConReversa = (solicitud: Solicitud) => {
    if (solicitud.reversada) return false;
    if (solicitud.estado === "rechazada") return true;
    return (
      (solicitud.estado === "atendida" || solicitud.estado === "parcial") &&
      obtenerItemsSolicitud(solicitud).some(
        (item) => (item.cantidadEntregada || 0) > 0,
      )
    );
  };
  const puedeReversarSolicitud = (solicitud: Solicitud) =>
    esSolicitudConReversa(solicitud) && solicitudEstaDentroDeTiempo(solicitud);
  const obtenerTituloReversionSolicitud = (solicitud: Solicitud) => {
    if (solicitud.reversada) return "Esta solicitud ya fue reversada";
    if (!esSolicitudConReversa(solicitud)) {
      return "Esta solicitud no requiere reversión";
    }
    if (!solicitudEstaDentroDeTiempo(solicitud)) {
      return "Tiempo vencido: solo se puede reversar durante 3 horas";
    }
    return solicitud.estado === "rechazada"
      ? "Reversar rechazo"
      : "Reversar atención";
  };
  const pedirConfirmacionReversion = (solicitud: Solicitud) => {
    if (!puedeReversarSolicitud(solicitud)) return;
    setSolicitudReversion(solicitud);
    setMotivoReversion("");
    setConfirmacionSolicitud({
      tipo: "reversar",
      titulo: solicitud.estado === "rechazada" ? "Reversar rechazo" : "Reversar atención",
      mensaje:
        solicitud.estado === "rechazada"
          ? "Esta acción devolverá la solicitud a pendiente y registrará la corrección como modificación."
          : "Esta acción reversará la atención de la solicitud, la devolverá a pendiente y registrará la corrección como modificación.",
    });
  };
  const cerrarConfirmacion = () => {
    setConfirmacionSolicitud(null);
    setSolicitudReversion(null);
    setMotivoReversion("");
  };
  const confirmarReversion = async () => {
    if (!solicitudReversion) return;
    const resultado =
      solicitudReversion.estado === "rechazada"
        ? await reversarRechazoSolicitud(solicitudReversion.id, motivoReversion)
        : await reversarAtencionSolicitud(solicitudReversion.id, motivoReversion);
    if (!resultado.exito) {
      mostrarMensaje("error", resultado.mensaje);
      return;
    }
    if (solicitudDetalle?.id === solicitudReversion.id) {
      cerrarDetalle();
    }
    setConfirmacionSolicitud(null);
    setSolicitudReversion(null);
    setMotivoReversion("");
    mostrarMensaje("exito", resultado.mensaje);
  };
  const limpiarFiltros = () => {
    setBusqueda("");
    setBodegaFiltro("todas");
    setEstadoFiltro("pendiente");
    setFechaFiltro("");
    setOrdenSolicitudes("asc");
  };
  const filtrosActivos =
    busqueda.trim() !== "" ||
    bodegaFiltro !== "todas" ||
    estadoFiltro !== "pendiente" ||
    fechaFiltro !== "" ||
    ordenSolicitudes !== "asc";
  const itemsPendientes = itemsRevision.filter((item) => item.pendiente > 0);
  const mostrarHistorial = itemsRevision.some(item => (item.cantidadEntregada || 0) > 0 || (item.cantidadRechazada || 0) > 0);
  const tieneBienesSinRegistrar = Boolean(solicitudDetalle?.productosNoCatalogados?.some(item => item.estado === "pendiente"));
  const puedeAtenderDisponible = !tieneBienesSinRegistrar && itemsPendientes.some(
    (item) => item.cantidadAEntregar + item.cantidadARechazar > 0
  );
  const solicitudCompletaDisponible =
    itemsPendientes.length > 0 &&
    itemsPendientes.every((item) => item.cantidadAEntregar + item.cantidadARechazar >= item.pendiente);
  const textoBotonAtencion = tieneBienesSinRegistrar || solicitudCompletaDisponible
    ? "Atender solicitud"
    : puedeAtenderDisponible
      ? "Aceptar parcialmente"
      : "Indica cantidades";
  const solicitudConfirmacion =
    confirmacionSolicitud?.tipo === "reversar"
      ? solicitudReversion
      : solicitudDetalle;
  return (
    <div className="pagina-admin">
      <EncabezadoPagina
        titulo="Solicitudes"
        descripcion="Revisa y gestiona las solicitudes enviadas por los supervisores de bodega."
      />
      {mensajeSistema && (
        <div className={`mensaje-flotante mensaje-flotante-${mensajeSistema.tipo}`}>
          {mensajeSistema.texto}
        </div>
      )}
      <section className="seccion-dashboard">
        <div className="seccion-dashboard-header solicitudes-header-simple">
          <div>
            <h2>Listado de solicitudes</h2>
            <p>
              El administrador revisa disponibilidad, atiende entregas parciales o completa solicitudes.
            </p>
          </div>
        </div>
        <div className="solicitudes-filtros">
          <div className="buscador-input-contenedor solicitudes-buscador">
            <Search size={18} />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar solicitud..."
            />
          </div>
          <CampoDesplegable
            valor={bodegaFiltro}
            alCambiar={setBodegaFiltro}
            opciones={[
              { valor: "todas", texto: "Todas las bodegas" },
              ...bodegasFiltro.map((bodega) => ({
                valor: bodega,
                texto: bodega.replace("Bodega ", ""),
              })),
            ]}
            ariaLabel="Filtrar por bodega"
            ancho={240}
          />
          <CampoDesplegable
            valor={estadoFiltro}
            alCambiar={(valor) => setEstadoFiltro(valor as FiltroEstadoSolicitud)}
            opciones={opcionesEstadoFiltro}
            ariaLabel="Filtrar por estado"
            ancho={230}
          />
          <SelectorFechaFiltro
            valor={fechaFiltro}
            alCambiar={setFechaFiltro}
            ariaLabel="Filtrar por fecha"
            className="solicitudes-fecha-selector"
          />
          <button
            className="boton-filtro boton-filtro-icono"
            type="button"
            title={ordenSolicitudes === "asc" ? "Orden A-Z" : "Orden Z-A"}
            onClick={() =>
              setOrdenSolicitudes((ordenActual) =>
                ordenActual === "asc" ? "desc" : "asc"
              )
            }
          >
            {ordenSolicitudes === "asc" ? (
              <ArrowDownAZ size={18} />
            ) : (
              <ArrowUpAZ size={18} />
            )}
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
        {errorListado && <p role="alert">No se pudieron actualizar las solicitudes. {errorListado}</p>}
        <div className="solicitudes-tabla-scroll">
          <TablaBase
            columnas={[
            "Bien solicitado",
            "Solicitante",
            "Bodega",
            "Fecha",
            "Estado",
            "Acciones",
          ]}
          mensajeVacio={cargandoListado ? "Cargando solicitudes…" : errorListado ? "No se pudo consultar el listado." : "No existen solicitudes con estos filtros."}
        >
          {solicitudesFiltradas.length > 0
            ? solicitudesFiltradas.map((solicitud) => {
                const items = obtenerItemsSolicitud(solicitud);
                return (
                  <tr key={solicitud.id}>
                    <td>
                      <div className="celda-producto">
                        <strong>
                          {items.length === 1
                            ? formatearTextoSolicitud(items[0].productoSolicitado)
                            : `${items.length} bienes solicitados`}
                        </strong>
                      </div>
                    </td>
                    <td>{solicitud.solicitante}</td>
                    <td>{solicitud.bodega.replace("Bodega ", "")}</td>
                    <td>{solicitud.fecha}</td>
                    <td>
                      <span
                        className={`badge-solicitud badge-solicitud-${obtenerClaseEstadoSolicitud(solicitud.estado)}`}
                      >
                        {obtenerTextoEstado(solicitud.estado)}
                      </span>
                    </td>
                    <td>
                      <div className="acciones-tabla acciones-solicitudes">
                        <button
                          className="boton-icono-tabla boton-icono-alerta"
                          type="button"
                          title={
                            (solicitud.estado === "pendiente" || solicitud.estado === "parcial") &&
                            !solicitud.pendientesRechazados
                              ? "Revisar y atender solicitud"
                              : "Ver información de la solicitud"
                          }
                          onClick={() => prepararRevisionSolicitud(solicitud)}
                        >
                          !
                        </button>
                        {esSolicitudConReversa(solicitud) && (
                          <button
                            className="boton-icono-tabla boton-icono-reversar"
                            type="button"
                            title={obtenerTituloReversionSolicitud(solicitud)}
                            disabled={!puedeReversarSolicitud(solicitud)}
                            onClick={() => pedirConfirmacionReversion(solicitud)}
                          >
                            <RotateCcw size={17} />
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
      {solicitudDetalle && (
        <div className="modal-fondo">
          <div className="modal-contenedor modal-solicitud-detalle modal-solicitud-atencion modal-solicitud-atencion-admin ficha-atencion-info">
            <div className="modal-header">
              <div>
                <h2>Solicitud</h2>
              </div>
              <div className="modal-solicitud-header-acciones">
                <span
                  className={`badge-solicitud badge-solicitud-${obtenerClaseEstadoSolicitud(solicitudDetalle.estado)}`}
                >
                  {obtenerTextoEstado(solicitudDetalle.estado)}
                </span>
                <button
                  className="modal-cerrar"
                  type="button"
                  onClick={cerrarDetalle}
                >
                  <X size={20} />
                </button>
              </div>
            </div>
            <div className="solicitud-atencion-contenido">
              <PanelesFicha secciones={[{ titulo: "Datos de la solicitud", campos: [
                { etiqueta: "Solicitante", valor: solicitudDetalle.solicitante },
                { etiqueta: "Modalidad", valor: solicitudDetalle.modalidad === "prestamo" ? "Préstamo" : "Definitiva" },
                { etiqueta: "Bodega", valor: solicitudDetalle.bodega.replace("Bodega ", "") },
                { etiqueta: "Fecha", valor: solicitudDetalle.fecha },
                { etiqueta: "Código", valor: solicitudDetalle.codigo },
                ...(separarObservacionSolicitud(solicitudDetalle.descripcion).referencia ? [{ etiqueta: "Basada en", valor: separarObservacionSolicitud(solicitudDetalle.descripcion).referencia }] : []),
              ] }]} observacionLateral={{ titulo: "Observación del solicitante", contenido: separarObservacionSolicitud(solicitudDetalle.descripcion).texto }} />
              {solicitudDetalle.observacionAdmin && <section className="ficha-informacion-panel ficha-observacion-lateral"><h3>{tituloObservacionRespuesta(usuarioActual?.id, solicitudDetalle.usuarioAtencionId)}</h3><p>{solicitudDetalle.observacionAdmin}</p></section>}
            {itemsRevision.length > 0 && <GrupoBienesSolicitud titulo="Bienes del inventario">
            <div className="tabla-card tabla-solicitud-atencion">
              <div className="tabla-contenedor">
                <table>
                  <thead>
                    <tr>
                      <th>Bien solicitado</th>
                      <th>Atributo</th>
                      <th className="tabla-celda-medida">Medida</th>
                      <th>Cantidad</th>
                      {mostrarHistorial && <><th>Entregado</th><th>Rechazado</th><th>Pendiente</th></>}
                      <th>Disponible</th>
                      <th>A entregar</th>
                      <th>A rechazar</th>
                      <th>Revisión</th>
                    </tr>
                  </thead>
                  <tbody>
                    {itemsRevision.map((item) => {
                      const stockSuficiente =
                        item.pendiente > 0 && item.disponible >= item.pendiente;
                      const stockInsuficiente =
                        item.pendiente > 0 && item.disponible > 0 && !stockSuficiente;
                      const cantidadEntregada = item.cantidadEntregada || 0;
                      const cantidadRechazada = item.cantidadRechazada || 0;
                      const itemCerrado = item.pendiente === 0;
                      const itemEntregado = itemCerrado && cantidadEntregada >= item.cantidad;
                      const itemRechazado = itemCerrado && cantidadRechazada >= item.cantidad;
                      const itemMixto =
                        itemCerrado && cantidadEntregada > 0 && cantidadRechazada > 0;
                      const textoRevision = itemEntregado
                        ? "Entregado"
                        : itemRechazado
                          ? "Rechazado"
                          : itemMixto
                            ? "Entregado / Rechazado"
                            : stockSuficiente
                              ? "Disponible"
                              : stockInsuficiente
                                ? "Stock insuficiente"
                                : "Sin stock";
                      const revisionCumplida = itemEntregado || stockSuficiente;
                      return (
                        <tr key={item.id || item.productoSolicitado}>
                          <td>{formatearTextoSolicitud(item.productoSolicitado)}</td>
                          <td>
                            {productos.find(
                              (producto) =>
                                producto.id === (item.productoId || item.productoIdDisponible)
                            )?.tipoProducto === "no_consumible"
                              ? productos.find(
                                  (producto) =>
                                    producto.id === (item.productoId || item.productoIdDisponible)
                                )?.empresa || "No registrado"
                              : "No aplica"}
                          </td>
                          <td className="tabla-celda-medida">{abreviarUnidad(item.unidad)}</td>
                          <td>{formatearCantidadSolicitud(item.cantidad)}</td>
                          {mostrarHistorial && <>
                            <td>{formatearCantidadSolicitud(item.cantidadEntregada || 0)}</td>
                            <td>{formatearCantidadSolicitud(item.cantidadRechazada || 0)}</td>
                            <td>{formatearCantidadSolicitud(item.pendiente)}</td>
                          </>}
                          <td>{formatearCantidadSolicitud(item.disponible)}</td>
                          <td>
                            <CampoCantidad className="input-cantidad-tabla"  min="0" decimales={permiteDecimales(item.unidad)}
                              max={Math.min(item.disponible, item.pendiente)} disabled={itemCerrado || tieneBienesSinRegistrar}
                              value={borradoresCantidades[`${item.id}:cantidadAEntregar`] ?? item.cantidadAEntregar}
                              aria-label={`Cantidad a entregar de ${item.productoSolicitado}`}
                              onFocus={(e) => e.currentTarget.select()}
                              alCambiar={(valor) => cambiarCantidad(item.id, "cantidadAEntregar", valor)}
                              onBlur={() => finalizarEdicion(item.id, "cantidadAEntregar")} />
                          </td>
                          <td>
                            <CampoCantidad className="input-cantidad-tabla"  min="0" decimales={permiteDecimales(item.unidad)}
                              max={item.pendiente} disabled={itemCerrado || tieneBienesSinRegistrar}
                              value={borradoresCantidades[`${item.id}:cantidadARechazar`] ?? item.cantidadARechazar}
                              aria-label={`Cantidad a rechazar de ${item.productoSolicitado}`}
                              onFocus={(e) => e.currentTarget.select()}
                              alCambiar={(valor) => cambiarCantidad(item.id, "cantidadARechazar", valor)}
                              onBlur={() => finalizarEdicion(item.id, "cantidadARechazar")} />
                          </td>
                          <td>
                            <span
                              className={`estado-entrega-item ${revisionCumplida ? "cumple" : "sin-stock"}`}
                            >
                              {revisionCumplida ? (
                                <Check size={16} />
                              ) : (
                                <X size={16} />
                              )}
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
            {itemsPendientes.length > 0 && (
              <p className={`solicitud-stock-aviso ${
                itemsPendientes.some((item) => item.disponible === 0)
                  ? "solicitud-stock-aviso-sin"
                  : itemsPendientes.some((item) => item.disponible < item.pendiente)
                    ? "solicitud-stock-aviso-insuficiente"
                    : "solicitud-stock-aviso-suficiente"
              }`} role="status">
                {itemsPendientes.some((item) => item.disponible === 0)
                  ? "No hay existencias de uno o más bienes del inventario solicitados."
                  : itemsPendientes.some((item) => item.disponible < item.pendiente)
                    ? "El stock del Inventario general es insuficiente para cubrir todos los bienes registrados."
                    : "Hay existencias suficientes para los bienes del inventario solicitados."}
              </p>
            )}
            </GrupoBienesSolicitud>}
            {solicitudDetalle.modalidad === "prestamo" &&
              (solicitudDetalle.estado === "pendiente" || solicitudDetalle.estado === "parcial") && (
              <div className="campo-formulario">
                <label>Fecha de devolución *</label>
                <SelectorFechaFiltro ariaLabel="Fecha de devolución" fechaMinima={fechaPrestamoLocal(new Date())}
                  valor={fechaPrevista} alCambiar={setFechaPrevista} />
              </div>
            )}
            <BienesNoRegistradosSolicitud key={solicitudDetalle.id}
              items={solicitudDetalle.productosNoCatalogados ?? []} abreviarUnidad={abreviarUnidad}
              avisoPendiente="Vincula los bienes pendientes a productos del inventario para poder registrar la entrega."
              vinculacion={solicitudDetalle.estado === "pendiente" || solicitudDetalle.estado === "parcial" ? {
                solicitudId: String(solicitudDetalle.id),
                alVincular: (actualizada) => {
                  prepararRevisionSolicitud(convertirSolicitudBackend(actualizada));
                  void recargarDatosInventario().catch(() => undefined);
                },
              } : undefined}
            />
            {solicitudDetalle.estado !== "rechazada" &&
              solicitudDetalle.estado !== "atendida" &&
              !solicitudDetalle.pendientesRechazados && (
                <div className="bloque-observacion-admin-solicitud">
                  {!mostrarObservacionAdmin ? (
                    <button
                      className="boton-agregar-observacion-solicitud"
                      type="button"
                      onClick={() => setMostrarObservacionAdmin(true)}
                    >
                      + Agregar observación
                    </button>
                  ) : (
                    <div className="campo-observacion-admin-solicitud">
                      <label htmlFor="observacion-respuesta-admin">Observación</label>
                      <textarea
                        id="observacion-respuesta-admin"
                        maxLength={500}
                        value={observacionAdmin}
                        onChange={(e) => setObservacionAdmin(e.target.value)}
                        placeholder="Escribe una observación"
                      />
                      <button
                        className="boton-cancelar-observacion-solicitud"
                        type="button"
                        onClick={() => {
                          setObservacionAdmin("");
                          setMostrarObservacionAdmin(false);
                        }}
                      >
                        Cancelar
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
            {(solicitudDetalle.estado !== "rechazada" &&
              solicitudDetalle.estado !== "atendida" &&
              !solicitudDetalle.pendientesRechazados) && (
              <div className="modal-acciones modal-acciones-solicitud">
                <button
                  className="boton-secundario"
                  type="button"
                  onClick={() => pedirConfirmacionRechazo(solicitudDetalle)}
                >
                  Rechazar
                </button>
                <button
                  className="boton-principal"
                  type="button"
                  disabled={!puedeAtenderDisponible}
                  onClick={pedirConfirmacionAtencion}
                >
                  {textoBotonAtencion}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {confirmacionSolicitud && solicitudConfirmacion && (
        <div className="modal-fondo modal-fondo-confirmacion">
          <div className="modal-contenedor modal-confirmacion-solicitud">
            <div className="modal-header">
              <div>
                <h2>{confirmacionSolicitud.titulo}</h2>
                <p>{confirmacionSolicitud.mensaje}</p>
              </div>
              <button
                className="modal-cerrar"
                type="button"
                onClick={cerrarConfirmacion}
              >
                <X size={20} />
              </button>
            </div>
            {confirmacionSolicitud.tipo === "reversar" && (
              <div className="formulario-modal formulario-reversion-solicitud">
                <div className="campo-formulario campo-completo">
                  <label>Motivo de reversión *</label>
                  <textarea
                    value={motivoReversion}
                    onChange={(e) => setMotivoReversion(e.target.value)}
                    placeholder="Ej: Se atendió o rechazó la solicitud por error."
                  />
                </div>
              </div>
            )}
            <div className="modal-acciones">
              <button
                className="boton-secundario"
                type="button"
                onClick={cerrarConfirmacion}
              >
                Cancelar
              </button>
              <button
                className={
                  confirmacionSolicitud.tipo === "rechazar"
                    ? "boton-principal boton-confirmar-rechazo"
                    : "boton-principal"
                }
                type="button"
                disabled={
                  confirmacionSolicitud.tipo === "reversar" &&
                  motivoReversion.trim() === ""
                }
                onClick={() => {
                  if (confirmacionSolicitud.tipo === "rechazar") {
                    rechazarSolicitudDirecta(solicitudConfirmacion);
                    return;
                  }
                  if (confirmacionSolicitud.tipo === "reversar") {
                    confirmarReversion();
                    return;
                  }
                  atenderDisponible();
                }}
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default SolicitudesAdmin;
