import { fechaCalendarioEcuador } from "../../utilidades/fechas";
import { useConfiguracion } from "../../contexto/ConfiguracionContext";
import FichaInformacion from "../../componentes/FichaInformacion";
import {
  ArrowDownAZ,
  ArrowUpAZ,
  Paintbrush,
  Search,
} from "lucide-react";
import { useMemo, useState } from "react";

import EncabezadoPagina from "../../componentes/EncabezadoPagina";
import TablaBase from "../../componentes/TablaBase";
import CampoDesplegable from "../../componentes/CampoDesplegable";
import SelectorFechaFiltro from "../../componentes/SelectorFechaFiltro";

import { useAuth } from "../../contexto/AuthContext";
import { obtenerBodegasAccesoUsuario } from "../../dominio/bodegas";
import {
  normalizarTipoMovimiento,
  obtenerTextoMovimiento,
} from "../../dominio/movimientos";
import { useInventario } from "../../contexto/InventarioContext";
import type { Movimiento } from "../../tipos/movimiento";
import {
  formatearFechaMovimiento,
  obtenerFechaHoraOrden,
  obtenerFechaIso,
} from "../../utilidades/fechas";


type FiltroTipoMovimiento =
  | "todos"
  | "transferencia"
  | "modificacion"
  | "baja"
  | "devolucion";
type OrdenMovimientos = "recientes" | "antiguos" | "az" | "za";

function limpiarNombreBodega(bodega: string) {
  if (bodega === "EPULEAM EP") return "Inventario General";
  return bodega.replace(/^Bodega\s+/i, "");
}

function normalizarTexto(etiqueta: string) {
  return etiqueta
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/^bodega\s+/i, "")
    .replace(/\s+/g, " ");
}

function limpiarObservacionMovimiento(observacion: string) {
  const texto = observacion.trim();

  if (!texto) return "Sin observación";

  return (
    texto
      .replace(/^Reversi[oó]n\s+de\s+atenci[oó]n\s+de\s+solicitud\.\s*Motivo:\s*/i, "")
      .replace(/^Reversi[oó]n\s+de\s+rechazo\s+de\s+solicitud\.\s*Motivo:\s*/i, "")
      .replace(/^Reversi[oó]n\s+de\s+solicitud\.\s*Motivo:\s*/i, "")
      .replace(/^Reversi[oó]n\s+de\s+baja\.\s*Motivo:\s*/i, "")
      .replace(/^Reversi[oó]n\s+de\s+movimiento\.\s*Motivo:\s*/i, "")
      .replace(/^Motivo:\s*/i, "")
      .trim() || "Sin observación"
  );
}

