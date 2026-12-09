import { clienteApi } from "./clienteApi";
import { obtenerMovimientosApi } from "./movimientosApi";

import { fechaPrestamoLocal, listarPrestamosApi, referenciaPrestamo } from "./prestamosApi";

export type PeriodoActas = "dia" | "mes" | "anio" | "rango";
export type CategoriaActa = "interna" | "recepcion" | "devolucion" | "prestamo";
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
  tipo: "entrada" | "transferencia" | "modificacion" | "baja" | "salida" | "ajuste" | "devolucion" | "prestamo" | "devolucion_prestamo";
  fechaPrevista?: string;
  receptorDevolucion?: string;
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
  if (registro.tipo === "prestamo") return "prestamo";
  if (registro.tipo === "devolucion_prestamo") return "devolucion";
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

function coincidePeriodo(filtros: FiltrosActas, fechaRegistro: string) {
  const fecha = fechaPrestamoLocal(fechaRegistro);
  if (filtros.periodo === "rango") return fecha >= filtros.fechaInicio && fecha <= filtros.fechaFin;
  return fecha.startsWith(filtros[filtros.periodo === "dia" ? "fecha" : filtros.periodo]);
}

/** Consulta de solo lectura. No crea actas ni movimientos. */
export async function consultarRegistrosActas(filtros: FiltrosActas, categoria: CategoriaActa): Promise<RegistroActa[]> {
  if (categoria === "prestamo") {
    if (filtros.tipoProducto === "consumible") return [];
    const prestamos = await listarPrestamosApi();
    return prestamos.filter(({ creadoEn }) => coincidePeriodo(filtros, creadoEn)).map((prestamo) => ({
      id: prestamo.id, tipo: "prestamo", fechaPrevista: prestamo.fechaPrevista, codigo: prestamo.codigo,
      producto: prestamo.bien, origen: prestamo.origen, destino: prestamo.destino,
      cantidad: prestamo.cantidad, unidad: prestamo.unidad, usuario: prestamo.entregante,
      usuarioId: prestamo.administradorId, createdAt: prestamo.creadoEn,
      observacion: prestamo.observacion, revertido: Boolean(prestamo.revertidoEn),
      acta: {
        rolOperador: "administrador", tipoOrigen: "inventario_general", tipoDestino: "principal",
        custodioDestino: { id: prestamo.supervisorId, nombre: prestamo.receptor },
        solicitudCodigo: referenciaPrestamo(prestamo.numero), atributos: prestamo.atributos,
      },
    }));
  }
  const params = new URLSearchParams({ periodo: filtros.periodo });
  if (filtros.periodo === "dia") params.set("fecha", filtros.fecha);
  if (filtros.periodo === "mes") params.set("mes", filtros.mes);
  if (filtros.periodo === "anio") params.set("anio", filtros.anio);
  if (filtros.periodo === "rango") {
    params.set("fechaInicio", filtros.fechaInicio);
    params.set("fechaFin", filtros.fechaFin);
  }
  if (filtros.tipoProducto !== "todos") params.set("tipoProducto", filtros.tipoProducto);

  const [reporte, idsRevertidos, prestamos] = await Promise.all([
    clienteApi.get<ReporteMovimientosApi>(`/reportes/movimientos?${params}`),
    consultarIdsRevertidos(),
    categoria === "devolucion" && filtros.tipoProducto !== "consumible" ? listarPrestamosApi() : [],
  ]);

  const registros: RegistroActa[] = reporte.data.items
    .filter((item) => item.tipo !== "devolucion_prestamo")
    .map((item) => ({ ...item, revertido: idsRevertidos.has(item.id) }))
    .filter((item) => categoriaDelRegistro(item) === categoria);
  for (const prestamo of prestamos) {
    for (const devolucion of prestamo.devoluciones ?? []) {
      if (!coincidePeriodo(filtros, devolucion.fecha)) continue;
      registros.push({
        id: devolucion.id, tipo: "devolucion_prestamo", codigo: prestamo.codigo, producto: prestamo.bien,
        cantidad: devolucion.cantidad, unidad: prestamo.unidad, origen: prestamo.destino, destino: prestamo.origen,
        usuario: prestamo.receptor, usuarioId: prestamo.supervisorId, receptorDevolucion: devolucion.administrador ?? undefined,
        observacion: devolucion.observacion, createdAt: devolucion.fecha, revertido: false,
        acta: { rolOperador: "supervisor", tipoOrigen: "principal", tipoDestino: "inventario_general",
          custodioDestino: null, solicitudCodigo: referenciaPrestamo(prestamo.numero), atributos: prestamo.atributos },
      });
    }
  }
  return registros;
}
