import type { ModalidadSolicitud, ProductoNoCatalogadoSolicitud } from "../tipos/solicitud";
import { clienteApi } from "./clienteApi";

export interface SolicitudBackend {
  modalidad?: ModalidadSolicitud;
  id: string;
  codigo: string;
  estado: "pendiente" | "parcial" | "atendida" | "rechazada";
  observacionSolicitante: string | null;
  solicitudOrigenId?: string | null;
  observacionAtencion: string | null;
  createdAt: string;
  updatedAt: string;
  atendidaAt: string | null;
  usuarioSolicitante: {
    id: string;
    nombre: string;
    correo: string;
    rol: string;
  };
  usuarioAtencion: { id: string; nombre: string; rol: string } | null;
  reversa: { id: string; motivo: string; createdAt: string } | null;
  bodegaSolicitante: { id: string; nombre: string; tipo: string };
  productosNoCatalogados?: ProductoNoCatalogadoSolicitud[];
  detalles: Array<{
    id: string;
    producto: {
      id: string;
      codigo: string;
      nombre: string;
      marca?: string | null;
      tipoProducto: string;
      atributo: string | null;
      unidad: string;
    };
    cantidadSolicitada: number;
    cantidadEntregada: number;
    cantidadRechazada: number;
    cantidadPendiente: number;
  }>;
}

export interface ProductoNoCatalogadoPayload {
  nombreSolicitado: string;
  unidad: string;
  cantidadSolicitada: number;
  observacion?: string;
}

export interface CrearSolicitudPayload {
  claveEnvio?: string;
  modalidad?: ModalidadSolicitud;
  solicitudBaseId?: string;
  bodegaSolicitanteId: string;
  observacionSolicitante?: string;
  detalles: Array<{
    productoId: string;
    cantidadSolicitada: number;
  }>;
  productosNoCatalogados?: ProductoNoCatalogadoPayload[];
}

export interface AtenderSolicitudPayload {
  versionEsperada?: string;
  fechaPrevista?: string;
  detalles: Array<{
    detalleId: string;
    cantidadEntregada: number;
    cantidadRechazada: number;
  }>;
  observacionAtencion?: string;
}

export async function obtenerSolicitudesApi(esAdministrador: boolean, signal?: AbortSignal) {
  const ruta = esAdministrador ? "/solicitudes" : "/solicitudes/mias";
  const { data } = await clienteApi.get<SolicitudBackend[]>(ruta, { signal });
  return data;
}

export async function obtenerSolicitudPorIdApi(id: string, signal?: AbortSignal) {
  const { data } = await clienteApi.get<SolicitudBackend>(`/solicitudes/${encodeURIComponent(id)}`, { signal });
  return data;
}

export async function obtenerSolicitudesRecibidasApi(signal?: AbortSignal) {
  const { data } = await clienteApi.get<SolicitudBackend[]>("/solicitudes/recibidas", { signal });
  return data;
}

export async function crearSolicitudApi(payload: CrearSolicitudPayload) {
  const { data } = await clienteApi.post<SolicitudBackend>("/solicitudes", payload);
  return data;
}

type EditarSolicitudPayload = Omit<CrearSolicitudPayload, "solicitudBaseId" | "productosNoCatalogados" | "claveEnvio"> & {
  productosNoCatalogados?: Array<ProductoNoCatalogadoPayload & { id?: string }>;
};

export async function editarSolicitudApi(id: string, payload: EditarSolicitudPayload) {
  const { data } = await clienteApi.patch<SolicitudBackend>(`/solicitudes/${id}`, payload);
  return data;
}

export async function rechazarSolicitudApi(
  id: string,
  observacionAtencion: string,
  versionEsperada?: string,
) {
  const { data } = await clienteApi.post<SolicitudBackend>(
    `/solicitudes/${id}/rechazar`,
    { observacionAtencion, versionEsperada },
  );

  return data;
}

interface ProductoParaVincular {
  id: string;
  codigo: string;
  nombre: string;
  unidad: string;
}

export async function obtenerProductosParaVincularApi() {
  const { data } = await clienteApi.get<ProductoParaVincular[]>("/productos/activos");
  return data;
}

export async function vincularBienSolicitudApi(solicitudId: string, bienId: string, productoId: string) {
  const { data } = await clienteApi.post<SolicitudBackend>(
    `/solicitudes/${solicitudId}/bienes-no-registrados/${bienId}/vincular`,
    { productoId },
  );
  return data;
}

export async function atenderSolicitudApi(
  id: string,
  payload: AtenderSolicitudPayload,
) {
  const { data } = await clienteApi.post<SolicitudBackend>(
    `/solicitudes/${id}/atender`,
    payload,
  );

  return data;
}

export async function revertirSolicitudApi(id: string, motivo: string) {
  const { data } = await clienteApi.post<SolicitudBackend>(
    `/solicitudes/${id}/revertir`,
    { motivo },
  );

  return data;
}

export interface SolicitarAbastecimientoPayload {
  detalles: Array<{ detalleId: string; cantidadSolicitada: number }>;
  observacionSolicitante?: string;
}

export async function solicitarAbastecimientoApi(id: string, payload: SolicitarAbastecimientoPayload) {
  const { data } = await clienteApi.post<SolicitudBackend>(`/solicitudes/${id}/abastecer`, payload);
  return data;
}

export async function obtenerAbastecimientosApi(id: string) {
  const { data } = await clienteApi.get<SolicitudBackend[]>(`/solicitudes/${id}/abastecimientos`);
  return data;
}
