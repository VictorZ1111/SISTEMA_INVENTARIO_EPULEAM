import { clienteApi } from "./clienteApi";

export interface AvisoSolicitud {
  id: string;
  solicitudId: string | null;
  codigo: string | null;
  solicitante: string | null;
  evento:
    | "nueva_responsable" | "nueva_supervisor" | "editada_responsable" | "editada_supervisor"
    | "parcial" | "atendida" | "rechazada" | "pendientes_rechazados" | "abastecimiento"
    | "codigo_actualizado" | "horario_actualizado" | "rol_actualizado" | "cuenta_reactivada"
    | "solicitudes_restringidas" | "solicitudes_habilitadas" | "correo_actualizado";
  createdAt: string;
  leidaAt: string | null;
}

export async function obtenerAvisosSolicitudes(pagina: number, signal?: AbortSignal) {
  const { data } = await clienteApi.get<{ items: AvisoSolicitud[]; noLeidas: number; hayMas: boolean }>(
    "/notificaciones/solicitudes", { params: { pagina }, signal, timeout: 10_000 },
  );
  return data;
}

export async function marcarAvisoSolicitudLeido(id: string, signal?: AbortSignal) {
  await clienteApi.patch(`/notificaciones/solicitudes/${id}/leida`, undefined, { signal });
}

export async function marcarTodosLosAvisosLeidos() {
  await clienteApi.patch("/notificaciones/solicitudes/leidas");
}
