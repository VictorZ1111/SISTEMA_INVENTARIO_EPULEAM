import { obtenerNumeroReporte } from "../../api/numerosDocumentosApi";
import { nombreConMarca } from "../../utilidades/nombreBien";
import { escaparHtmlReporte, descargarReporteInstitucional } from "../../utilidades/marcaReportesHtml";
import FichaInformacion from "../../componentes/FichaInformacion";
import {
  ArrowDownAZ,
  ArrowLeft,
  ArrowUpAZ,
  FileText,
  Paintbrush,
  Search,
  MinusCircle,
  PackageMinus,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useLocation } from "react-router-dom";

import CampoDesplegable from "../../componentes/CampoDesplegable";
import EncabezadoPagina from "../../componentes/EncabezadoPagina";
import TablaBase from "../../componentes/TablaBase";
import ModalConsumoConsumible from "../../componentes/ModalConsumoConsumible";
import ModalDevolucionBodega from "../../componentes/ModalDevolucionBodega";

import { useAuth } from "../../contexto/AuthContext";
import {
  limpiarPrefijoBodega as limpiarNombreBodega,
  SUCURSALES_TASTY,
  esBodegaGastronomiaAgrupada,
  obtenerBodegasPrincipalesUsuario,
  obtenerSucursalesUsuario,
} from "../../dominio/bodegas";
import { obtenerIconoBodega } from "../../dominio/inventarioVisual";
import { useConfiguracion } from "../../contexto/ConfiguracionContext";
import { useUsuarios } from "../../contexto/UsuariosContext";
import {
  useInventario,
  type InventarioBodega,
} from "../../contexto/InventarioContext";
import {
  formatearNombresUsuarios,
  obtenerResponsablesSucursal,
} from "../../utilidades/asignacionesUsuarios";

type OrdenBienes = "asc" | "desc";
type FiltroEstadoBien = "todos" | "bueno" | "regular" | "malo";