function MovimientosResponsable() {
  const { abreviarUnidad } = useConfiguracion();
  const { usuarioActual } = useAuth();
  const { movimientos, productos } = useInventario();

  const bodegasUsuario = useMemo(
    () => obtenerBodegasAccesoUsuario(usuarioActual),
    [usuarioActual],
  );

  const [busqueda, setBusqueda] = useState("");
  const [tipoFiltro, setTipoFiltro] = useState<FiltroTipoMovimiento>("todos");
  const [bodegaFiltro, setBodegaFiltro] = useState("todas");
  const [fechaFiltro, setFechaFiltro] = useState(fechaCalendarioEcuador);
  const [orden, setOrden] = useState<OrdenMovimientos>("recientes");
  const [detalleMovimiento, setDetalleMovimiento] = useState<Movimiento | null>(
    null,
  );

  const movimientosUsuario = useMemo(() => {
    const bodegasNormalizadas = bodegasUsuario.map(normalizarTexto);
    return movimientos.filter((movimiento) => {
      const tipoNormalizado = normalizarTipoMovimiento(movimiento.tipo);

      if (tipoNormalizado === "entrada") {
        return false;
      }

      // El Responsable solo debe ver modificaciones vinculadas a sus
      // solicitudes; las ediciones administrativas de productos no se muestran.
      if (tipoNormalizado === "modificacion" && !movimiento.solicitudId) {
        return false;
      }

      const origen = normalizarTexto(movimiento.origen);
      const destino = normalizarTexto(movimiento.destino);

      return (
        bodegasNormalizadas.includes(origen) ||
        bodegasNormalizadas.includes(destino)
      );
    });
  }, [movimientos, bodegasUsuario]);

  const movimientosFiltrados = useMemo(() => {
    const texto = normalizarTexto(busqueda);

    const filtrados = movimientosUsuario.filter((movimiento) => {
      const tipoNormalizado = normalizarTipoMovimiento(movimiento.tipo);
      const contenido = normalizarTexto(
        `${obtenerTextoMovimiento(movimiento.tipo)} ${movimiento.producto} ${movimiento.origen} ${movimiento.destino} ${movimiento.usuario} ${movimiento.observacion}`,
      );

      const coincideBusqueda = texto === "" || contenido.includes(texto);
      const coincideTipo =
        tipoFiltro === "todos" || tipoNormalizado === tipoFiltro;
      const coincideBodega =
        bodegaFiltro === "todas" ||
        normalizarTexto(movimiento.origen) === normalizarTexto(bodegaFiltro) ||
        normalizarTexto(movimiento.destino) === normalizarTexto(bodegaFiltro);
      const coincideFecha =
        fechaFiltro === "" || obtenerFechaIso(movimiento.createdAt || movimiento.fecha) === fechaFiltro;

      return coincideBusqueda && coincideTipo && coincideBodega && coincideFecha;
    });

    return [...filtrados].sort((a, b) => {
      const comparacionAlfabetica = a.producto.localeCompare(b.producto, "es", {
        sensitivity: "base",
      });

      if (orden === "az") {
        return comparacionAlfabetica || obtenerFechaHoraOrden(b) - obtenerFechaHoraOrden(a);
      }

      if (orden === "za") {
        return comparacionAlfabetica * -1 || obtenerFechaHoraOrden(b) - obtenerFechaHoraOrden(a);
      }

      const comparacionFechaHora = obtenerFechaHoraOrden(b) - obtenerFechaHoraOrden(a);

      if (comparacionFechaHora !== 0) {
        return orden === "recientes"
          ? comparacionFechaHora
          : comparacionFechaHora * -1;
      }

      return comparacionAlfabetica;
    });
  }, [
    movimientosUsuario,
    busqueda,
    tipoFiltro,
    bodegaFiltro,
    fechaFiltro,
    orden,
  ]);

  const limpiarFiltros = () => {
    setBusqueda("");
    setTipoFiltro("todos");
    setBodegaFiltro("todas");
    setFechaFiltro("");
    setOrden("recientes");
  };

  const filtrosActivos =
    busqueda.trim() !== "" ||
    tipoFiltro !== "todos" ||
    bodegaFiltro !== "todas" ||
    fechaFiltro !== "" ||
    orden !== "recientes";

  const obtenerProductoMovimiento = (movimiento: Movimiento) => {
    return productos.find(
      (producto) =>
        String(producto.id) === movimiento.productoId ||
        normalizarTexto(producto.descripcion) ===
          normalizarTexto(movimiento.producto) ||
        normalizarTexto(producto.codigo) ===
          normalizarTexto(movimiento.producto),
    );
  };

  const productoDetalle = detalleMovimiento
    ? obtenerProductoMovimiento(detalleMovimiento)
    : undefined;

  return (
    <div className="pagina-admin pagina-responsable">
      <EncabezadoPagina
        titulo="Movimientos"
        descripcion="Consulta el historial relacionado con las bodegas asignadas a tu supervisión."
      />

      <section className="seccion-dashboard seccion-movimientos-sistema">
        <div className="seccion-dashboard-header solicitudes-header-simple">
          <div>
            <h2>Historial de movimientos</h2>
            <p>Solo se muestran movimientos vinculados con tus bodegas supervisadas.</p>
          </div>
        </div>

        <div className="movimientos-filtros movimientos-filtros-rol">
          <div className="buscador-input-contenedor movimientos-buscador">
            <Search size={18} />
            <input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar movimiento..."
            />
          </div>

          <CampoDesplegable
            className="filtro-tipo"
            valor={tipoFiltro}
            alCambiar={(valor) => setTipoFiltro(valor as FiltroTipoMovimiento)}
            opciones={[
              { valor: "todos", etiqueta: "Todos los tipos" },
              { valor: "transferencia", etiqueta: "Transferencias" },
              { valor: "devolucion", etiqueta: "Devoluciones" },
              { valor: "modificacion", etiqueta: "Modificaciones" },
              { valor: "baja", etiqueta: "Bajas" },
            ]}
          />

          <CampoDesplegable
            className="filtro-bodega"
            valor={bodegaFiltro}
            alCambiar={setBodegaFiltro}
            opciones={[
              { valor: "todas", etiqueta: "Todas las bodegas" },
              ...bodegasUsuario.map((bodega) => ({
                valor: bodega,
                etiqueta: limpiarNombreBodega(bodega),
              })),
            ]}
          />

          <SelectorFechaFiltro
            valor={fechaFiltro}
            alCambiar={setFechaFiltro}
            ariaLabel="Filtrar movimientos por fecha"
          />

          <CampoDesplegable
            valor={orden}
            alCambiar={(valor) => setOrden(valor as OrdenMovimientos)}
            opciones={[
              { valor: "recientes", texto: "Más recientes" },
              { valor: "antiguos", texto: "Más antiguos" },
              { valor: "az", texto: "A → Z" },
              { valor: "za", texto: "Z → A" },
            ]}
            ariaLabel="Ordenar movimientos"
            icono={orden === "za" ? ArrowUpAZ : ArrowDownAZ}
            ancho={190}
          />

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

        <div className="movimientos-tabla-rol-scroll">
          <TablaBase
            columnas={[
              "Tipo",
              "Registro",
              "Origen",
              "Destino",
              "Cantidad",
              "Atributo",
              "Fecha",
              "Acciones",
            ]}
            mensajeVacio="No existen movimientos para tus bodegas supervisadas"
          >
            {movimientosFiltrados.length > 0
              ? movimientosFiltrados.map((movimiento) => (
                  <tr key={movimiento.id}>
                    <td>
                      <span
                        className={`badge-movimiento badge-movimiento-${normalizarTipoMovimiento(movimiento.tipo)}`}
                      >
                        {obtenerTextoMovimiento(movimiento.tipo)}
                      </span>
                    </td>
                    <td>{movimiento.producto}</td>
                    <td>{limpiarNombreBodega(movimiento.origen)}</td>
                    <td>{limpiarNombreBodega(movimiento.destino)}</td>
                    <td>{movimiento.cantidad} {movimiento.unidad ? abreviarUnidad(movimiento.unidad) : ""}</td>
                    <td>
                      {productos.find(
                        (producto) =>
                          normalizarTexto(producto.descripcion) ===
                          normalizarTexto(movimiento.producto)
                      )?.tipoProducto === "no_consumible"
                        ? productos.find(
                            (producto) =>
                              normalizarTexto(producto.descripcion) ===
                              normalizarTexto(movimiento.producto)
                          )?.empresa || "No registrado"
                        : "No aplica"}
                    </td>
                    <td className="celda-fecha-movimiento">{formatearFechaMovimiento(movimiento.fecha)}</td>
                    <td>
                      <div className="acciones-tabla acciones-movimientos-rol">
                        <button
                          className="boton-icono-tabla boton-icono-alerta"
                          type="button"
                          title="Ver detalle"
                          onClick={() => setDetalleMovimiento(movimiento)}
                        >
                          !
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              : null}
          </TablaBase>
        </div>
      </section>

      {detalleMovimiento && (
      <FichaInformacion
        titulo="Detalle del movimiento"
        descripcion="Información registrada en el historial del sistema."
        codigo={productoDetalle?.codigo || "No registrado"}
        nombre={detalleMovimiento.producto}
        estado={<span className={`badge-movimiento badge-movimiento-${normalizarTipoMovimiento(detalleMovimiento.tipo)}`}>{obtenerTextoMovimiento(detalleMovimiento.tipo)}</span>}
        secciones={[
          { titulo: "Datos del movimiento", campos: [
            { etiqueta: "Código ULEAM", valor: productoDetalle?.codigoUleam || "No registrado" },
            { etiqueta: "Cantidad", valor: `${detalleMovimiento.cantidad} ${detalleMovimiento.unidad ? abreviarUnidad(detalleMovimiento.unidad) : ""}` },
            { etiqueta: "Fecha", valor: detalleMovimiento.fecha },
            { etiqueta: "Registra", valor: detalleMovimiento.usuario }
          ] },
          { titulo: "Origen y destino", campos: [
            { etiqueta: "Origen", valor: limpiarNombreBodega(detalleMovimiento.origen) },
            { etiqueta: "Destino", valor: limpiarNombreBodega(detalleMovimiento.destino) }
          ] }
        ]}
        observaciones={[
          { titulo: "Observación", contenido: limpiarObservacionMovimiento(detalleMovimiento.observacion || "") || "Sin observación" }
        ]}
        onCerrar={() => setDetalleMovimiento(null)}
      />
      )}
    </div>
  );
}

export default MovimientosResponsable;
