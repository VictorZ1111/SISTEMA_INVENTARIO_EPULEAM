import { clienteApi } from "./clienteApi";
import { obtenerMovimientosApi } from "./movimientosApi";

export type PeriodoActas = "dia" | "mes" | "anio" | "rango";
export type CategoriaActa = "interna" | "recepcion" | "devolucion";
export type TipoBienActa = "todos" | "consumible" | "no_consumible";

export interface FiltrosActas {
  periodo: PeriodoActas;
  fecha: string;
  mes: string;
  anio: string;
  fechaInicio: string;
  fechaFin: string;
  tipoProducto: TipoBienActa;
}

export interface RegistroActa {
  id: string;
  tipo: "entrada" | "transferencia" | "modificacion" | "baja" | "salida" | "ajuste" | "devolucion";
  codigo: string | null;
  producto: string;
  origen: string;
  destino: string;
  cantidad: number;
  unidad: string | null;
  usuario: string;
  usuarioId: string;
  acta: {
    rolOperador: "administrador" | "supervisor" | "responsable";
    tipoOrigen: string | null;
    tipoDestino: string | null;
    custodioDestino: { id: string; nombre: string } | null;
    solicitudCodigo: string | null;
    atributos: {
      serie: string | null;
      modelo: string | null;
      marca: string | null;
      material: string | null;
      color: string | null;
      procedencia: string | null;
    };
  };
  createdAt: string;
  observacion: string;
  revertido: boolean;
}

interface ReporteMovimientosApi {
  items: Array<Omit<RegistroActa, "revertido">>;
}

export async function consultarIdsRevertidos() {
  const movimientos = await obtenerMovimientosApi(true);
  return new Set(movimientos.map((movimiento) => movimiento.movimientoOriginalId).filter(Boolean));
}

export function categoriaDelRegistro(registro: RegistroActa): CategoriaActa | null {
  const { tipoOrigen, tipoDestino, rolOperador } = registro.acta;
  if (registro.tipo === "entrada" && tipoDestino === "inventario_general" && rolOperador === "administrador") {
    return "interna";
  }
  if (registro.tipo === "transferencia" && tipoOrigen === "inventario_general" &&
      tipoDestino === "stock_supervisor" && rolOperador === "administrador") return "recepcion";
  if (registro.tipo === "devolucion" && tipoDestino === "inventario_general" && rolOperador === "supervisor") {
    return "devolucion";
  }
  return null;
}

/** Consulta de solo lectura. No crea actas ni movimientos. */
export async function consultarRegistrosActas(filtros: FiltrosActas): Promise<RegistroActa[]> {
  const params = new URLSearchParams({ periodo: filtros.periodo });
  if (filtros.periodo === "dia") params.set("fecha", filtros.fecha);
  if (filtros.periodo === "mes") params.set("mes", filtros.mes);
  if (filtros.periodo === "anio") params.set("anio", filtros.anio);
  if (filtros.periodo === "rango") {
    params.set("fechaInicio", filtros.fechaInicio);
    params.set("fechaFin", filtros.fechaFin);
  }
  if (filtros.tipoProducto !== "todos") params.set("tipoProducto", filtros.tipoProducto);

  const [reporte, idsRevertidos] = await Promise.all([
    clienteApi.get<ReporteMovimientosApi>(`/reportes/movimientos?${params}`),
    consultarIdsRevertidos(),
  ]);

  return reporte.data.items
    .map((item) => ({ ...item, revertido: idsRevertidos.has(item.id) }))
    .filter((item) => categoriaDelRegistro(item) !== null);
}
