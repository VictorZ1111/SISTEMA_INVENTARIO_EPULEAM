import axios from "axios";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { obtenerProductosParaVincularApi, vincularBienSolicitudApi, type SolicitudBackend } from "../api/solicitudesApi";
import CampoDesplegable from "./CampoDesplegable";
import type { ProductoNoCatalogadoSolicitud } from "../tipos/solicitud";
import { normalizarNombreBienSolicitado } from "../utilidades/normalizarNombreBien";
import TablaBase from "./TablaBase";
import "../estilos/solicitudes-detalle.css";

const formatoCantidad = new Intl.NumberFormat("es-EC", { maximumFractionDigits: 3, useGrouping: false });
export const formatearCantidadSolicitud = (cantidad: number) => formatoCantidad.format(cantidad);

export interface BienDetalleSolicitud {
  id: string;
  nombre: string;
  atributo: string;
  unidad: string;
  cantidad: number;
  entregado: number;
  rechazado: number;
  pendiente: number;
  disponible?: number;
}

export function GrupoBienesSolicitud({ titulo, children }: { titulo: string; children: ReactNode }) {
  return <section className="solicitud-detalle-grupo"><h3>{titulo}</h3>{children}</section>;
}

interface VinculacionSolicitud {
  solicitudId: string;
  alVincular: (solicitud: SolicitudBackend) => void;
}

