import { obtenerNumeroReporte } from "../api/numerosDocumentosApi";
import { ocultarReferenciaSolicitud } from "./referenciasInternas";
import type { Movimiento } from "../tipos/movimiento";
import { descargarPdfInstitucional } from "./pdfInstitucional";

const NOMBRES_TIPO: Record<Movimiento["tipo"], string> = {
  entrada: "Entrada", transferencia: "Transferencia", modificacion: "Modificación",
  baja: "Baja", salida: "Salida", ajuste: "Ajuste", devolucion: "Devolución", prestamo: "Préstamo",
  devolucion_prestamo: "Devolución de préstamo",
};

/**
 * Genera el PDF individual con los datos REALES del movimiento.
 * No altera existencias, no crea operaciones ni atribuye firmas.
 */
export async function generarReporteMovimientoPdf(movimiento: Movimiento, abreviarUnidad: (codigo?: string) => string): Promise<void> {
  try {
    const referencia = await obtenerNumeroReporte();
    await descargarPdfInstitucional({
    titulo: "REPORTE DE MOVIMIENTO",
    referencia,
    fecha: movimiento.fecha || movimiento.createdAt || "No registrada",
    tipoDocumento: `Tipo: ${NOMBRES_TIPO[movimiento.tipo] || movimiento.tipo}`,
    campos: [
      { etiqueta: "Código del bien", valor: movimiento.codigoProducto || "No registrado" },
      { etiqueta: "Bien", valor: movimiento.producto },
      { etiqueta: "Origen", valor: movimiento.origen },
      { etiqueta: "Destino", valor: movimiento.destino },
      { etiqueta: "Registrado por", valor: movimiento.usuario },
    ],
    tabla: {
      columnas: ["Tipo de movimiento", "Bien o material", "Cantidad"],
      anchos: [1.5, 2.7, 0.8],
      filas: [[NOMBRES_TIPO[movimiento.tipo] || movimiento.tipo, movimiento.producto, `${movimiento.cantidad} ${movimiento.unidad ? abreviarUnidad(movimiento.unidad) : ""}`.trim()]],
    },
    observacion: ocultarReferenciaSolicitud(movimiento.observacion ?? "") || "Sin observación registrada.",
    firmaEntrega: "Registro por validar",
    firmaRecibe: "Recepción por validar",
  }, `${referencia}.pdf`);
  } catch {
    window.alert("No se pudo generar el reporte PDF del movimiento. Inténtalo nuevamente.");
  }
}
