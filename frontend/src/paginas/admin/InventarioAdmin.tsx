import { nivelStock } from "../../utilidades/nivelesStock";
import SelectorFechaFiltro from "../../componentes/SelectorFechaFiltro";
import { crearPrestamoApi, fechaPrestamoLocal, referenciaPrestamo } from "../../api/prestamosApi";
import AccionesNotificaciones from "../../componentes/AccionesNotificaciones";
import CampoCantidad from "../../componentes/CampoCantidad";
import {
  ArrowDownAZ,
  ArrowUpAZ,
  Edit,
  Eye,
  EyeOff,
  Plus,
  Paintbrush,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";

import TablaInventarioGeneral from "../../componentes/TablaInventarioGeneral";
import CampoDesplegable from "../../componentes/CampoDesplegable";
import "../../estilos/inventario-formularios.css";
import "../../estilos/inventario-admin.css";

import { cantidadValida, opcionesUnidad } from "../../utilidades/cantidades";
import { useConfiguracion } from "../../contexto/ConfiguracionContext";
import { clienteApi } from "../../api/clienteApi";
import { registrarEntradaInventarioGeneralApi } from "../../api/movimientosApi";
import axios from "axios";
import { useUsuarios } from "../../contexto/UsuariosContext";
import {
  obtenerCustodioAsignado,
  obtenerSupervisoresBodega,
} from "../../utilidades/asignacionesUsuarios";
import { useInventario } from "../../contexto/InventarioContext";
import type { Bodega } from "../../tipos/bodega";
import type {
  EstadoBien,
  EstadoProducto,
  EmpresaBien,
  Producto,
  TipoProducto,
} from "../../tipos/producto";

interface BodegaBackendInventario {
  id: string;
  nombre: string;
  descripcion: string | null;
  tipo: "inventario_general" | "principal" | "sucursal";
  estado: "activa" | "inactiva";
  esSistema: boolean;
  bodegaPadreId: string | null;
  bodegaPadre: { id: string; nombre: string } | null;
}

function convertirBodegaInventario(bodega: BodegaBackendInventario): Bodega {
  return {
    id: bodega.id,
    nombre: bodega.nombre,
    descripcion: bodega.descripcion || "",
    ubicacion: "",
    responsable: "",
    estado: bodega.estado,
    stockTotal: 0,
    tipo: bodega.tipo,
    esSistema: bodega.esSistema,
    bodegaPadreId: bodega.bodegaPadreId,
    bodegaPadre: bodega.bodegaPadre,
  };
}

interface FormularioDistribucion {
  modalidad: "transferencia" | "prestamo";
  fechaPrevista: string;
  cantidad: string;
  destino: string;
  destinosMultiples: string[];
  observacion: string;
}

interface FormularioProducto {
  unidad: string;
  codigo: string;
  descripcion: string;
  cantidad: string;
  tipoProducto: TipoProducto;
  empresa: EmpresaBien | "";
  serie: string;
  modelo: string;
  marca: string;
  material: string;
  color: string;
  dimensiones: string;
  estadoBien: EstadoBien;
  custodioActual: string;
  procedencia: string;
  codigoUleam: string;
  categoria: string;
  observacion: string;
}

interface MensajeSistema {
  tipo: "exito" | "error";
  texto: string;
}

type OrdenInventario = "asc" | "desc";
type FiltroTipo = "todos" | TipoProducto;
type FiltroEstadoBien = "todos" | EstadoBien;
type FiltroVisibilidad = "todos" | "activos" | "inactivos" | "stock_bajo";

interface ItemInventarioGeneral {
  unidad: string;
  id: string;
  productoId: string | number;
  codigo: string;
  descripcion: string;
  categoria: string;
  cantidad: number;
  ubicacion: string;
  custodioActual: string;
  estadoBien: EstadoBien;
  estado: EstadoProducto;
  tipoProducto: TipoProducto;
  empresa: EmpresaBien | "";
  serie: string;
  modelo: string;
  marca: string;
  material: string;
  color: string;
  dimensiones: string;
  procedencia: string;
  codigoUleam: string;
  observacion: string;
  fechaRegistro: string;
  editable: boolean;
  productoOriginal?: Producto;
  prestamoActivo?: Producto["prestamoActivo"];
}

const formularioDistribucionInicial: FormularioDistribucion = {
  modalidad: "transferencia",
  fechaPrevista: "",
  cantidad: "1",
  destino: "",
  destinosMultiples: [],
  observacion: "",
};

const formularioProductoInicial: FormularioProducto = {
  unidad: "Unidad",
  codigo: "",
  descripcion: "",
  cantidad: "1",
  tipoProducto: "no_consumible",
  empresa: "BLD",
  serie: "S/N",
  modelo: "",
  marca: "",
  material: "",
  color: "",
  dimensiones: "",
  estadoBien: "bueno",
  custodioActual: "Administrador General",
  procedencia: "",
  codigoUleam: "",
  categoria: "",
  observacion: "",
};

function obtenerNombreTipo(tipoProducto: TipoProducto) {
  return tipoProducto === "consumible" ? "Consumible" : "No consumible";
}

function obtenerNombreEstado(estadoBien: EstadoBien) {
  if (estadoBien === "bueno") return "Bueno";
  if (estadoBien === "regular") return "Medio";
  return "Malo";
}

function obtenerItemDesdeProducto(producto: Producto): ItemInventarioGeneral {
  return {
    id: `producto-${producto.id}`,
    productoId: producto.id,
    codigo: producto.codigo,
    descripcion: producto.descripcion,
    categoria: producto.categoria,
    unidad: producto.unidad,
    cantidad: producto.cantidad,
    ubicacion: producto.ubicacion,
    custodioActual: producto.custodioActual,
    estadoBien: producto.estadoBien,
    estado: producto.estado,
    tipoProducto: producto.tipoProducto,
    empresa: producto.empresa || "",
    serie: producto.serie,
    modelo: producto.modelo,
    marca: producto.marca,
    material: producto.material,
    color: producto.color,
    dimensiones: producto.dimensiones,
    procedencia: producto.procedencia,
    codigoUleam: producto.codigoUleam,
    observacion: producto.observacion || "",
    fechaRegistro: producto.fechaRegistro,
    editable: true,
    productoOriginal: producto,
    prestamoActivo: producto.prestamoActivo,
  };
}

function InventarioAdmin() {
  const {
    productos,
    agregarProducto,
    editarProducto,
    cambiarEstadoProducto,
    recargarDatosInventario,
    eliminarProducto,
    distribuirProducto,
    distribuirAutomaticamenteConsumible,
  } = useInventario();

  const [searchParams, setSearchParams] = useSearchParams();
  const { categoriasActivas, unidades, permiteDecimales, abreviarUnidad } = useConfiguracion();
  const { usuarios } = useUsuarios();

  const [modalCrearProducto, setModalCrearProducto] = useState(false);
  const [productoDetalle, setProductoDetalle] =
    useState<ItemInventarioGeneral | null>(null);
  const [productoEditar, setProductoEditar] = useState<Producto | null>(null);
  const [productoDistribuir, setProductoDistribuir] =
    useState<Producto | null>(null);
  const [productoCambiarEstado, setProductoCambiarEstado] = useState<Producto | null>(null);
  const [guardandoVisibilidad, setGuardandoVisibilidad] = useState(false);
  const guardandoVisibilidadRef = useRef(false);
  const [codigoAdmin, setCodigoAdmin] = useState("");
  const [confirmandoBaja, setConfirmandoBaja] = useState(false);
  const [validandoCodigo, setValidandoCodigo] = useState(false);
  const [errorCodigoAdmin, setErrorCodigoAdmin] = useState("");
  const operacionCodigoPendiente = useRef(false);
  const [cantidadBaja, setCantidadBaja] = useState("1");
  const [productoBaja, setProductoBaja] = useState<Producto | null>(null);
  const [observacionBaja, setObservacionBaja] = useState("");
  const [productoEntrada, setProductoEntrada] = useState<Producto | null>(null);
  const [cantidadEntrada, setCantidadEntrada] = useState("1");
  const [guardandoEntrada, setGuardandoEntrada] = useState(false);
  const [pendienteConfirmarEntrada, setPendienteConfirmarEntrada] = useState(false);
  const guardandoEntradaRef = useRef(false);
  const [confirmandoEdicion, setConfirmandoEdicion] = useState(false);
  const guardandoEdicionRef = useRef(false);

  const [busqueda, setBusqueda] = useState("");
  const [categoriaFiltro, setCategoriaFiltro] = useState("todas");
  const [tipoFiltro, setTipoFiltro] = useState<FiltroTipo>("todos");
  const [estadoFiltro, setEstadoFiltro] =
    useState<FiltroEstadoBien>("todos");
  const [visibilidadFiltro, setVisibilidadFiltro] =
    useState<FiltroVisibilidad>("todos");
  const [bodegaFiltro, setBodegaFiltro] = useState("todas");
  const [ordenInventario, setOrdenInventario] =
    useState<OrdenInventario>("asc");

  const [mensajeSistema, setMensajeSistema] =
    useState<MensajeSistema | null>(null);

  const [formularioDistribucion, setFormularioDistribucion] =
    useState<FormularioDistribucion>(formularioDistribucionInicial);

  const [formularioProducto, setFormularioProducto] =
    useState<FormularioProducto>(formularioProductoInicial);

  const [bodegasSistema, setBodegasSistema] = useState<Bodega[]>([]);

  useEffect(() => {
    const cargarBodegas = async () => {
      try {
        const { data } = await clienteApi.get<BodegaBackendInventario[]>("/bodegas");
        setBodegasSistema(
          data
            .map(convertirBodegaInventario)
            .filter((bodega) => bodega.estado === "activa"),
        );
      } catch {
        setBodegasSistema([]);
      }
    };

    void cargarBodegas();
  }, []);

  const bodegasDestino = useMemo(
    () =>
      bodegasSistema.filter(
        (bodega) => bodega.nombre !== "Inventario General" && bodega.tipo !== "sucursal",
      ),
    [bodegasSistema],
  );

  const sucursalesTasty = useMemo(
    () =>
      bodegasSistema
        .filter((bodega) => bodega.tipo === "sucursal")
        .map((bodega) => bodega.nombre),
    [bodegasSistema],
  );

  const nombresBodegasDestino = useMemo(
    () => [
      ...bodegasDestino.map((bodega) => bodega.nombre),
      ...sucursalesTasty,
    ],
    [bodegasDestino, sucursalesTasty],
  );

  function obtenerCustodioAutomatico(ubicacion: string) {
    return obtenerCustodioAsignado(usuarios, ubicacion);
  }

  const itemsInventarioGeneral = useMemo(() => {
    return productos.map(obtenerItemDesdeProducto).map((item) => ({
      ...item,
      custodioActual:
        item.productoOriginal?.custodioActual ||
        obtenerCustodioAutomatico(item.ubicacion),
    }));
  }, [productos, usuarios]);

  useEffect(() => {
    const productoIdUrl = searchParams.get("producto");
    if (!productoIdUrl || itemsInventarioGeneral.length === 0) return;
    const encontrado = itemsInventarioGeneral.find(
      (item) => String(item.productoId) === productoIdUrl,
    );
    if (encontrado) {
      setProductoDetalle(encontrado);
      const nuevos = new URLSearchParams(searchParams);
      nuevos.delete("producto");
      setSearchParams(nuevos, { replace: true });
    }
  }, [searchParams, setSearchParams, itemsInventarioGeneral]);

  const filtrosActivos =
    busqueda.trim() !== "" ||
    categoriaFiltro !== "todas" ||
    tipoFiltro !== "todos" ||
    estadoFiltro !== "todos" ||
    visibilidadFiltro !== "todos" ||
    bodegaFiltro !== "todas" ||
    ordenInventario !== "asc";

  const mostrarMensaje = (tipo: MensajeSistema["tipo"], texto: string) => {
    setMensajeSistema({ tipo, texto });

    window.setTimeout(() => {
      setMensajeSistema(null);
    }, 3200);
  };

  const limpiarFiltros = () => {
    setBusqueda("");
    setCategoriaFiltro("todas");
    setTipoFiltro("todos");
    setEstadoFiltro("todos");
    setVisibilidadFiltro("todos");
    setBodegaFiltro("todas");
    setOrdenInventario("asc");
  };

  const limpiarNombreBodega = (nombreBodega: string) => {
    if (!nombreBodega || nombreBodega === "Inventario General") {
      return "Ninguna";
    }

    return nombreBodega
      .replace("Bodega ", "")
      .replace("Gastronomía Tasty", "Gastronomía")
      .trim();
  };

  const obtenerBodegaAsignada = (item: ItemInventarioGeneral) => {
    if (item.prestamoActivo) {
      const destinoPrestamo = limpiarNombreBodega(item.prestamoActivo.bodega);
      return item.cantidad > 0 ? `General / ${destinoPrestamo}` : destinoPrestamo;
    }
    if (nombresBodegasDestino.includes(item.ubicacion)) {
      return limpiarNombreBodega(item.ubicacion);
    }

    return "General";
  };

  const bodegasFiltroDisponibles = useMemo(() => {
    const nombres = itemsInventarioGeneral.map((item) =>
      obtenerBodegaAsignada(item)
    );

    return Array.from(new Set(nombres)).sort((a, b) =>
      a.localeCompare(b, "es", { sensitivity: "base" })
    );
  }, [itemsInventarioGeneral]);

  const itemsFiltrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();

    const filtrados = itemsInventarioGeneral.filter((item) => {
      const coincideBusqueda =
        texto === "" || item.descripcion.toLowerCase().startsWith(texto);

      const coincideCategoria =
        categoriaFiltro === "todas" ? true : item.categoria === categoriaFiltro;

      const coincideTipo =
        tipoFiltro === "todos" ? true : item.tipoProducto === tipoFiltro;

      const coincideEstado =
        estadoFiltro === "todos" ? true : item.estadoBien === estadoFiltro;

      const coincideBodega =
        bodegaFiltro === "todas"
          ? true
          : obtenerBodegaAsignada(item) === bodegaFiltro;

      const coincideVisibilidad =
        visibilidadFiltro === "todos"
          ? true
          : visibilidadFiltro === "activos"
            ? item.estado === "activo"
            : visibilidadFiltro === "inactivos"
              ? item.estado === "inactivo"
              : item.estado === "activo" && item.ubicacion === "Inventario General" &&
                item.tipoProducto === "consumible" && nivelStock(item.cantidad) !== null;

      return (
        coincideBusqueda &&
        coincideCategoria &&
        coincideTipo &&
        coincideEstado &&
        coincideVisibilidad &&
        coincideBodega
      );
    });

    return [...filtrados].sort((a, b) => {
      const comparacion = a.descripcion.localeCompare(b.descripcion, "es", {
        sensitivity: "base",
      });

      return ordenInventario === "asc" ? comparacion : comparacion * -1;
    });
  }, [
    itemsInventarioGeneral,
    busqueda,
    categoriaFiltro,
    tipoFiltro,
    estadoFiltro,
    visibilidadFiltro,
    bodegaFiltro,
    ordenInventario,
  ]);

  const abrirModalCrearProducto = () => {
    setFormularioProducto({
      ...formularioProductoInicial,
      categoria: categoriasActivas[0]?.nombre || "",
    });

    setModalCrearProducto(true);
  };

  const cerrarModalCrearProducto = () => {
    setModalCrearProducto(false);
    setFormularioProducto(formularioProductoInicial);
  };

  const actualizarCampoProducto = <K extends keyof FormularioProducto>(
    campo: K,
    valor: FormularioProducto[K]
  ) => {
    setFormularioProducto((formularioActual) => ({
      ...formularioActual,
      [campo]: valor,
    }));
  };

  const guardarNuevoProducto = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const cantidad = Number(formularioProducto.cantidad);

    if (!formularioProducto.codigo.trim()) {
      mostrarMensaje("error", "El código del bien es obligatorio.");
      return;
    }

    if (!formularioProducto.codigoUleam.trim()) {
      mostrarMensaje("error", "El código ULEAM es obligatorio.");
      return;
    }

    if (formularioProducto.descripcion.trim().length < 3) {
      mostrarMensaje("error", "La descripción debe tener al menos 3 caracteres.");
      return;
    }

    if (!formularioProducto.categoria) {
      mostrarMensaje("error", "Selecciona una categoría.");
      return;
    }

    if (
      formularioProducto.tipoProducto === "no_consumible" &&
      !formularioProducto.empresa
    ) {
      mostrarMensaje("error", "Selecciona BLD o BCA para el bien no consumible.");
      return;
    }


    if (formularioProducto.tipoProducto === "no_consumible" && cantidad !== 1) {
      mostrarMensaje("error", "Un bien no consumible se registra con una sola unidad.");
      return;
    }
    if (!cantidadValida(cantidad, permiteDecimales(formularioProducto.unidad))) {
      mostrarMensaje("error", "La cantidad debe ser válida.");
      return;
    }


    const agregado = await agregarProducto({
      codigo: formularioProducto.codigo.trim(),
      descripcion: formularioProducto.descripcion.trim(),
      cantidad,
      tipoProducto: formularioProducto.tipoProducto,
      empresa:
        formularioProducto.tipoProducto === "no_consumible"
          ? (formularioProducto.empresa as EmpresaBien)
          : undefined,
      serie: formularioProducto.serie.trim() || "S/N",
      modelo: formularioProducto.modelo.trim() || "No especificado",
      marca: formularioProducto.marca.trim() || "No especificada",
      material: formularioProducto.material.trim() || "No especificado",
      color: formularioProducto.color.trim() || "No especificado",
      dimensiones: formularioProducto.dimensiones.trim() || "No especificadas",
      estadoBien: formularioProducto.estadoBien,
      ubicacion: "Inventario General",
      custodioActual: "Administrador General",
      procedencia: formularioProducto.procedencia.trim() || "Registro manual",
      codigoUleam: formularioProducto.codigoUleam.trim(),
      categoria: formularioProducto.categoria,
      unidad: formularioProducto.unidad,
      observacion: formularioProducto.observacion.trim(),
      estado: "activo",
    });

    if (!agregado.ok) {
      mostrarMensaje(
        "error",
        agregado.mensaje || "No se pudo agregar el bien. Revisa los datos ingresados."
      );
      return;
    }

    cerrarModalCrearProducto();
    mostrarMensaje("exito", "Bien agregado correctamente.");
  };

  const abrirModalEditar = (producto: Producto) => {
    setProductoEditar(producto);

    setFormularioProducto({
      codigo: producto.codigo,
      descripcion: producto.descripcion,
      cantidad: String(producto.cantidad),
      unidad: producto.unidad,
      tipoProducto: producto.tipoProducto,
      empresa:
        producto.tipoProducto === "no_consumible"
          ? producto.empresa || "BLD"
          : "",
      serie: producto.serie,
      modelo: producto.modelo,
      marca: producto.marca,
      material: producto.material,
      color: producto.color,
      dimensiones: producto.dimensiones,
      estadoBien: producto.estadoBien,
      custodioActual: obtenerCustodioAutomatico(producto.ubicacion),
      procedencia: producto.procedencia,
      codigoUleam: producto.codigoUleam,
      categoria: producto.categoria,
      observacion: producto.observacion || "",
    });
  };

  const cerrarModalEditar = () => {
    setConfirmandoEdicion(false);
    setProductoEditar(null);
    setFormularioProducto(formularioProductoInicial);
  };

  const guardarEdicionProducto = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!productoEditar) return;

    if (!formularioProducto.codigo.trim()) {
      mostrarMensaje("error", "El código del bien es obligatorio.");
      return;
    }

    if (!formularioProducto.codigoUleam.trim()) {
      mostrarMensaje("error", "El código ULEAM es obligatorio.");
      return;
    }

    if (formularioProducto.descripcion.trim().length < 3) {
      mostrarMensaje("error", "La descripción debe tener al menos 3 caracteres.");
      return;
    }

    if (!formularioProducto.categoria) {
      mostrarMensaje("error", "Selecciona una categoría.");
      return;
    }

    if (
      formularioProducto.tipoProducto === "no_consumible" &&
      !formularioProducto.empresa
    ) {
      mostrarMensaje("error", "Selecciona BLD o BCA para el bien no consumible.");
      return;
    }



    setCodigoAdmin("");
    setErrorCodigoAdmin("");
    setConfirmandoEdicion(true);
  };

  const confirmarGuardarEdicion = async () => {
    if (!productoEditar || guardandoEdicionRef.current) return;
    guardandoEdicionRef.current = true;
    try {
      const editado = await editarProducto(productoEditar.id, {
        codigo: formularioProducto.codigo.trim(),
        descripcion: formularioProducto.descripcion.trim(),
        cantidad: productoEditar.cantidad,
        tipoProducto: formularioProducto.tipoProducto,
        empresa:
          formularioProducto.tipoProducto === "no_consumible"
            ? (formularioProducto.empresa as EmpresaBien)
            : undefined,
        serie: formularioProducto.serie.trim() || "S/N",
        modelo: formularioProducto.modelo.trim() || "No especificado",
        marca: formularioProducto.marca.trim() || "No especificada",
        material: formularioProducto.material.trim() || "No especificado",
        color: formularioProducto.color.trim() || "No especificado",
        dimensiones:
          formularioProducto.dimensiones.trim() || "No especificadas",
        estadoBien: formularioProducto.estadoBien,
        ubicacion: productoEditar.ubicacion,
        custodioActual: obtenerCustodioAutomatico(productoEditar.ubicacion),
        procedencia: formularioProducto.procedencia.trim() || "No especificada",
        codigoUleam: formularioProducto.codigoUleam.trim(),
        categoria: formularioProducto.categoria,
        unidad: formularioProducto.unidad,
        observacion: formularioProducto.observacion.trim(),
        estado: productoEditar.estado,
      }, { sinAjusteCantidad: true, codigoAdministradorGeneral: codigoAdmin.trim() });

      if (!editado.ok) {
        setErrorCodigoAdmin(editado.mensaje || "No se pudo actualizar el bien. Revisa los datos ingresados.");
        return;
      }

      setConfirmandoEdicion(false);
      cerrarModalEditar();
      mostrarMensaje("exito", "Bien actualizado correctamente.");
    } catch {
      mostrarMensaje("error", "No se pudo actualizar el bien. Inténtalo nuevamente.");
    } finally {
      guardandoEdicionRef.current = false;
    }
  };

  const abrirModalDistribuir = (producto: Producto) => {
    if (producto.prestamoActivo) {
      mostrarMensaje("error", "El bien está en préstamo. Registra su devolución completa antes de volver a asignarlo.");
      return;
    }
    const cantidadInicial = "1";

    setProductoDistribuir(producto);

    const destinoInicial = bodegasDestino[0]?.nombre || "";

    setFormularioDistribucion({
      ...formularioDistribucionInicial,
      cantidad: cantidadInicial,
      destino: destinoInicial,
      destinosMultiples: [],
      observacion: "",
    });
  };

  const prestamoEnCurso = useRef(false);
  const [guardandoPrestamo, setGuardandoPrestamo] = useState(false);

  const cerrarModalDistribuir = () => {
    if (prestamoEnCurso.current) return;
    setProductoDistribuir(null);
    setFormularioDistribucion(formularioDistribucionInicial);
  };

  const esBodegaGastronomia = (nombreBodega: string) => {
    return nombreBodega === "Gastronomía Tasty" || nombreBodega === "Gastronomía";
  };

  const esSucursalTasty = (nombreBodega: string) => {
    return sucursalesTasty.includes(nombreBodega);
  };

  const obtenerDestinosSeleccionados = (formulario = formularioDistribucion) => {
    return Array.from(
      new Set(
        [formulario.destino, ...formulario.destinosMultiples].filter(Boolean)
      )
    );
  };

  const obtenerDestinosReales = (destinos: string[]) => {
    return Array.from(new Set(destinos.filter(Boolean)));
  };

  const obtenerBodegasDisponiblesParaAgregar = (
    formulario = formularioDistribucion,
    destinoActual = ""
  ) => {
    const destinosSeleccionados = obtenerDestinosSeleccionados(formulario);
    const tieneGastronomia = destinosSeleccionados.some(esBodegaGastronomia);
    const tieneSucursalTasty = destinosSeleccionados.some(esSucursalTasty);

    return bodegasDestino.filter((bodega) => {
      const esDestinoActual = bodega.nombre === destinoActual;

      if (!esDestinoActual && destinosSeleccionados.includes(bodega.nombre)) {
        return false;
      }

      if (!esDestinoActual && tieneGastronomia && esSucursalTasty(bodega.nombre)) {
        return false;
      }

      if (!esDestinoActual && tieneSucursalTasty && esBodegaGastronomia(bodega.nombre)) {
        return false;
      }

      return true;
    });
  };

  const actualizarCampoDistribucion = (
    campo: keyof Omit<FormularioDistribucion, "destinosMultiples">,
    valor: string
  ) => {
    setFormularioDistribucion((formularioActual) => {
      const formularioActualizado: FormularioDistribucion = {
        ...formularioActual,
        [campo]: valor,
      };

      if (campo === "cantidad") {
        const cantidad = Number(valor);

        if (Number.isNaN(cantidad) || cantidad < (permiteDecimales(productoDistribuir?.unidad) ? 0.002 : 2)) {
          formularioActualizado.destinosMultiples = [];
        }
      }

      if (campo === "destino") {
        let destinosFiltrados = formularioActual.destinosMultiples.filter(
          (destinoActual) => destinoActual !== valor
        );

        if (esBodegaGastronomia(valor)) {
          destinosFiltrados = destinosFiltrados.filter(
            (destinoActual) => !esSucursalTasty(destinoActual)
          );
        }

        if (esSucursalTasty(valor)) {
          destinosFiltrados = destinosFiltrados.filter(
            (destinoActual) => !esBodegaGastronomia(destinoActual)
          );
        }

        formularioActualizado.destinosMultiples = destinosFiltrados;
      }

      return formularioActualizado;
    });
  };

  const agregarDestinoMultiple = () => {
    if (!productoDistribuir) {
      return;
    }

    const cantidad = Number(formularioDistribucion.cantidad);

    if (Number.isNaN(cantidad) || cantidad < (permiteDecimales(productoDistribuir?.unidad) ? 0.002 : 2)) {
      mostrarMensaje(
        "error",
        "La cantidad debe permitir repartir una parte válida a cada bodega."
      );
      return;
    }

    if (formularioDistribucion.destinosMultiples.includes("")) {
      mostrarMensaje("error", "Selecciona primero la bodega adicional que acabas de agregar.");
      return;
    }

    if (obtenerBodegasDisponiblesParaAgregar().length === 0) {
      mostrarMensaje("error", "No hay más bodegas disponibles para agregar.");
      return;
    }

    // No seleccionar automáticamente otra bodega: debe escogerla el Administrador.
    setFormularioDistribucion((actual) => ({
      ...actual,
      destinosMultiples: [...actual.destinosMultiples, ""],
    }));
  };

  const actualizarDestinoMultiple = (indice: number, destino: string) => {
    setFormularioDistribucion((formularioActual) => ({
      ...formularioActual,
      destinosMultiples: formularioActual.destinosMultiples.map(
        (destinoActual, indiceActual) =>
          indiceActual === indice ? destino : destinoActual
      ),
    }));
  };

  const quitarDestinoMultiple = (indice: number) => {
    setFormularioDistribucion((formularioActual) => ({
      ...formularioActual,
      destinosMultiples: formularioActual.destinosMultiples.filter(
        (_, indiceActual) => indiceActual !== indice
      ),
    }));
  };

  const validarSupervisorDestino = (nombreBodega: string) => {
    const supervisores = obtenerSupervisoresBodega(usuarios, nombreBodega);

    if (supervisores.length > 0) {
      return true;
    }

    mostrarMensaje(
      "error",
      `No hay un Supervisor activo asignado a ${limpiarNombreBodega(nombreBodega)}. Asigna o activa un Supervisor antes de enviar productos a esta bodega.`
    );

    return false;
  };

  const guardarDistribucion = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!productoDistribuir) return;

    const cantidad = Number(formularioDistribucion.cantidad);

    if (!cantidadValida(cantidad, permiteDecimales(productoDistribuir.unidad)) || cantidad <= 0) {
      mostrarMensaje("error", "Ingresa una cantidad válida.");
      return;
    }

    if (cantidad > productoDistribuir.cantidad) {
      const textoDisponible = `${productoDistribuir.cantidad} disponibles`;

      mostrarMensaje(
        "error",
        `La cantidad ingresada supera el stock disponible. Solo hay ${textoDisponible}.`
      );
      return;
    }

    if (formularioDistribucion.modalidad === "prestamo") {
      if (prestamoEnCurso.current) return;
      const bodega = bodegasDestino.find(({ nombre, tipo }) => nombre === formularioDistribucion.destino && tipo === "principal");
      if (!bodega || !formularioDistribucion.fechaPrevista || !Number.isInteger(cantidad)) {
        mostrarMensaje("error", "Selecciona un área y una fecha de devolución e ingresa una cantidad entera.");
        return;
      }
      prestamoEnCurso.current = true;
      setGuardandoPrestamo(true);
      try {
        const prestamo = await crearPrestamoApi({
          productoId: String(productoDistribuir.id), bodegaId: String(bodega.id), cantidad,
          fechaPrevista: formularioDistribucion.fechaPrevista, observacion: formularioDistribucion.observacion,
        });
        setProductoDistribuir(null);
        setFormularioDistribucion(formularioDistribucionInicial);
        mostrarMensaje("exito", `Se registró el préstamo ${referenciaPrestamo(prestamo.numero)}.`);
        await recargarDatosInventario().catch(() => undefined);
      } catch (fallo) {
        mostrarMensaje("error", fallo instanceof Error ? fallo.message : "No se pudo registrar el préstamo.");
      } finally {
        prestamoEnCurso.current = false;
        setGuardandoPrestamo(false);
      }
      return;
    }

    if (productoDistribuir.tipoProducto === "consumible") {
      if (formularioDistribucion.destinosMultiples.some((destino) => !destino)) {
        mostrarMensaje("error", "Selecciona una bodega para cada destino adicional o quita el que no usarás.");
        return;
      }
      const destinosSeleccionados = obtenerDestinosSeleccionados();
      const destinosAutomaticos = obtenerDestinosReales(destinosSeleccionados);

      if (!formularioDistribucion.destino) {
        mostrarMensaje("error", "Selecciona una bodega destino.");
        return;
      }

      const destinoSinSupervisor = destinosAutomaticos.find(
        (destino) => obtenerSupervisoresBodega(usuarios, destino).length === 0
      );

      if (destinoSinSupervisor) {
        validarSupervisorDestino(destinoSinSupervisor);
        return;
      }

      if (destinosAutomaticos.length > 1) {
        if (cantidad < destinosAutomaticos.length * (permiteDecimales(productoDistribuir.unidad) ? 0.001 : 1)) {
          mostrarMensaje(
            "error",
            `La cantidad debe alcanzar para los ${destinosAutomaticos.length} destinos seleccionados.`
          );
          return;
        }

        if (!cantidadValida(cantidad / destinosAutomaticos.length, permiteDecimales(productoDistribuir.unidad))) {
          mostrarMensaje(
            "error",
            `La cantidad debe dividirse exactamente entre ${destinosAutomaticos.length} destinos.`
          );
          return;
        }

        const datosDistribucionAutomatica = {
          productoId: productoDistribuir.id,
          cantidadTotal: cantidad,
          destinos: destinosAutomaticos,
          usuario: "Administrador General",
          observacion: formularioDistribucion.observacion,
        };

        const resultado = await distribuirAutomaticamenteConsumible(
          datosDistribucionAutomatica
        );

        if (!resultado) {
          mostrarMensaje(
            "error",
            "No se pudo distribuir. Revisa que exista stock suficiente."
          );
          return;
        }

        cerrarModalDistribuir();
        mostrarMensaje(
          "exito",
          "Producto asignado al stock de los Supervisores seleccionados."
        );
        return;
      }
    }

    if (!validarSupervisorDestino(formularioDistribucion.destino)) {
      return;
    }

    const datosDistribucion = {
      productoId: productoDistribuir.id,
      cantidad,
      destino: formularioDistribucion.destino,
      usuario: "Administrador General",
      observacion: formularioDistribucion.observacion,
    };

    const resultado = await distribuirProducto(datosDistribucion);

    if (!resultado) {
      mostrarMensaje(
        "error",
        "No se pudo asignar el producto. Revisa la cantidad disponible o el estado del producto."
      );
      return;
    }

    cerrarModalDistribuir();

    mostrarMensaje(
      "exito",
      productoDistribuir.tipoProducto === "consumible"
        ? "Producto enviado al stock del Supervisor correctamente."
        : "Bien asignado o reasignado correctamente."
    );
  };

  const puedeAsignarse = (producto: Producto) => Boolean(producto.prestamoActivo) || (producto.estado === "activo" && producto.cantidad > 0);

  const abrirModalEntrada = (producto: Producto) => {
    setProductoEntrada(producto);
    setCantidadEntrada("1");
  };

  const cerrarModalEntrada = () => {
    if (guardandoEntradaRef.current) return;
    setProductoEntrada(null);
    setCantidadEntrada("1");
    setPendienteConfirmarEntrada(false);
  };

  const solicitarConfirmacionEntrada = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const cantidad = Number(cantidadEntrada);
    if (!cantidadValida(cantidad, permiteDecimales(productoEntrada?.unidad)) || cantidad <= 0) {
      mostrarMensaje("error", "Ingresa una cantidad válida mayor que cero para esta unidad.");
      return;
    }
    setPendienteConfirmarEntrada(true);
  };

  const confirmarEntrada = async () => {
    if (!productoEntrada || guardandoEntradaRef.current) return;
    const cantidad = Number(cantidadEntrada);
    if (!cantidadValida(cantidad, permiteDecimales(productoEntrada?.unidad)) || cantidad <= 0) {
      mostrarMensaje("error", "Ingresa una cantidad válida mayor que cero para esta unidad.");
      return;
    }
    const inventarioGeneral = bodegasSistema.find(
      (bodega) => bodega.tipo === "inventario_general" && bodega.estado === "activa",
    );
    if (!inventarioGeneral) {
      mostrarMensaje("error", "No se encontró el Inventario General. Actualiza la página e inténtalo nuevamente.");
      return;
    }
    guardandoEntradaRef.current = true;
    setGuardandoEntrada(true);
    try {
      await registrarEntradaInventarioGeneralApi({
        productoId: String(productoEntrada.id),
        bodegaDestinoId: String(inventarioGeneral.id),
        cantidad,
        observacion: `Ingreso adicional de ${cantidad} ${abreviarUnidad(productoEntrada.unidad)} del bien ${productoEntrada.descripcion}.`,
      });
      setProductoEntrada(null);
      setCantidadEntrada("1");
      setPendienteConfirmarEntrada(false);
      await recargarDatosInventario().catch(() => undefined);
      mostrarMensaje("exito", "Entrada registrada correctamente. El movimiento quedó guardado.");
    } catch (error) {
      const respuesta = axios.isAxiosError(error) ? error.response?.data?.message : undefined;
      const mensaje = Array.isArray(respuesta) ? respuesta.join(" ") : respuesta;
      mostrarMensaje("error", typeof mensaje === "string" && mensaje.trim()
        ? mensaje : "No se pudo registrar la entrada. Comprueba la conexión y vuelve a intentarlo.");
    } finally {
      guardandoEntradaRef.current = false;
      setGuardandoEntrada(false);
    }
  };

  const confirmarVisibilidad = async () => {
    if (!productoCambiarEstado || guardandoVisibilidadRef.current) return;
    const estado = productoCambiarEstado.estado === "activo" ? "inactivo" : "activo";
    guardandoVisibilidadRef.current = true;
    setGuardandoVisibilidad(true);

    try {
      const resultado = await cambiarEstadoProducto(productoCambiarEstado.id, estado);
      if (!resultado.ok) {
        mostrarMensaje("error", resultado.mensaje || "No se pudo cambiar la visibilidad del bien.");
        return;
      }
      setProductoCambiarEstado(null);
      mostrarMensaje("exito", resultado.mensaje || (estado === "activo" ? "Bien activado." : "Bien ocultado."));
    } finally {
      guardandoVisibilidadRef.current = false;
      setGuardandoVisibilidad(false);
    }
  };

  const confirmarBajaProducto = async () => {
    if (!productoBaja?.bodegaId) return;

    const datosBaja = {
      id: productoBaja.id,
      cantidad: Number(cantidadBaja),
      bodegaId: productoBaja.bodegaId,
      codigoAdministradorGeneral: codigoAdmin.trim(),
      observacion:
        observacionBaja.trim() ||
        "Producto dado de baja desde Inventario General.",
    };

    const productoEliminado = await eliminarProducto(datosBaja);

    if (!productoEliminado.ok) {
      setErrorCodigoAdmin(productoEliminado.mensaje || "No se pudo dar de baja el bien.");
      return;
    }

    setConfirmandoBaja(false);
    setProductoBaja(null);
    setObservacionBaja("");
    mostrarMensaje("exito", "Baja registrada correctamente. Consulta el detalle en Movimientos.");
  };

  return (
    <div className="pagina-admin pagina-inventario-fija">
      <div className="encabezado-inventario-personalizado">
        <div>
          <h1>Inventario General</h1>
          <p>Registro general de todos los bienes institucionales.</p>
        </div>

        <div className="encabezado-acciones encabezado-acciones-inventario">
          <AccionesNotificaciones alActualizar={recargarDatosInventario} />
          <button
            className="boton-principal inventario-boton-agregar"
            type="button"
            onClick={abrirModalCrearProducto}
          >
            <Plus size={18} />
            Agregar bien
          </button>
        </div>
      </div>

      {mensajeSistema && (
        <div
          className={`toast-sistema-epuleam ${mensajeSistema.tipo === "exito" ? "toast-sistema-epuleam--exito" : "toast-sistema-epuleam--error"}`}
        >
          {mensajeSistema.texto}
        </div>
      )}

      <section className="seccion-dashboard seccion-inventario-fija">
        <div
          className="buscador-tabla barra-filtros-inventario"
          style={{ alignItems: "center" }}
        >
          <div className="inventario-filtros-busqueda">
          <div className="buscador-input-contenedor">
            <Search size={18} />
            <input
              type="text"
              placeholder="Buscar bien..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>

          <button
            type="button"
            className="boton-filtro-icono-epuleam"
            onClick={() =>
              setOrdenInventario((ordenActual) =>
                ordenActual === "asc" ? "desc" : "asc"
              )
            }
            title={
              ordenInventario === "asc"
                ? "Orden ascendente"
                : "Orden descendente"
            }
          >
            {ordenInventario === "asc" ? (
              <ArrowDownAZ size={19} />
            ) : (
              <ArrowUpAZ size={19} />
            )}
          </button>

          <button
            type="button"
            className="boton-filtro-icono-epuleam"
            onClick={limpiarFiltros}
            disabled={!filtrosActivos}
            title="Limpiar filtros"
          >
            <Paintbrush size={18} />
          </button>
          </div>

          <CampoDesplegable
            valor={categoriaFiltro}
            ariaLabel="Filtrar por categoría"
            className="filtro-categoria"
            onChange={setCategoriaFiltro}
            opciones={[
              { valor: "todas", texto: "Todas las categorías" },
              ...categoriasActivas.map((categoria) => ({
                valor: categoria.nombre,
                texto: categoria.nombre,
              })),
            ]}
          />

          <CampoDesplegable
            valor={estadoFiltro}
            ariaLabel="Filtrar por estado"
            className="filtro-estado"
            onChange={(valor) => setEstadoFiltro(valor as FiltroEstadoBien)}
            opciones={[
              { valor: "todos", texto: "Todo estado" },
              { valor: "bueno", texto: "Bueno" },
              { valor: "regular", texto: "Medio" },
              { valor: "malo", texto: "Malo" },
            ]}
          />

          <CampoDesplegable
            valor={tipoFiltro}
            ariaLabel="Filtrar por tipo"
            className="filtro-tipo"
            onChange={(valor) => setTipoFiltro(valor as FiltroTipo)}
            opciones={[
              { valor: "todos", texto: "Todo tipo" },
              { valor: "consumible", texto: "Consumible" },
              { valor: "no_consumible", texto: "No consumible" },
            ]}
          />

          <CampoDesplegable
            valor={bodegaFiltro}
            ariaLabel="Filtrar por bodega"
            className="filtro-bodega"
            onChange={setBodegaFiltro}
            opciones={[
              { valor: "todas", texto: "Todas las bodegas" },
              ...bodegasFiltroDisponibles.map((bodega) => ({
                valor: bodega,
                texto: bodega,
              })),
            ]}
          />

          <CampoDesplegable
            valor={visibilidadFiltro}
            ariaLabel="Filtrar por visibilidad"
            className="filtro-visibilidad"
            onChange={(valor) => setVisibilidadFiltro(valor as FiltroVisibilidad)}
            opciones={[
              { valor: "todos", texto: "Toda visibilidad" },
              { valor: "activos", texto: "Activos" },
              { valor: "inactivos", texto: "Ocultos" },
              { valor: "stock_bajo", texto: "Stock bajo" },
            ]}
          />


        </div>

        <div className="tabla-inventario-scroll">
          <TablaInventarioGeneral bienes={itemsFiltrados} mostrarCantidad={true} obtenerBodega={obtenerBodegaAsignada}
            acciones={(item) => (
                      <div className="acciones-tabla">
                        <button
                          className="boton-icono-tabla"
                          type="button"
                          title="Ver información"
                          onClick={() => setProductoDetalle(item)}
                          style={{ fontWeight: 800 }}
                        >
                          !
                        </button>

                        <button
                          className="boton-icono-tabla"
                          type="button"
                          title="Editar información"
                          disabled={!item.productoOriginal}
                          onClick={() =>
                            item.productoOriginal &&
                            abrirModalEditar(item.productoOriginal)
                          }
                        >
                          <Edit size={17} />
                        </button>

                        <button
                          className="boton-icono-tabla"
                          type="button"
                          title="Asignar producto"
                          disabled={
                            !item.productoOriginal ||
                            !puedeAsignarse(item.productoOriginal)
                          }
                          onClick={() =>
                            item.productoOriginal &&
                            abrirModalDistribuir(item.productoOriginal)
                          }
                        >
                          <Send size={17} />
                        </button>

                        <button
                          className="boton-icono-tabla"
                          type="button"
                          title="Registrar entrada de unidades"
                          aria-label={`Agregar unidades al bien ${item.descripcion}`}
                          disabled={!item.productoOriginal || item.productoOriginal.estado === "inactivo"}
                          onClick={() => item.productoOriginal && abrirModalEntrada(item.productoOriginal)}
                        >
                          <Plus size={18} aria-hidden="true" />
                        </button>

                        <button
                          className="boton-icono-tabla"
                          type="button"
                          title={item.estado === "inactivo" ? "Activar bien" : "Ocultar bien"}
                          aria-label={`${item.estado === "inactivo" ? "Activar" : "Ocultar"} ${item.descripcion}`}
                          disabled={!item.productoOriginal}
                          onClick={() => item.productoOriginal && setProductoCambiarEstado(item.productoOriginal)}
                        >
                          {item.estado === "inactivo" ? <Eye size={17} aria-hidden="true" /> : <EyeOff size={17} aria-hidden="true" />}
                        </button>

                        <button
                          className="boton-icono-tabla boton-icono-peligro"
                          type="button"
                          title={item.productoOriginal?.prestamoActivo ? "Devuelve el bien antes de darlo de baja" : "Dar de baja"}
                          disabled={!item.productoOriginal?.bodegaId || Boolean(item.productoOriginal.prestamoActivo) || item.cantidad < 1}
                          onClick={() => {
                            setCantidadBaja("1");
                            if (item.productoOriginal) setProductoBaja(item.productoOriginal);
                          }}
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
            )} />
        </div>
      </section>

      {productoDetalle && (
        <div className="modal-fondo">
          <div className="modal-contenedor modal-detalle-producto inventario-detalle-modal">
            <div className="modal-header">
              <div><h2>Información del bien</h2></div>
              <div className="inventario-detalle-cabecera-acciones">
                <span className={`badge-bien badge-bien-${productoDetalle.estadoBien}`}>
                  {obtenerNombreEstado(productoDetalle.estadoBien)}
                </span>
                <button className="modal-cerrar" type="button" aria-label="Cerrar información del bien"
                  onClick={() => setProductoDetalle(null)}><X size={20} /></button>
              </div>
            </div>
            <div className="inventario-detalle-contenido">
              <div className="detalle-producto-resumen inventario-detalle-resumen">
                <div>
                  <p>Código: <strong>{productoDetalle.codigo}</strong></p>
                  <h3>{productoDetalle.descripcion}</h3>
                </div>
              </div>
              <div className="inventario-detalle-paneles">
                <section className="inventario-detalle-panel">
                  <h3>Datos del bien</h3>
                  <div className="inventario-detalle-campos">
                    {[
                      { campo: "Código ULEAM", valor: productoDetalle.codigoUleam },
                      { campo: "Categoría", valor: productoDetalle.categoria },
                      { campo: "Tipo", valor: obtenerNombreTipo(productoDetalle.tipoProducto) },
                      { campo: "Visibilidad", valor: productoDetalle.estado === "inactivo" ? "Oculto" : "Activo" },
                      { campo: "Atributo", valor: productoDetalle.tipoProducto === "no_consumible" ? productoDetalle.empresa || "No registrado" : "No aplica" },
                      { campo: "Ubicación", valor: obtenerBodegaAsignada(productoDetalle) },
                      { campo: "Custodio actual", valor: productoDetalle.custodioActual },
                      { campo: "Procedencia", valor: productoDetalle.procedencia },
                    ].map(({ campo, valor }) => (
                      <div key={campo} className="detalle-producto-item">
                        <span>{campo}</span><p>{valor || "No especificado"}</p>
                      </div>
                    ))}
                  </div>
                </section>
                <section className="inventario-detalle-panel">
                  <h3>Características y procedencia</h3>
                  <div className="inventario-detalle-campos">
                    {[
                      { campo: "Cantidad", valor: String(productoDetalle.cantidad) },
                      { campo: "Unidad de medida", valor: abreviarUnidad(productoDetalle.unidad) },
                      ...(productoDetalle.tipoProducto === "consumible"
                        ? [{ campo: "Alerta de stock", valor: "Automática por ubicación" }]
                        : []),
                      { campo: "Serie", valor: productoDetalle.serie },
                      { campo: "Marca", valor: productoDetalle.marca },
                      { campo: "Modelo", valor: productoDetalle.modelo },
                      { campo: "Color", valor: productoDetalle.color },
                      { campo: "Material", valor: productoDetalle.material },
                      { campo: "Dimensiones", valor: productoDetalle.dimensiones },
                      { campo: "Fecha de registro", valor: productoDetalle.fechaRegistro },
                    ].map(({ campo, valor }) => (
                      <div key={campo} className="detalle-producto-item">
                        <span>{campo}</span><p>{valor || "No especificado"}</p>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
              <section className="inventario-detalle-panel inventario-detalle-observacion">
                <h3>Observación</h3>
                <p>{productoDetalle.observacion || "Sin observación"}</p>
              </section>
            </div>
          </div>
        </div>
      )}

      {modalCrearProducto && (
        <div className="modal-fondo">
          <div
            className="modal-contenedor modal-grande modal-producto-compacto"
            style={{ maxWidth: 1320 }}
          >
            <div className="modal-header">
              <div>
                <h2>Agregar bien</h2>
                <p>Registra el bien según los datos del acta institucional.</p>
              </div>


            </div>

            <form className="formulario-modal" onSubmit={guardarNuevoProducto}>
              <div className="formulario-producto-secciones inventario-formulario-columnas">
                <section className="grupo-formulario-producto inventario-formulario-panel">
                  <div className="grupo-formulario-titulo">
                    <h3>Datos del bien</h3>
                  </div>
                  <div className="inventario-formulario-grid">
                    <div className="campo-formulario">
                      <label>Código <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                      <input
                        required
                        value={formularioProducto.codigo}
                        onChange={(e) =>
                          actualizarCampoProducto("codigo", e.target.value)
                        }
                        placeholder="Ej: LIM-001"
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Código ULEAM <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                      <input
                        required
                        value={formularioProducto.codigoUleam}
                        onChange={(e) =>
                          actualizarCampoProducto("codigoUleam", e.target.value)
                        }
                        placeholder="Código institucional"
                      />
                    </div>

                    <div className="campo-formulario campo-producto-descripcion">
                      <label>Bien / descripción <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                      <input
                        required
                        value={formularioProducto.descripcion}
                        onChange={(e) =>
                          actualizarCampoProducto("descripcion", e.target.value)
                        }
                        placeholder="Ej: Silla ergonómica color negro"
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Categoría <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                      <CampoDesplegable mostrarIconoFiltro={false}
                        valor={formularioProducto.categoria}
                        ariaLabel="Seleccionar categoría"
                        onChange={(valor) => actualizarCampoProducto("categoria", valor)}
                        opciones={[
                          { valor: "", texto: "Selecciona una categoría" },
                          ...categoriasActivas.map((categoria) => ({
                            valor: categoria.nombre,
                            texto: categoria.nombre,
                          })),
                        ]}
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Tipo <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                      <CampoDesplegable mostrarIconoFiltro={false}
                        valor={formularioProducto.tipoProducto}
                        ariaLabel="Seleccionar tipo de bien"
                        onChange={(valor) => {
                          const tipoProducto = valor as TipoProducto;
                          setFormularioProducto((formularioActual) => ({
                            ...formularioActual,
                            tipoProducto,
                            cantidad: tipoProducto === "no_consumible" ? "1" : formularioActual.cantidad,
                            empresa:
                              tipoProducto === "consumible"
                                ? ""
                                : formularioActual.empresa || "BLD",
                          }));
                        }}
                        opciones={[
                          { valor: "consumible", texto: "Consumible" },
                          { valor: "no_consumible", texto: "No consumible" },
                        ]}
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Atributo <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                      <CampoDesplegable
                        mostrarIconoFiltro={false}
                        valor={formularioProducto.empresa}
                        ariaLabel="Seleccionar atributo del bien"
                        deshabilitado={formularioProducto.tipoProducto === "consumible"}
                        onChange={(valor) =>
                          actualizarCampoProducto("empresa", valor as EmpresaBien | "")
                        }
                        opciones={
                          formularioProducto.tipoProducto === "consumible"
                            ? [{ valor: "", texto: "No aplica" }]
                            : [
                                { valor: "BLD", texto: "BLD" },
                                { valor: "BCA", texto: "BCA" },
                              ]
                        }
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Estado <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                      <CampoDesplegable mostrarIconoFiltro={false}
                        valor={formularioProducto.estadoBien}
                        ariaLabel="Seleccionar estado"
                        onChange={(valor) =>
                          actualizarCampoProducto("estadoBien", valor as EstadoBien)
                        }
                        opciones={[
                          { valor: "bueno", texto: "Bueno" },
                          { valor: "regular", texto: "Medio" },
                          { valor: "malo", texto: "Malo" },
                        ]}
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Ubicación</label>
                      <input value="General" disabled />
                    </div>
                  </div>
                </section>

                <section className="grupo-formulario-producto inventario-formulario-panel">
                  <div className="grupo-formulario-titulo">
                    <h3>Características y procedencia</h3>
                  </div>
                  <div className="inventario-formulario-grid">
                    <div className="campo-formulario">
                      <label>Cantidad <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                      <CampoCantidad
                        required
                        min="0"
                        decimales={permiteDecimales(formularioProducto.unidad)}

                        aria-label="Cantidad del bien"
                        readOnly={formularioProducto.tipoProducto === "no_consumible"}
                        value={formularioProducto.cantidad}
                        alCambiar={(valor) => actualizarCampoProducto("cantidad", valor)
                        }
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Unidad de medida <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                      <CampoDesplegable valor={formularioProducto.unidad} alCambiar={(valor) => actualizarCampoProducto("unidad", valor)} opciones={opcionesUnidad(unidades, formularioProducto.unidad)} mostrarIconoFiltro={false} anchoMinimo={0} ariaLabel="Unidad de medida" />
                    </div>
                    <div className="campo-formulario">
                      <label>Serie</label>
                      <input
                        value={formularioProducto.serie}
                        onChange={(e) =>
                          actualizarCampoProducto("serie", e.target.value)
                        }
                        placeholder="S/N"
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Marca</label>
                      <input
                        value={formularioProducto.marca}
                        onChange={(e) =>
                          actualizarCampoProducto("marca", e.target.value)
                        }
                        placeholder="No especificada"
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Modelo</label>
                      <input
                        value={formularioProducto.modelo}
                        onChange={(e) =>
                          actualizarCampoProducto("modelo", e.target.value)
                        }
                        placeholder="No especificado"
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Color</label>
                      <input
                        value={formularioProducto.color}
                        onChange={(e) =>
                          actualizarCampoProducto("color", e.target.value)
                        }
                        placeholder="No especificado"
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Material</label>
                      <input
                        value={formularioProducto.material}
                        onChange={(e) =>
                          actualizarCampoProducto("material", e.target.value)
                        }
                        placeholder="No especificado"
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Dimensiones</label>
                      <input
                        value={formularioProducto.dimensiones}
                        onChange={(e) =>
                          actualizarCampoProducto("dimensiones", e.target.value)
                        }
                        placeholder="No especificadas"
                      />
                    </div>

                    <div className="campo-formulario campo-producto-procedencia">
                      <label>Procedencia</label>
                      <input
                        value={formularioProducto.procedencia}
                        onChange={(e) =>
                          actualizarCampoProducto("procedencia", e.target.value)
                        }
                        placeholder="Ej: Compra institucional"
                      />
                    </div>
                  </div>
                </section>

                <section className="grupo-formulario-producto inventario-formulario-observacion">
                  <div className="campo-formulario campo-producto-observacion">
                    <label>Observación</label>
                    <textarea
                      value={formularioProducto.observacion}
                      onChange={(e) =>
                        actualizarCampoProducto("observacion", e.target.value)
                      }
                      placeholder="Detalle adicional"
                    />
                  </div>
                </section>
              </div>

              <div className="modal-acciones">
                <button
                  className="boton-secundario"
                  type="button"
                  onClick={cerrarModalCrearProducto}
                >
                  Cancelar
                </button>

                <button className="boton-principal" type="submit">
                  Guardar producto
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {productoEditar && (
        <div className="modal-fondo">
          <div
            className="modal-contenedor modal-grande modal-producto-compacto"
            style={{ maxWidth: 1320 }}
          >
            <div className="modal-header">
              <div>
                <h2>Editar información</h2>
                <p>Actualiza los datos del bien. Para aumentar las existencias, utiliza la acción + del inventario.</p>
              </div>

              <button
                className="modal-cerrar"
                type="button"
                onClick={cerrarModalEditar}
              >
                <X size={20} />
              </button>
            </div>

            <form className="formulario-modal" onSubmit={guardarEdicionProducto}>
              <div className="formulario-producto-secciones inventario-formulario-columnas">
                <section className="grupo-formulario-producto inventario-formulario-panel">
                  <div className="grupo-formulario-titulo">
                    <h3>Datos del bien</h3>
                  </div>
                  <div className="inventario-formulario-grid">
                    <div className="campo-formulario">
                      <label>Código <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                      <input
                        required
                        value={formularioProducto.codigo}
                        onChange={(e) =>
                          actualizarCampoProducto("codigo", e.target.value)
                        }
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Código ULEAM <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                      <input
                        required
                        value={formularioProducto.codigoUleam}
                        onChange={(e) =>
                          actualizarCampoProducto("codigoUleam", e.target.value)
                        }
                      />
                    </div>

                    <div className="campo-formulario campo-editar-descripcion inventario-campo-nombre-ancho">
                      <label>Bien / descripción <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                      <input
                        required
                        value={formularioProducto.descripcion}
                        onChange={(e) =>
                          actualizarCampoProducto("descripcion", e.target.value)
                        }
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Categoría <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                      <CampoDesplegable mostrarIconoFiltro={false}
                        valor={formularioProducto.categoria}
                        ariaLabel="Seleccionar categoría"
                        onChange={(valor) => actualizarCampoProducto("categoria", valor)}
                        opciones={[
                          { valor: "", texto: "Selecciona una categoría" },
                          ...categoriasActivas.map((categoria) => ({
                            valor: categoria.nombre,
                            texto: categoria.nombre,
                          })),
                        ]}
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Tipo <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                      <CampoDesplegable mostrarIconoFiltro={false}
                        valor={formularioProducto.tipoProducto}
                        ariaLabel="Seleccionar tipo de bien"
                        onChange={(valor) => {
                          const tipoProducto = valor as TipoProducto;
                          setFormularioProducto((formularioActual) => ({
                            ...formularioActual,
                            tipoProducto,
                            empresa:
                              tipoProducto === "consumible"
                                ? ""
                                : formularioActual.empresa || "BLD",
                          }));
                        }}
                        opciones={[
                          { valor: "consumible", texto: "Consumible" },
                          { valor: "no_consumible", texto: "No consumible" },
                        ]}
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Atributo <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                      <CampoDesplegable
                        mostrarIconoFiltro={false}
                        valor={formularioProducto.empresa}
                        ariaLabel="Seleccionar atributo del bien"
                        deshabilitado={formularioProducto.tipoProducto === "consumible"}
                        onChange={(valor) =>
                          actualizarCampoProducto("empresa", valor as EmpresaBien | "")
                        }
                        opciones={
                          formularioProducto.tipoProducto === "consumible"
                            ? [{ valor: "", texto: "No aplica" }]
                            : [
                                { valor: "BLD", texto: "BLD" },
                                { valor: "BCA", texto: "BCA" },
                              ]
                        }
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Estado de calidad <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                      <CampoDesplegable mostrarIconoFiltro={false}
                        valor={formularioProducto.estadoBien}
                        ariaLabel="Seleccionar estado"
                        onChange={(valor) =>
                          actualizarCampoProducto("estadoBien", valor as EstadoBien)
                        }
                        opciones={[
                          { valor: "bueno", texto: "Bueno" },
                          { valor: "regular", texto: "Medio" },
                          { valor: "malo", texto: "Malo" },
                        ]}
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Ubicación</label>
                      <input
                        value={
                          productoEditar
                            ? obtenerBodegaAsignada(
                                obtenerItemDesdeProducto(productoEditar)
                              )
                            : "Ninguna"
                        }
                        disabled
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Custodio actual</label>
                      <input value={formularioProducto.custodioActual} disabled />
                    </div>
                  </div>
                </section>

                <section className="grupo-formulario-producto inventario-formulario-panel">
                  <div className="grupo-formulario-titulo">
                    <h3>Características y procedencia</h3>
                  </div>
                  <div className="inventario-formulario-grid">
                    <div className="campo-formulario">
                      <label>Unidad de medida <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                      <CampoDesplegable valor={formularioProducto.unidad} alCambiar={(valor) => actualizarCampoProducto("unidad", valor)} opciones={opcionesUnidad(unidades, formularioProducto.unidad)} mostrarIconoFiltro={false} anchoMinimo={0} ariaLabel="Unidad de medida" />
                    </div>
                    <div className="campo-formulario">
                      <label>Serie</label>
                      <input
                        value={formularioProducto.serie}
                        onChange={(e) =>
                          actualizarCampoProducto("serie", e.target.value)
                        }
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Marca</label>
                      <input
                        value={formularioProducto.marca}
                        onChange={(e) =>
                          actualizarCampoProducto("marca", e.target.value)
                        }
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Modelo</label>
                      <input
                        value={formularioProducto.modelo}
                        onChange={(e) =>
                          actualizarCampoProducto("modelo", e.target.value)
                        }
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Color</label>
                      <input
                        value={formularioProducto.color}
                        onChange={(e) =>
                          actualizarCampoProducto("color", e.target.value)
                        }
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Material</label>
                      <input
                        value={formularioProducto.material}
                        onChange={(e) =>
                          actualizarCampoProducto("material", e.target.value)
                        }
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Dimensiones</label>
                      <input
                        value={formularioProducto.dimensiones}
                        onChange={(e) =>
                          actualizarCampoProducto("dimensiones", e.target.value)
                        }
                      />
                    </div>

                    <div className="campo-formulario">
                      <label>Procedencia</label>
                      <input
                        value={formularioProducto.procedencia}
                        onChange={(e) =>
                          actualizarCampoProducto("procedencia", e.target.value)
                        }
                      />
                    </div>
                  </div>
                </section>

                <section className="grupo-formulario-producto inventario-formulario-observacion">
                  <div className="campo-formulario campo-editar-observacion">
                    <label>Observación</label>
                    <textarea
                      value={formularioProducto.observacion}
                      onChange={(e) =>
                        actualizarCampoProducto("observacion", e.target.value)
                      }
                    />
                  </div>
                </section>
              </div>
              <div className="modal-acciones">
                <button
                  className="boton-secundario"
                  type="button"
                  onClick={cerrarModalEditar}
                >
                  Cancelar
                </button>

                <button className="boton-principal" type="submit">
                  Guardar cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {productoEntrada && (
        <div className="modal-fondo inventario-modal-entrada">
          <div className="modal-contenedor" style={{ maxWidth: 540 }}>
            <div className="modal-header">
              <div>
                <h2>Registrar entrada</h2>
                <p>Agrega unidades de un bien existente al Inventario General.</p>
              </div>
              <button type="button" className="modal-cerrar" aria-label="Cerrar entrada" disabled={guardandoEntrada}
                onClick={cerrarModalEntrada}><X size={20} /></button>
            </div>
            <form onSubmit={solicitarConfirmacionEntrada} className="inventario-entrada-formulario">
              <div className="inventario-entrada-resumen">
                <span>Bien</span><strong>{productoEntrada.descripcion}</strong>
                <span>Código</span><strong>{productoEntrada.codigo}</strong>
                <span>Destino</span><strong>Inventario General</strong>
              </div>
              <div className="campo-formulario">
                <label htmlFor="inventario-cantidad-entrada">Cantidad a ingresar <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                <CampoCantidad id="inventario-cantidad-entrada"  required min={permiteDecimales(productoEntrada.unidad) ? "0.001" : "1"} decimales={permiteDecimales(productoEntrada.unidad)}
                  value={cantidadEntrada} aria-label="Cantidad a ingresar" disabled={guardandoEntrada}
                  alCambiar={(valor) => setCantidadEntrada(valor)} />
              </div>
              <div className="modal-acciones inventario-confirmacion-acciones">
                <button type="button" className="boton-secundario" disabled={guardandoEntrada} onClick={cerrarModalEntrada}>Cancelar</button>
                <button type="submit" className="boton-principal" disabled={guardandoEntrada}>
                  {guardandoEntrada ? "Agregando..." : "Agregar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {productoEntrada && pendienteConfirmarEntrada && (
        <div className="modal-fondo inventario-confirmacion-superpuesta">
          <div className="modal-contenedor" role="alertdialog" aria-modal="true" aria-labelledby="titulo-confirmacion-entrada" style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <div>
                <h2 id="titulo-confirmacion-entrada">Agregar existencias</h2>
                <p>¿Seguro que deseas agregar {Number(cantidadEntrada)} de «{productoEntrada.descripcion}»?</p>
              </div>
            </div>
            <div className="inventario-confirmacion-contenido">
              <strong>{productoEntrada.codigo}</strong>
              <span>Se sumarán las unidades al Inventario General y se registrará un movimiento de Entrada.</span>
            </div>
            <div className="modal-acciones inventario-confirmacion-acciones">
              <button type="button" className="boton-secundario" disabled={guardandoEntrada}
                onClick={() => setPendienteConfirmarEntrada(false)}>Cancelar</button>
              <button type="button" className="boton-principal" disabled={guardandoEntrada}
                onClick={() => void confirmarEntrada()}>{guardandoEntrada ? "Agregando..." : "Sí, confirmar"}</button>
            </div>
          </div>
        </div>
      )}

      {productoDistribuir && (
        <div className="modal-fondo">
          <div className="modal-contenedor modal-distribucion-compacto">
            <div className="modal-header">
              <div>
                <h2>Asignar producto</h2>
                <p>{productoDistribuir.tipoProducto === "consumible"
                    ? "Elige una o varias bodegas para distribuir el consumible."
                    : "Elige el destino. Los bienes no consumibles disponibles en Inventario General pueden asignarse como préstamo."}</p>
              </div>

              <button
                className="modal-cerrar"
                type="button"
                onClick={cerrarModalDistribuir}
              >
                <X size={20} />
              </button>
            </div>

            <form
              className="formulario-modal"
              onSubmit={guardarDistribucion}
              noValidate
            >
              <div className="resumen-bien-distribucion-admin">
                <div><span>Bien</span><strong title={productoDistribuir.descripcion}>{Array.from(productoDistribuir.descripcion).length > 20 ? Array.from(productoDistribuir.descripcion).slice(0, 19).join("") + "…" : productoDistribuir.descripcion}</strong></div>
                <div><span>Código</span><strong>{productoDistribuir.codigo}</strong></div>
              </div>
              {productoDistribuir.tipoProducto === "no_consumible" && productoDistribuir.ubicacion === "Inventario General" && (
                <div className="campo-formulario">
                  <label>Modalidad</label>
                  <CampoDesplegable valor={formularioDistribucion.modalidad} ariaLabel="Modalidad de asignación"
                    mostrarIconoFiltro={false}
                    opciones={[{ valor: "transferencia", texto: "Definitiva" }, { valor: "prestamo", texto: "Préstamo" }]}
                    onChange={(valor) => setFormularioDistribucion((actual) => ({
                      ...actual, modalidad: valor === "prestamo" ? "prestamo" : "transferencia",
                    }))} />
                </div>
              )}
              {formularioDistribucion.modalidad === "prestamo" && <div className="campo-formulario">
                <label>Fecha de devolución <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                <SelectorFechaFiltro ariaLabel="Fecha de devolución" fechaMinima={fechaPrestamoLocal(new Date())}
                  valor={formularioDistribucion.fechaPrevista}
                  alCambiar={(valor) => actualizarCampoDistribucion("fechaPrevista", valor)} />
              </div>}
              <div className="grid-formulario grid-formulario-asignacion">
                <div className="campo-formulario">
                  <label>Cantidad <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                  <CampoCantidad
                    required

                    min={formularioDistribucion.modalidad !== "prestamo" && permiteDecimales(productoDistribuir.unidad) ? "0.001" : "1"}
                    decimales={formularioDistribucion.modalidad !== "prestamo" && permiteDecimales(productoDistribuir.unidad)}
                    max={productoDistribuir.cantidad}
                    aria-label={formularioDistribucion.modalidad === "prestamo" ? "Cantidad a prestar" : "Cantidad a asignar"}
                    value={formularioDistribucion.cantidad}
                    alCambiar={(valor) => actualizarCampoDistribucion("cantidad", valor)
                    }
                  />
                </div>

                <div className="stock-disponible-asignacion">
                  <span>Disponible</span>
                  <strong>{productoDistribuir.cantidad}</strong>
                </div>

                <div className="campo-formulario campo-completo campo-destino-principal-admin">
                  <label>Bodega destino principal <span className="campo-obligatorio" aria-hidden="true">*</span></label>
                  {productoDistribuir.tipoProducto === "consumible" && <p className="destino-ayuda">El primer destino se incluye automáticamente.</p>}
                  <div className="selector-destino-multiple">
                    <CampoDesplegable mostrarIconoFiltro={false}
                      valor={formularioDistribucion.destino}
                      ariaLabel="Seleccionar bodega destino"
                      onChange={(valor) => actualizarCampoDistribucion("destino", valor)}
                      opciones={obtenerBodegasDisponiblesParaAgregar(
                        formularioDistribucion,
                        formularioDistribucion.destino
                      ).filter((bodega) => formularioDistribucion.modalidad !== "prestamo" || bodega.tipo === "principal")
                      .map((bodega) => ({
                        valor: bodega.nombre,
                        texto: limpiarNombreBodega(bodega.nombre),
                      }))}
                    />

                  </div>
                  {formularioDistribucion.modalidad !== "prestamo" && formularioDistribucion.destinosMultiples.length > 0 && (
                    <div className="selectores-destino-adicionales">
                      {formularioDistribucion.destinosMultiples.map(
                        (destino, indice) => (
                          <div
                            className="fila-destino-adicional"
                            key={`${destino}-${indice}`}
                          >
                            <CampoDesplegable mostrarIconoFiltro={false}
                              valor={destino}
                              ariaLabel="Seleccionar bodega destino adicional"
                              placeholder="Selecciona otra bodega"
                              onChange={(valor) => actualizarDestinoMultiple(indice, valor)}
                              opciones={obtenerBodegasDisponiblesParaAgregar(
                                formularioDistribucion,
                                destino
                              ).map((bodega) => ({
                                valor: bodega.nombre,
                                texto: limpiarNombreBodega(bodega.nombre),
                              }))}
                            />

                            <button
                              className="boton-quitar-destino"
                              type="button"
                              onClick={() => quitarDestinoMultiple(indice)}
                              title="Quitar bodega"
                            >
                              <X size={16} />
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  )}
                  {formularioDistribucion.modalidad !== "prestamo" && (
                  <button
                    className="boton-agregar-destino-bien boton-secundario"
                    type="button"
                    onClick={agregarDestinoMultiple}
                    disabled={
                      Number(formularioDistribucion.cantidad) < (permiteDecimales(productoDistribuir.unidad) ? 0.002 : 2) ||
                      obtenerBodegasDisponiblesParaAgregar().length === 0 ||
                      formularioDistribucion.destinosMultiples.includes("")
                    }
                    title="Añadir una segunda bodega a esta asignación"
                  >
                    <Plus size={17} /> Agregar otra bodega
                  </button>
                  )}

                </div>
              </div>

              <div className="campo-formulario campo-completo">
                <label>Observación</label>
                <textarea
                  rows={3}
                  placeholder="Detalle adicional de la asignación"
                  value={formularioDistribucion.observacion}
                  onChange={(e) =>
                    actualizarCampoDistribucion("observacion", e.target.value)
                  }
                />
              </div>

              <div className="modal-acciones">
                <button
                  className="boton-secundario"
                  type="button"
                  onClick={cerrarModalDistribuir}
                >
                  Cancelar
                </button>

                <button className="boton-principal" type="submit" disabled={guardandoPrestamo}>
                  {formularioDistribucion.modalidad === "prestamo" ? "Confirmar préstamo" : "Confirmar asignación"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {productoCambiarEstado && (
        <div className="modal-fondo">
          <div className="modal-contenedor inventario-modal-visibilidad"
            role="dialog" aria-modal="true" aria-labelledby="inventario-titulo-visibilidad"
            onKeyDown={(evento) => {
              if (evento.key === "Escape" && !guardandoVisibilidadRef.current) setProductoCambiarEstado(null);
            }}>
            <div className="modal-header">
              <div>
                <h2 id="inventario-titulo-visibilidad">
                  {productoCambiarEstado.estado === "inactivo" ? "Activar bien" : "Ocultar bien"}
                </h2>
                <p>{productoCambiarEstado.estado === "inactivo"
                  ? "El bien volverá a estar disponible para los roles autorizados según su ubicación."
                  : "Supervisor y Responsable dejarán de ver este bien en sus inventarios. Sus existencias y su historial se conservan."}</p>
              </div>
            </div>

            <div className="inventario-confirmacion-contenido">
              <strong>{productoCambiarEstado.descripcion}</strong>
              <span>Código: {productoCambiarEstado.codigo}</span>
              <div className="modal-acciones inventario-confirmacion-acciones">
                <button className="boton-secundario" type="button" autoFocus
                  disabled={guardandoVisibilidad} onClick={() => setProductoCambiarEstado(null)}>
                  Cancelar
                </button>
                <button className="boton-principal" type="button"
                  disabled={guardandoVisibilidad} onClick={() => void confirmarVisibilidad()}>
                  {guardandoVisibilidad ? "Guardando..." : productoCambiarEstado.estado === "inactivo" ? "Sí, activar" : "Sí, ocultar"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {productoBaja && (
        <div className="modal-fondo">
          <div className="modal-contenedor" style={{ maxWidth: 620 }}>
            <div className="modal-header">
              <div>
                <h2>Dar de baja</h2>
                <p>Selecciona la cantidad a retirar. El movimiento quedará registrado.</p>
              </div>

              <button
                className="modal-cerrar"
                type="button"
                onClick={() => {
                  setProductoBaja(null);
                  setObservacionBaja("");
                }}
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-peligro-bloque">
              <div className="modal-peligro-caja">
                <p className="modal-peligro-texto">
                  ¿Seguro que deseas dar de baja este bien?
                </p>

                <strong className="modal-peligro-titulo">
                  {productoBaja.descripcion}
                </strong>

                <span className="modal-peligro-subtexto">
                  Código: {productoBaja.codigo}
                </span>
              </div>
            </div>

            <div style={{ padding: "8px 28px 0" }}>
              <div className="campo-formulario">
                <label htmlFor="cantidad-baja">Cantidad a dar de baja</label>
                <input id="cantidad-baja" type="number" min={1} max={Math.floor(productoBaja.cantidad)} step={1}
                  value={cantidadBaja} onChange={evento => setCantidadBaja(evento.target.value)} />
                <small>Disponible: {productoBaja.cantidad}</small>
              </div>
              <div className="campo-formulario">
                <label>Observación de baja</label>
                <textarea
                  value={observacionBaja}
                  onChange={(event) => setObservacionBaja(event.target.value)}
                  placeholder="Agrega una observación sobre la baja del producto"
                />
              </div>
            </div>

            <div className="modal-acciones" style={{ padding: "18px 28px" }}>
              <button
                className="boton-secundario"
                type="button"
                onClick={() => {
                  setProductoBaja(null);
                  setObservacionBaja("");
                }}
              >
                Cancelar
              </button>

              <button
                className="boton-principal"
                type="button"
                disabled={!Number.isInteger(Number(cantidadBaja)) || Number(cantidadBaja) < 1 || Number(cantidadBaja) > productoBaja.cantidad}
                onClick={() => { setCodigoAdmin(""); setErrorCodigoAdmin(""); setConfirmandoBaja(true); }}
              >
                Sí, dar de baja
              </button>
            </div>
          </div>
        </div>
      )}
      {(confirmandoEdicion || confirmandoBaja) && (
        <div className="modal-fondo inventario-confirmacion-superpuesta">
          <div className="modal-contenedor" style={{ maxWidth: 480 }} role="dialog" aria-modal="true" aria-labelledby="titulo-codigo-inventario">
            <div className="modal-header"><div>
              <h2 id="titulo-codigo-inventario">{confirmandoBaja ? "Confirmar baja" : "Guardar cambios"}</h2>
              <p>{confirmandoBaja ? productoBaja?.descripcion : productoEditar?.descripcion}</p>
            </div></div>
            <form className="formulario-modal" onSubmit={async (evento) => {
              evento.preventDefault();
              if (!codigoAdmin.trim() || operacionCodigoPendiente.current) return;
              operacionCodigoPendiente.current = true;
              setValidandoCodigo(true);
              setErrorCodigoAdmin("");
              try {
                if (confirmandoBaja) await confirmarBajaProducto();
                else await confirmarGuardarEdicion();
              } finally {
                setCodigoAdmin("");
                setValidandoCodigo(false);
                operacionCodigoPendiente.current = false;
              }
            }}>
              <div className="campo-formulario">
                <label htmlFor="codigo-admin-inventario">Código del Administrador General</label>
                <input id="codigo-admin-inventario" type="password" autoComplete="current-password"
                  value={codigoAdmin} onChange={(evento) => setCodigoAdmin(evento.target.value)}
                  autoFocus required maxLength={128} disabled={validandoCodigo} />
              </div>
              {errorCodigoAdmin && <p className="actas-error" role="alert">{errorCodigoAdmin}</p>}
              <div className="modal-acciones">
                <button className="boton-secundario" type="button" disabled={validandoCodigo}
                  onClick={() => { setConfirmandoEdicion(false); setConfirmandoBaja(false); setCodigoAdmin(""); }}>Cancelar</button>
                <button className="boton-principal" type="submit" disabled={validandoCodigo || !codigoAdmin.trim()}>Confirmar</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default InventarioAdmin;