function SelectorVinculacion({ bien, vinculacion, alCerrar }: {
  bien: ProductoNoCatalogadoSolicitud;
  vinculacion: VinculacionSolicitud;
  alCerrar: () => void;
}) {
  const [productos, setProductos] = useState<Awaited<ReturnType<typeof obtenerProductosParaVincularApi>>>([]);
  const [productoId, setProductoId] = useState("");
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const montado = useRef(false);

  useEffect(() => {
    montado.current = true;
    void obtenerProductosParaVincularApi().then((resultado) => {
      if (montado.current) setProductos(resultado.filter((producto) => producto.unidad === bien.unidad));
    }).catch(() => {
      if (montado.current) setError("No se pudieron cargar los productos del inventario.");
    }).finally(() => {
      if (montado.current) setCargando(false);
    });
    return () => { montado.current = false; };
  }, [bien.unidad]);

  const vincular = async () => {
    if (!productoId || guardando) return;
    setGuardando(true);
    setError("");
    try {
      const resultado = await vincularBienSolicitudApi(vinculacion.solicitudId, bien.id, productoId);
      if (montado.current) {
        vinculacion.alVincular(resultado);
        alCerrar();
      }
    } catch (e) {
      const mensaje: unknown = axios.isAxiosError(e) ? e.response?.data?.message : null;
      if (montado.current) setError(typeof mensaje === "string" ? mensaje : "No se pudo vincular el bien.");
    } finally {
      if (montado.current) setGuardando(false);
    }
  };

  return (
    <div className="solicitud-aviso-manual solicitud-selector-vinculacion">
      <strong>Vincular {bien.nombreSolicitado}</strong>
      <CampoDesplegable
        valor={productoId}
        alCambiar={setProductoId}
        opciones={productos.map((producto) => ({ valor: producto.id, texto: `${producto.codigo} · ${producto.nombre}` }))}
        placeholder={cargando ? "Cargando productos…" : "Selecciona un bien del inventario"}
        ariaLabel={`Producto para vincular a ${bien.nombreSolicitado}`}
        deshabilitado={cargando || guardando || productos.length === 0}
        mostrarIconoFiltro={false}
      />
      {!cargando && !error && productos.length === 0 && <p role="status">No hay bienes activos con la misma medida.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="acciones-tabla">
        <button type="button" className="boton-secundario" onClick={alCerrar} disabled={guardando}>Cancelar</button>
        <button type="button" className="boton-principal" onClick={() => void vincular()} disabled={!productoId || guardando}>
          {guardando ? "Vinculando…" : "Confirmar vínculo"}
        </button>
      </div>
    </div>
  );
}

export function BienesNoRegistradosSolicitud({ items, abreviarUnidad, avisoPendiente, vinculacion }: {
  items: ProductoNoCatalogadoSolicitud[];
  avisoPendiente?: string;
  abreviarUnidad: (unidad?: string) => string;
  vinculacion?: VinculacionSolicitud;
}) {
  const [bienSeleccionadoId, setBienSeleccionadoId] = useState("");
  const bienSeleccionado = items.find((item) => item.id === bienSeleccionadoId && item.estado === "pendiente");
  const mostrarAcciones = Boolean(vinculacion && items.some((item) => item.estado === "pendiente"));
  if (!items.length) return null;
  return (
    <GrupoBienesSolicitud titulo="Bienes no registrados en inventario">
      <TablaBase columnas={["Bien solicitado", "Medida", "Cantidad", "Estado", ...(mostrarAcciones ? ["Acciones"] : [])]}>
        {items.map(item => (
          <tr key={item.id}>
            <td>{normalizarNombreBienSolicitado(item.nombreSolicitado)}{item.observacion && <small className="solicitud-manual-etiqueta">{item.observacion}</small>}</td>
            <td>{abreviarUnidad(item.unidad)}</td>
            <td>{formatearCantidadSolicitud(item.cantidadSolicitada)}</td>
            <td><span className={`badge-solicitud badge-solicitud-${item.estado === "rechazado" ? "rechazada" : item.estado === "vinculado" ? "atendida" : "pendiente"}`}>
              {item.estado === "rechazado" ? "Rechazado" : item.estado === "vinculado" ? "Vinculado" : "Pendiente de revisión"}
            </span>{item.nombreProductoVinculado && <small className="solicitud-manual-etiqueta">{item.nombreProductoVinculado}</small>}</td>
            {mostrarAcciones && <td>{item.estado === "pendiente" && (
              <button type="button" className="boton-secundario" aria-label={`Vincular ${item.nombreSolicitado}`}
                onClick={() => setBienSeleccionadoId(item.id)} disabled={Boolean(bienSeleccionado)}>
                Vincular
              </button>
            )}</td>}
          </tr>
        ))}
      </TablaBase>
      {vinculacion && bienSeleccionado && (
        <SelectorVinculacion key={bienSeleccionado.id} bien={bienSeleccionado} vinculacion={vinculacion}
          alCerrar={() => setBienSeleccionadoId("")} />
      )}
      {avisoPendiente && items.some(item => item.estado === "pendiente") && <p className="solicitud-aviso-manual" role="status">{avisoPendiente}</p>}
    </GrupoBienesSolicitud>
  );
}

export default function TablasDetalleSolicitud({ bienes, manuales, abreviarUnidad, mostrarDisponible = false }: {
  bienes: BienDetalleSolicitud[];
  manuales: ProductoNoCatalogadoSolicitud[];
  abreviarUnidad: (unidad?: string) => string;
  mostrarDisponible?: boolean;
}) {
  const mostrarHistorial = bienes.some(item => item.entregado > 0 || item.rechazado > 0);
  return <div className="solicitud-detalle-grupos">
    {bienes.length > 0 && <GrupoBienesSolicitud titulo="Bienes del inventario">
      <TablaBase columnas={["Bien solicitado", "Atributo", "Medida", "Cantidad", ...(mostrarHistorial ? ["Entregado", "Rechazado", "Pendiente"] : []), ...(mostrarDisponible ? ["Disponible"] : []), "Estado"]}>
        {bienes.map(item => {
          const estado = item.pendiente > 0 ? (item.entregado > 0 || item.rechazado > 0 ? "Parcial" : "Pendiente") : item.entregado > 0 && item.rechazado > 0 ? "Entregado / Rechazado" : item.rechazado > 0 ? "Rechazado" : item.entregado > 0 ? "Entregado" : "Cerrado";
          const clase = estado === "Pendiente" ? "pendiente" : estado === "Parcial" || estado === "Entregado / Rechazado" ? "parcial" : estado === "Rechazado" ? "rechazada" : "atendida";
          return <tr key={item.id}>
            <td>{item.nombre}</td><td>{item.atributo}</td><td>{abreviarUnidad(item.unidad)}</td>
            <td>{formatearCantidadSolicitud(item.cantidad)}</td>{mostrarHistorial && <><td>{formatearCantidadSolicitud(item.entregado)}</td><td>{formatearCantidadSolicitud(item.rechazado)}</td><td>{formatearCantidadSolicitud(item.pendiente)}</td></>}
            {mostrarDisponible && <td>{formatearCantidadSolicitud(item.disponible ?? 0)}</td>}
            <td><span className={`badge-solicitud badge-solicitud-${clase}`}>{estado}</span></td>
          </tr>;
        })}
      </TablaBase>
    </GrupoBienesSolicitud>}
    <BienesNoRegistradosSolicitud items={manuales} abreviarUnidad={abreviarUnidad} />
  </div>;
}
