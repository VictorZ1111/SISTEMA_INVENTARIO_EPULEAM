import { useEffect, useEffectEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { obtenerSolicitudPorIdApi, type SolicitudBackend } from "../api/solicitudesApi";

export function useSolicitudDesdeAviso(
  abrir: (solicitud: SolicitudBackend, signal: AbortSignal) => void | Promise<void>,
  mostrarError: () => void,
) {
  const [parametros, setParametros] = useSearchParams();
  const solicitudId = parametros.get("solicitud");
  const abrirActual = useEffectEvent(abrir);
  const mostrarErrorActual = useEffectEvent(mostrarError);

  useEffect(() => {
    if (!solicitudId) return;
    const controlador = new AbortController();
    const abrirDesdeAviso = async () => {
      try {
        const solicitud = await obtenerSolicitudPorIdApi(solicitudId, controlador.signal);
        if (!controlador.signal.aborted) await abrirActual(solicitud, controlador.signal);
      } catch {
        if (!controlador.signal.aborted) mostrarErrorActual();
      } finally {
        if (!controlador.signal.aborted) {
          setParametros((actuales) => {
            const siguientes = new URLSearchParams(actuales);
            siguientes.delete("solicitud");
            return siguientes;
          }, { replace: true });
        }
      }
    };
    void abrirDesdeAviso();
    return () => controlador.abort();
  }, [solicitudId, setParametros]);
}