function normalizarTexto(texto: string) {
  return texto
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function obtenerBodegasAccesoUsuario(usuario: ReturnType<typeof useAuth>["usuarioActual"]) {
  return Array.from(
    new Set([
      ...obtenerBodegasPrincipalesUsuario(usuario),
      ...obtenerSucursalesUsuario(usuario),
    ])
  );
}

function obtenerDescripcionBodega(bodega: string) {
  const nombre = normalizarTexto(limpiarNombreBodega(bodega));

  if (nombre.includes("limpieza")) return "Inventario de aseo e higiene institucional.";
  if (nombre.includes("oficina")) return "Bienes y suministros administrativos asignados.";
  if (nombre.includes("gastronom")) {
    return "Inventario general de las sucursales Tasty asignadas.";
  }
  if (nombre.includes("tasty")) return "Sucursal gastronómica asignada a tu responsabilidad.";
  if (nombre.includes("inventario") || nombre.includes("general")) {
    return "Registro general de bienes institucionales.";
  }

  return "Bodega asignada para consulta de inventario.";
}

function obtenerClaseBodega(bodega: string) {
  const nombre = normalizarTexto(limpiarNombreBodega(bodega));

  if (nombre.includes("limpieza")) return "icono-bodega-limpieza";
  if (nombre.includes("oficina")) return "icono-bodega-oficina";
  if (nombre.includes("gastronom") || nombre.includes("tasty")) {
    return "icono-bodega-gastronomia";
  }
  if (nombre.includes("inventario") || nombre.includes("general")) {
    return "icono-bodega-inventario";
  }

  return "icono-bodega-generica";
}

function obtenerTextoEstadoBien(estado: string | undefined) {
  const estadoNormalizado = normalizarTexto(estado || "bueno");

  if (estadoNormalizado === "regular" || estadoNormalizado === "medio") return "Medio";
  if (estadoNormalizado === "malo" || estadoNormalizado === "bajo") return "Bajo";

  return "Bueno";
}

function obtenerClaseEstadoBien(estado: string | undefined) {
  const estadoNormalizado = normalizarTexto(estado || "bueno");

  if (estadoNormalizado === "regular" || estadoNormalizado === "medio") return "regular";
  if (estadoNormalizado === "malo" || estadoNormalizado === "bajo") return "malo";

  return "bueno";
}

function obtenerEstadoBien(
  item: InventarioBodega,
  productos: ReturnType<typeof useInventario>["productos"]
) {
  const producto =
    item.producto ||
    productos.find((productoActual) => productoActual.id === item.productoId);

  return obtenerClaseEstadoBien(String(producto?.estadoBien || "bueno"));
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

function BodegasSupervisor() {
  const { usuarioActual } = useAuth();
  const { usuarios } = useUsuarios();
  const location = useLocation();
  const { obtenerInventarioPorBodega, productos, recargarDatosInventario } = useInventario();
  const { categoriasActivas, abreviarUnidad } = useConfiguracion();

  const bodegasPrincipales = useMemo(
    () => obtenerBodegasPrincipalesUsuario(usuarioActual),
    [usuarioActual]
  );
  const sucursalesTasty = useMemo(
    () => obtenerSucursalesUsuario(usuarioActual),
    [usuarioActual]
  );
  const bodegasAcceso = useMemo(
    () => obtenerBodegasAccesoUsuario(usuarioActual),
    [usuarioActual]
  );

  const estadoNavegacion = location.state as { bodegaSeleccionada?: string } | null;
  const bodegaInicialNavegacion = estadoNavegacion?.bodegaSeleccionada || "";
  const bodegaInicial = bodegasAcceso.includes(bodegaInicialNavegacion)
    ? bodegaInicialNavegacion
    : "";

  const [busqueda, setBusqueda] = useState("");
  const [bodegaSeleccionada, setBodegaSeleccionada] = useState(bodegaInicial);
  const [categoriaFiltro, setCategoriaFiltro] = useState("todas");
  const [estadoFiltro, setEstadoFiltro] = useState<FiltroEstadoBien>("todos");
  const [orden, setOrden] = useState<OrdenBienes>("asc");
  const [detalleBien, setDetalleBien] = useState<InventarioBodega | null>(null);
  const productoAsociadoDetalle = detalleBien
    ? detalleBien.producto ?? productos.find((producto) => String(producto.id) === String(detalleBien.productoId))
    : null;
  const [consumoBien, setConsumoBien] = useState<InventarioBodega | null>(null);
  const [devolucionBien, setDevolucionBien] = useState<InventarioBodega | null>(null);

  const inventarioUsuario = useMemo(() => {
    if (!bodegaSeleccionada) return [];

    if (esBodegaGastronomiaAgrupada(bodegaSeleccionada)) {
      return SUCURSALES_TASTY.flatMap((sucursal) =>
        obtenerInventarioPorBodega(sucursal)
      );
    }

    return obtenerInventarioPorBodega(bodegaSeleccionada);
  }, [bodegaSeleccionada, obtenerInventarioPorBodega]);

  const categoriasDisponibles = useMemo(() => {
    return [...categoriasActivas].sort((a, b) =>
      a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" })
    );
  }, [categoriasActivas]);

  const bienesFiltrados = useMemo(() => {
    const texto = normalizarTexto(busqueda);

    const filtrados = inventarioUsuario.filter((item) => {
      const estadoBien = obtenerEstadoBien(item, productos);
      const contenido = normalizarTexto(
        `${item.codigo} ${item.descripcion} ${item.categoria} ${item.bodega} ${obtenerTextoEstadoBien(estadoBien)}`
      );

      const coincideBusqueda = texto === "" || contenido.includes(texto);
      const coincideCategoria =
        categoriaFiltro === "todas" ? true : item.categoria === categoriaFiltro;
      const coincideEstado = estadoFiltro === "todos" ? true : estadoBien === estadoFiltro;

      return coincideBusqueda && coincideCategoria && coincideEstado;
    });

    return [...filtrados].sort((a, b) => {
      const comparacionFecha =
        obtenerDiaOrden(b.fechaAsignacion) - obtenerDiaOrden(a.fechaAsignacion);

      if (comparacionFecha !== 0) return comparacionFecha;

      const comparacionAlfabetica = a.descripcion.localeCompare(
        b.descripcion,
        "es",
        { sensitivity: "base" }
      );

      return orden === "asc"
        ? comparacionAlfabetica
        : comparacionAlfabetica * -1;
    });
  }, [inventarioUsuario, productos, busqueda, categoriaFiltro, estadoFiltro, orden]);

  const seleccionarBodega = (bodega: string) => {
    setBodegaSeleccionada(bodega);
    setBusqueda("");
    setCategoriaFiltro("todas");
    setEstadoFiltro("todos");
    setOrden("asc");
  };

  const volverABodegas = () => {
    setBodegaSeleccionada("");
    setBusqueda("");
    setCategoriaFiltro("todas");
    setEstadoFiltro("todos");
    setOrden("asc");
  };

  const limpiarFiltros = () => {
    setBusqueda("");
    setCategoriaFiltro("todas");
    setEstadoFiltro("todos");
    setOrden("asc");
  };

  const filtrosActivos =
    busqueda.trim() !== "" ||
    categoriaFiltro !== "todas" ||
    estadoFiltro !== "todos" ||
    orden !== "asc";

  const mostrarSucursalEnTabla =
    bodegaSeleccionada !== "" && esBodegaGastronomiaAgrupada(bodegaSeleccionada);

  const [generandoReporte, setGenerandoReporte] = useState(false);
  const [errorReporte, setErrorReporte] = useState("");

  const exportarBodega = async () => {
    if (generandoReporte) return;
    setGenerandoReporte(true);
    setErrorReporte("");
    try {
      const ahora = new Date();
      const bodega = limpiarNombreBodega(bodegaSeleccionada);
      const custodio = usuarioActual?.nombre || "Supervisor";
      const numero = await obtenerNumeroReporte();
      const emitido = new Intl.DateTimeFormat("es-EC", {
        dateStyle: "medium", timeStyle: "short", timeZone: "America/Guayaquil",
      }).format(ahora);
      const inventarioReporte = [...inventarioUsuario].sort((a, b) =>
        a.descripcion.localeCompare(b.descripcion, "es", { sensitivity: "base" }),
      );
      const encabezados = ["Código", "Bien", "Categoría", "Cantidad", "Estado", "Bodega", "Fecha asignación"];
      const filas = inventarioReporte.map((item) => {
        const valores = [
          item.codigo, nombreConMarca(item.descripcion, item.producto?.marca), item.categoria, String(item.cantidad),
          obtenerTextoEstadoBien(obtenerEstadoBien(item, productos)), limpiarNombreBodega(item.bodega), item.fechaAsignacion,
        ];
        return `<tr>${valores.map((valor) => `<td>${escaparHtmlReporte(valor)}</td>`).join("")}</tr>`;
      }).join("");
      await descargarReporteInstitucional({
        numero,
        titulo: "Reporte de inventario del Supervisor",
        periodo: `Inventario actual · ${bodega} · Emitido el ${emitido}`,
        firmas: [custodio],
        contenido: `<p><strong>N.º de reporte:</strong> ${escaparHtmlReporte(numero)} ·
          <strong>Bodega:</strong> ${escaparHtmlReporte(bodega)} · <strong>Custodio:</strong> ${escaparHtmlReporte(custodio)}</p>
          <p class="resumen">Bienes registrados: ${inventarioReporte.length}</p>
          <h2>Inventario actual</h2>
          <table class="tabla-inventario">
            <thead><tr>${encabezados.map((etiqueta) => `<th>${escaparHtmlReporte(etiqueta)}</th>`).join("")}</tr></thead>
            <tbody>${filas || '<tr><td colspan="7">Sin bienes registrados</td></tr>'}</tbody>
          </table>`,
      });
    } catch {
      setErrorReporte("No se pudo descargar el reporte. Inténtalo de nuevo.");
    } finally {
      setGenerandoReporte(false);
    }
  };

  return (
    <div className="pagina-admin pagina-responsable">
      {errorReporte && <p role="alert">{errorReporte}</p>}
      {bodegaSeleccionada && (
        <button className="boton-volver" type="button" onClick={volverABodegas}>
          <ArrowLeft size={18} />
          Volver
        </button>
      )}

      <EncabezadoPagina
        titulo="Mis bodegas"
        descripcion="Consulta el inventario de las bodegas que tienes asignadas."
      />

      {!bodegaSeleccionada ? (
        <section className="seccion-dashboard">
          <div className="seccion-dashboard-header solicitudes-header-simple">
            <div>
              <h2>Bodegas asignadas</h2>
              <p>Selecciona una bodega para ingresar a su inventario.</p>
            </div>
          </div>

          <div className="responsable-bodegas-accesos responsable-bodegas-admin-estilo">
            {bodegasPrincipales.length > 0 ? (
              bodegasPrincipales.map((bodega) => {
                const IconoBodega = obtenerIconoBodega(bodega);

                return (
                  <button
                    key={bodega}
                    className="responsable-bodega-card responsable-bodega-card-admin"
                    type="button"
                    onClick={() => seleccionarBodega(bodega)}
                  >
                    <span
                      className={`responsable-bodega-icono ${obtenerClaseBodega(bodega)}`}
                    >
                      <IconoBodega size={22} />
                    </span>

                    <span className="responsable-bodega-card-info">
                      <strong>{limpiarNombreBodega(bodega)}</strong>
                      <p>{obtenerDescripcionBodega(bodega)}</p>
                    </span>
                  </button>
                );
              })
            ) : (
              <div className="responsable-bodega-vacia">
                No tienes bodegas generales asignadas por el momento.
              </div>
            )}
          </div>

          <div className="seccion-dashboard seccion-compacta responsable-sucursales-seccion">
            <div className="seccion-dashboard-header solicitudes-header-simple">
              <div>
                <h2>Sucursales asignadas</h2>
                <p>Accede a las sucursales asignadas a tu usuario.</p>
              </div>
            </div>

            {sucursalesTasty.length > 0 ? (
              <div className="responsable-bodegas-accesos responsable-bodegas-admin-estilo responsable-sucursales-grid">
                {sucursalesTasty.map((bodega) => {
                  const IconoBodega = obtenerIconoBodega(bodega);


                  return (
                    <button
                      key={bodega}
                      className="responsable-bodega-card responsable-bodega-card-admin"
                      type="button"
                      onClick={() => seleccionarBodega(bodega)}
                    >
                      <span
                        className={`responsable-bodega-icono ${obtenerClaseBodega(bodega)}`}
                      >
                        <IconoBodega size={22} />
                      </span>

                      <span
                        className="responsable-bodega-card-info"
                        style={{ flex: 1, alignSelf: "stretch", justifyContent: "center" }}
                      >
                        <strong>{limpiarNombreBodega(bodega)}</strong>
                        <span className="tarjeta-sucursal-etiqueta">Inventario de {limpiarNombreBodega(bodega)}.</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="responsable-bodega-vacia">
                No tienes sucursales asignadas.
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="seccion-dashboard">
          <div className="seccion-dashboard-header solicitudes-header-simple">
            <div>
              <h2>Inventario de {limpiarNombreBodega(bodegaSeleccionada)}</h2>
              <p>Bienes registrados para la bodega seleccionada.</p>
            </div>

            <button
              className="boton-reporte-inventario-responsable"
              type="button"
              onClick={() => void exportarBodega()}
              disabled={generandoReporte}
            >
              <FileText size={17} />
              {generandoReporte ? "Generando…" : "Reporte de inventario"}
            </button>
          </div>

          <div className="bodega-responsables-resumen">
            <span>{(bodegaSeleccionada.startsWith("Tasty ") || bodegaSeleccionada.startsWith("Sucursal ")) ? "Responsable de la sucursal:" : "Supervisor encargado:"}</span>
            <strong>{(bodegaSeleccionada.startsWith("Tasty ") || bodegaSeleccionada.startsWith("Sucursal "))
              ? formatearNombresUsuarios(obtenerResponsablesSucursal(usuarios, bodegaSeleccionada), "Sin responsable asignado")
              : usuarioActual?.nombre || "Supervisor asignado"}</strong>
          </div>

          <div className="responsable-filtros-bodega-completos">
            <div className="buscador-input-contenedor responsable-buscador">
              <Search size={18} />
              <input
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar bien..."
              />
            </div>

            <CampoDesplegable
              valor={categoriaFiltro}
              alCambiar={setCategoriaFiltro}
              ariaLabel="Filtrar por categoría"
              opciones={[
                { valor: "todas", texto: "Todas las categorías" },
                ...categoriasDisponibles.map((categoria) => ({
                  valor: categoria.nombre,
                  texto: categoria.nombre,
                })),
              ]}
              anchoMinimo={230}
            />

            <CampoDesplegable
              valor={estadoFiltro}
              alCambiar={(valor) => setEstadoFiltro(valor as FiltroEstadoBien)}
              ariaLabel="Filtrar por estado"
              opciones={[
                { valor: "todos", texto: "Todo estado" },
                { valor: "bueno", texto: "Bueno" },
                { valor: "regular", texto: "Medio" },
                { valor: "malo", texto: "Bajo" },
              ]}
              anchoMinimo={190}
            />

            <button
              className="boton-filtro boton-filtro-icono"
              type="button"
              title={orden === "asc" ? "Orden A-Z" : "Orden Z-A"}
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

          <div className={`responsable-tabla-scroll tabla-scroll-adaptable ${bienesFiltrados.length === 0 ? "tabla-scroll-sin-registros" : ""}`}>
            <TablaBase
              columnas={[
                "Código",
                "Bien",
                "Atributo",
                ...(mostrarSucursalEnTabla ? ["Sucursal"] : []),
                "Medida",
                "Cantidad",
                "Estado",
                "Fecha asignación",
                "Acciones",
              ]}
              mensajeVacio={
                categoriaFiltro !== "todas"
                  ? "No hay bienes registrados en esta categoría para la bodega seleccionada"
                  : "No hay bienes asignados a esta bodega"
              }
            >
              {bienesFiltrados.length > 0
                ? bienesFiltrados.map((item) => {
                    const estadoBien = obtenerEstadoBien(item, productos);

                    return (
                      <tr key={item.id}>
                        <td>{item.codigo}</td>
                        <td>{nombreConMarca(item.descripcion, item.producto?.marca)}</td>
                        <td>
                          {productos.find((producto) => producto.id === item.productoId)
                            ?.tipoProducto === "no_consumible"
                            ? productos.find((producto) => producto.id === item.productoId)
                                ?.empresa || "No registrado"
                            : "No aplica"}
                        </td>
                        {mostrarSucursalEnTabla && (
                          <td>{limpiarNombreBodega(item.bodega)}</td>
                        )}
                        <td>{abreviarUnidad(item.unidad)}</td>
                        <td>{item.cantidad}</td>
                        <td>
                          <span className={`badge-bien badge-bien-${estadoBien}`}>
                            {obtenerTextoEstadoBien(estadoBien)}
                          </span>
                        </td>
                        <td>{item.fechaAsignacion}</td>
                        <td>
                          <div className="acciones-tabla">
                            <button
                              className="boton-icono-tabla boton-icono-alerta"
                              type="button"
                              title="Ver información"
                              onClick={() => setDetalleBien(item)}
                            >
                              !
                            </button>
                            {(item.producto?.tipoProducto ?? productos.find((producto) => producto.id === item.productoId)?.tipoProducto) === "consumible" && (
                              <button className="boton-icono-tabla" type="button" title="Registrar baja por consumo" aria-label={`Registrar consumo de ${item.descripcion}`} onClick={() => setConsumoBien(item)}>
                                <MinusCircle size={18} />
                              </button>
                            )}
                            <button className="boton-icono-tabla" type="button" title="Devolver al Inventario General" aria-label={`Devolver ${item.descripcion} al Inventario General`} onClick={() => setDevolucionBien(item)}>
                              <PackageMinus size={18} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                : null}
            </TablaBase>
          </div>
        </section>
      )}

      {detalleBien && (
      <FichaInformacion
        titulo="Información del bien"
        descripcion="Detalle del bien asignado a tu bodega."
        codigo={detalleBien.codigo}
        nombre={detalleBien.descripcion}
        estado={<span className={`badge-bien badge-bien-${obtenerEstadoBien(detalleBien, productos)}`}>{obtenerTextoEstadoBien(obtenerEstadoBien(detalleBien, productos))}</span>}
        secciones={[
          { titulo: "Datos del bien", campos: [
            { etiqueta: "Categoría", valor: detalleBien.categoria },
            { etiqueta: "Código ULEAM", valor: productoAsociadoDetalle?.codigoUleam || "No registrado" },
            { etiqueta: "Tipo", valor: productoAsociadoDetalle?.tipoProducto === "no_consumible" ? "No consumible" : productoAsociadoDetalle?.tipoProducto === "consumible" ? "Consumible" : "No registrado" },
            { etiqueta: "Atributo", valor: productoAsociadoDetalle?.tipoProducto === "no_consumible" ? productoAsociadoDetalle.empresa || "No registrado" : productoAsociadoDetalle?.tipoProducto === "consumible" ? "No aplica" : "No registrado" },
            { etiqueta: "Bodega", valor: limpiarNombreBodega(detalleBien.bodega) },
            { etiqueta: "Fecha de asignación", valor: detalleBien.fechaAsignacion }
          ] },
          { titulo: "Existencias", campos: [
            { etiqueta: "Cantidad", valor: detalleBien.cantidad },
            { etiqueta: "Medida", valor: detalleBien.unidad ? abreviarUnidad(detalleBien.unidad) : "No registrada" },
            { etiqueta: "Serie", valor: productoAsociadoDetalle?.serie },
            { etiqueta: "Marca", valor: productoAsociadoDetalle?.marca },
            { etiqueta: "Modelo", valor: productoAsociadoDetalle?.modelo },
            { etiqueta: "Material", valor: productoAsociadoDetalle?.material },
            { etiqueta: "Color", valor: productoAsociadoDetalle?.color },
            { etiqueta: "Dimensiones", valor: productoAsociadoDetalle?.dimensiones },
            { etiqueta: "Procedencia", valor: productoAsociadoDetalle?.procedencia }
          ] }
        ]}
        observaciones={[{ titulo: "Observación", contenido: productoAsociadoDetalle?.observacion || "Sin observación" }]}
        onCerrar={() => setDetalleBien(null)}
      />
      )}
      {consumoBien && (
        <ModalConsumoConsumible bien={consumoBien} alCerrar={() => setConsumoBien(null)} alCompletar={recargarDatosInventario} />
      )}
      {devolucionBien && (
        <ModalDevolucionBodega bien={devolucionBien} alCerrar={() => setDevolucionBien(null)} alCompletar={recargarDatosInventario} />
      )}
    </div>
  );
}

export default BodegasSupervisor;
