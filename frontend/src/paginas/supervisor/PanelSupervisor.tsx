import FichaInformacion from "../../componentes/FichaInformacion";
import {
  ArrowDownAZ,
  ArrowUpAZ,
  Box,
  Paintbrush,
  Search,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import CampoDesplegable from "../../componentes/CampoDesplegable";
import EncabezadoPagina from "../../componentes/EncabezadoPagina";
import { nombreVisualUsuario } from "../../utilidades/nombresVisuales";
import TablaBase from "../../componentes/TablaBase";

import { useAuth } from "../../contexto/AuthContext";
import {
  limpiarPrefijoBodega as limpiarNombreBodega,
  obtenerBodegasPrincipalesUsuario,
  obtenerSucursalesUsuario,
} from "../../dominio/bodegas";
import {
  esBienVisible,
  obtenerBodegaProducto,
  obtenerClaseIconoBodega,
  obtenerIconoBodega,
  obtenerTituloBodega,
} from "../../dominio/inventarioVisual";
import { useConfiguracion } from "../../contexto/ConfiguracionContext";
import { useInventario } from "../../contexto/InventarioContext";
import type { Producto } from "../../tipos/producto";

type OrdenInventario = "asc" | "desc";

function obtenerDescripcionTarjeta(nombre: string): string {
  const normalizado = nombre.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (normalizado.includes("limpieza")) return "Bodega de productos e insumos de limpieza.";
  if (normalizado.includes("oficina")) return "Bodega de materiales y suministros de oficina.";
  if (normalizado.includes("gastronom")) return "Bodega de insumos del área de gastronomía.";
  if (normalizado.includes("tasty")) return `Sucursal gastronómica ${nombre.replace(/^Bodega\s+/i, "")}.`;
  return "Bienes y suministros asignados a esta bodega.";
}

function normalizarTexto(texto: string) {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function obtenerTextoEstadoBien(estadoBien: string) {
  const estado = normalizarTexto(estadoBien || "bueno");

  if (estado === "regular" || estado === "medio") return "Medio";
  if (estado === "malo") return "Malo";

  return "Bueno";
}

function obtenerClaseEstadoBien(estadoBien: string) {
  const estado = normalizarTexto(estadoBien || "bueno");

  if (estado === "regular" || estado === "medio") return "regular";
  if (estado === "malo") return "malo";

  return "bueno";
}

function PanelSupervisor() {
  const navigate = useNavigate();
  const { usuarioActual } = useAuth();
  const { productos } = useInventario();
  const { categoriasActivas } = useConfiguracion();

  const [busqueda, setBusqueda] = useState("");
  const [categoriaFiltro, setCategoriaFiltro] = useState("todas");
  const [estadoFiltro, setEstadoFiltro] = useState("todos");
  const [tipoFiltro, setTipoFiltro] = useState("todos");
  const [bodegaFiltro, setBodegaFiltro] = useState("todas");
  const [ordenInventario, setOrdenInventario] = useState<OrdenInventario>("asc");
  const [productoDetalle, setProductoDetalle] = useState<Producto | null>(null);

  const bodegasPrincipales = useMemo(
    () => obtenerBodegasPrincipalesUsuario(usuarioActual),
    [usuarioActual]
  );
  const sucursalesTasty = useMemo(
    () => obtenerSucursalesUsuario(usuarioActual).filter((nombre) => nombre.startsWith("Tasty ")),
    [usuarioActual]
  );

  const bodegasFiltroDisponibles = useMemo(() => {
    const bodegas = productos
      .filter(esBienVisible)
      .map((producto) => obtenerBodegaProducto(producto));

    return Array.from(new Set(bodegas)).sort((a, b) =>
      a.localeCompare(b, "es", { sensitivity: "base" })
    );
  }, [productos]);

  const productosInventarioGeneral = useMemo(() => {
    const texto = normalizarTexto(busqueda);

    const filtrados = productos.filter((producto) => {
      const coincideBusqueda =
        texto === "" ||
        normalizarTexto(producto.codigo || "").includes(texto) ||
        normalizarTexto(producto.codigoUleam || "").includes(texto) ||
        normalizarTexto(producto.descripcion || "").includes(texto) ||
        normalizarTexto(producto.categoria || "").includes(texto);

      const coincideCategoria =
        categoriaFiltro === "todas" ? true : producto.categoria === categoriaFiltro;

      const coincideEstado =
        estadoFiltro === "todos"
          ? true
          : obtenerClaseEstadoBien(String(producto.estadoBien || "bueno")) === estadoFiltro;

      const coincideTipo =
        tipoFiltro === "todos" ? true : producto.tipoProducto === tipoFiltro;

      const coincideBodega =
        bodegaFiltro === "todas"
          ? true
          : obtenerBodegaProducto(producto) === bodegaFiltro;

      return (
        esBienVisible(producto) &&
        coincideBusqueda &&
        coincideCategoria &&
        coincideEstado &&
        coincideTipo &&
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
    productos,
    busqueda,
    categoriaFiltro,
    estadoFiltro,
    tipoFiltro,
    bodegaFiltro,
    ordenInventario,
  ]);

  const abrirBodega = (bodega: string) => {
    navigate("/supervisor/bodegas", { state: { bodegaSeleccionada: bodega } });
  };

  const limpiarFiltros = () => {
    setBusqueda("");
    setCategoriaFiltro("todas");
    setEstadoFiltro("todos");
    setTipoFiltro("todos");
    setBodegaFiltro("todas");
    setOrdenInventario("asc");
  };

  const filtrosActivos =
    busqueda.trim() !== "" ||
    categoriaFiltro !== "todas" ||
    estadoFiltro !== "todos" ||
    tipoFiltro !== "todos" ||
    bodegaFiltro !== "todas" ||
    ordenInventario !== "asc";

  return (
    <div className="pagina-admin pagina-responsable pagina-supervisor-inicio">
      <EncabezadoPagina
        titulo={`Bienvenido, ${nombreVisualUsuario(usuarioActual?.nombre || "Usuario")}`}
        descripcion="Consulta el Inventario General y accede a tus bodegas asignadas."
      />

      <section className="seccion-dashboard responsable-inventario-general-panel">
        <div className="seccion-dashboard-header solicitudes-header-simple">
          <div>
            <div className="titulo-seccion-con-icono">
              <span className="icono-bodega icono-bodega-inventario">
                <Box size={22} />
              </span>
              <h2>Inventario General</h2>
            </div>
            <p>Consulta los bienes disponibles para futuras solicitudes.</p>
          </div>
        </div>

        <div className="responsable-filtros responsable-filtros-inventario">
          <div className="buscador-input-contenedor responsable-buscador">
            <Search size={18} />
            <input
              type="text"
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
              ...categoriasActivas.map((categoria) => ({
                valor: categoria.nombre,
                texto: categoria.nombre,
              })),
            ]}
            anchoMinimo={230}
          />

          <CampoDesplegable
            valor={estadoFiltro}
            alCambiar={setEstadoFiltro}
            ariaLabel="Filtrar por estado"
            opciones={[
              { valor: "todos", texto: "Todo estado" },
              { valor: "bueno", texto: "Bueno" },
              { valor: "regular", texto: "Medio" },
              { valor: "malo", texto: "Malo" },
            ]}
            anchoMinimo={190}
          />

          <CampoDesplegable
            valor={tipoFiltro}
            alCambiar={setTipoFiltro}
            ariaLabel="Filtrar por tipo"
            opciones={[
              { valor: "todos", texto: "Todo tipo" },
              { valor: "consumible", texto: "Consumible" },
              { valor: "no_consumible", texto: "No consumible" },
            ]}
            anchoMinimo={190}
          />

          <CampoDesplegable
            valor={bodegaFiltro}
            alCambiar={setBodegaFiltro}
            ariaLabel="Filtrar por bodega"
            opciones={[
              { valor: "todas", texto: "Todas las bodegas" },
              ...bodegasFiltroDisponibles.map((bodega) => ({
                valor: bodega,
                texto: bodega,
              })),
            ]}
            anchoMinimo={190}
          />

          <button
            className="boton-filtro boton-filtro-icono"
            type="button"
            title={ordenInventario === "asc" ? "Orden A-Z" : "Orden Z-A"}
            onClick={() =>
              setOrdenInventario((ordenActual) =>
                ordenActual === "asc" ? "desc" : "asc"
              )
            }
          >
            {ordenInventario === "asc" ? (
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

        <div className={`responsable-tabla-scroll responsable-tabla-panel responsable-inventario-tabla tabla-scroll-adaptable ${productosInventarioGeneral.length === 0 ? "tabla-scroll-sin-registros" : ""}`}>
          <TablaBase
            columnas={["Código", "Bien", "Categoría", "Atributo", "Bodega", "Estado", "Acciones"]}
            mensajeVacio="No existen bienes disponibles en Inventario General"
          >
            {productosInventarioGeneral.length > 0
              ? productosInventarioGeneral.map((producto) => (
                  <tr key={producto.id}>
                    <td>{producto.codigo}</td>
                    <td>
                      <div className="celda-producto">
                        <strong>{producto.descripcion}</strong>
                        <span>{producto.codigoUleam || "Sin código ULEAM"}</span>
                      </div>
                    </td>
                    <td>{producto.categoria || "Sin categoría"}</td>
                    <td>
                      {producto.tipoProducto === "no_consumible"
                        ? producto.empresa || "No registrado"
                        : "No aplica"}
                    </td>
                    <td>{obtenerBodegaProducto(producto)}</td>
                    <td>
                      <span
                        className={`badge-bien badge-bien-${obtenerClaseEstadoBien(
                          String(producto.estadoBien || "bueno")
                        )}`}
                      >
                        {obtenerTextoEstadoBien(String(producto.estadoBien || "bueno"))}
                      </span>
                    </td>
                    <td>
                      <button
                        className="boton-icono-tabla boton-icono-alerta"
                        type="button"
                        title="Ver información"
                        onClick={() => setProductoDetalle(producto)}
                      >
                        !
                      </button>
                    </td>
                  </tr>
                ))
              : null}
          </TablaBase>
        </div>
      </section>

      <section className="seccion-dashboard seccion-compacta">
        <div className="seccion-dashboard-header">
          <div>
            <h2>Mis bodegas</h2>
            <p>Selecciona una bodega para ingresar a su inventario.</p>
          </div>
        </div>

        <div className="responsable-bodegas-admin-grid" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
          {bodegasPrincipales.length > 0 ? (
            bodegasPrincipales.map((bodega) => {
              const IconoBodega = obtenerIconoBodega(bodega);

              return (
                <button
                  key={bodega}
                  type="button"
                  className="responsable-card-bodega-admin"
                  onClick={() => abrirBodega(bodega)}
                >
                  <span
                    className={`icono-bodega ${obtenerClaseIconoBodega(bodega)}`}
                  >
                    <IconoBodega size={23} />
                  </span>

                  <span className="tarjeta-bodega-contenido"><strong>{obtenerTituloBodega(bodega)}</strong><span className="tarjeta-bodega-descripcion">{obtenerDescripcionTarjeta(bodega)}</span></span>
                </button>
              );
            })
          ) : (
            <div className="responsable-bodega-vacia">
              No tienes bodegas generales asignadas por el momento.
            </div>
          )}
        </div>
      </section>

      <section className="seccion-dashboard seccion-compacta">
        <div className="seccion-dashboard-header">
          <div>
            <h2>Sucursales asignadas</h2>
            <p>Accede a las sucursales habilitadas para tu usuario.</p>
          </div>
        </div>

        {sucursalesTasty.length > 0 ? (
          <div className="responsable-bodegas-admin-grid responsable-sucursales-grid" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
            {sucursalesTasty.map((bodega) => {
              const IconoBodega = obtenerIconoBodega(bodega);

              return (
                <button
                  key={bodega}
                  type="button"
                  className="responsable-card-bodega-admin"
                  onClick={() => abrirBodega(bodega)}
                >
                  <span
                    className={`icono-bodega ${obtenerClaseIconoBodega(bodega)}`}
                  >
                    <IconoBodega size={23} />
                  </span>

                  <span className="tarjeta-bodega-contenido"><strong>{limpiarNombreBodega(bodega)}</strong><span className="tarjeta-bodega-descripcion">{obtenerDescripcionTarjeta(bodega)}</span></span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="responsable-bodega-vacia">
            No tienes sucursales asignadas.
          </div>
        )}
      </section>

      {productoDetalle && (
      <FichaInformacion
        titulo="Información del bien"
        descripcion="Consulta de los datos registrados en el inventario."
        codigo={productoDetalle.codigo || "No registrado"}
        nombre={productoDetalle.descripcion}
        estado={<span className={`badge-bien badge-bien-${obtenerClaseEstadoBien(String(productoDetalle.estadoBien || "bueno"))}`}>{obtenerTextoEstadoBien(String(productoDetalle.estadoBien || "bueno"))}</span>}
        secciones={[
          { titulo: "Datos del bien", campos: [
            { etiqueta: "Código ULEAM", valor: productoDetalle.codigoUleam || "No registrado" },
            { etiqueta: "Categoría", valor: productoDetalle.categoria || "Sin categoría" },
            { etiqueta: "Ubicación", valor: obtenerBodegaProducto(productoDetalle) },
            { etiqueta: "Cantidad", valor: productoDetalle.cantidad },
            { etiqueta: "Custodio actual", valor: productoDetalle.custodioActual || "No registrado" }
          ] },
          { titulo: "Características", campos: [
            { etiqueta: "Tipo", valor: productoDetalle.tipoProducto === "no_consumible" ? "No consumible" : "Consumible" },
            { etiqueta: "Atributo", valor: productoDetalle.tipoProducto === "no_consumible" ? productoDetalle.empresa || "No registrado" : "No aplica" },
            { etiqueta: "Serie", valor: productoDetalle.serie || "No registrada" },
            { etiqueta: "Marca", valor: productoDetalle.marca || "No registrada" },
            { etiqueta: "Modelo", valor: productoDetalle.modelo || "No registrado" },
            { etiqueta: "Material", valor: productoDetalle.material || "No registrado" },
            { etiqueta: "Color", valor: productoDetalle.color || "No registrado" },
            { etiqueta: "Dimensiones", valor: productoDetalle.dimensiones || "No registradas" },
            { etiqueta: "Procedencia", valor: productoDetalle.procedencia || "No registrada" },
            { etiqueta: "Fecha de registro", valor: productoDetalle.fechaRegistro || "No registrada" }
          ] }
        ]}
        observaciones={[{ titulo: "Observación", contenido: productoDetalle.observacion || "Sin observación" }]}
        onCerrar={() => setProductoDetalle(null)}
      />
      )}

    </div>
  );
}

export default PanelSupervisor;
