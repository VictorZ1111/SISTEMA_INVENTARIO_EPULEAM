import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, RefreshCw, X } from "lucide-react";
import { createPortal } from "react-dom";
import {
  marcarAvisoSolicitudLeido, marcarTodosLosAvisosLeidos, obtenerAvisosSolicitudes, type AvisoSolicitud,
} from "../api/notificacionesSolicitudesApi";
import UleamLoader from "./UleamLoader";
import "../estilos/notificaciones.css";

const mensajes: Record<AvisoSolicitud["evento"], [titulo: string, cuerpo: string]> = {
  nueva_responsable: ["Nueva solicitud", "Tienes una solicitud pendiente de"],
  nueva_supervisor: ["Nueva solicitud", "Tienes una solicitud pendiente de"],
  editada_responsable: ["Solicitud editada", "ha actualizado su solicitud."],
  editada_supervisor: ["Solicitud editada", "ha actualizado su solicitud."],
  parcial: ["Solicitud atendida parcialmente", "Tu solicitud ha sido atendida parcialmente."],
  atendida: ["Solicitud atendida", "Tu solicitud ha sido atendida."],
  rechazada: ["Solicitud rechazada", "Tu solicitud ha sido rechazada."],
  pendientes_rechazados: ["Saldo pendiente rechazado", "Se rechazó el saldo pendiente de tu solicitud."],
  abastecimiento: ["Abastecimiento de bienes", "Has recibido nuevos bienes."],
  codigo_actualizado: ["Código actualizado", "Tu código de acceso ha sido actualizado."],
  horario_actualizado: ["Horario actualizado", "Tu horario de solicitudes ha sido actualizado."],
  rol_actualizado: ["Rol actualizado", "Tu rol dentro del sistema ha sido actualizado."],
  cuenta_reactivada: ["Cuenta habilitada", "Tu cuenta ha sido habilitada nuevamente."],
  solicitudes_restringidas: ["Solicitudes restringidas temporalmente", "Tus solicitudes han sido restringidas temporalmente."],
  solicitudes_habilitadas: ["Solicitudes habilitadas temporalmente", "Tus solicitudes han sido habilitadas temporalmente."],
  correo_actualizado: ["Correo institucional actualizado", "Tu correo institucional ha sido actualizado."],
};

function cuerpoAviso(aviso: AvisoSolicitud) {
  const [, cuerpo] = mensajes[aviso.evento];
  if (aviso.evento === "nueva_responsable" || aviso.evento === "nueva_supervisor") {
    return aviso.solicitante ? `${cuerpo} ${aviso.solicitante}.` : "Tienes una solicitud pendiente.";
  }
  if (aviso.evento === "editada_responsable" || aviso.evento === "editada_supervisor") {
    return aviso.solicitante ? `${aviso.solicitante} ${cuerpo}` : "Una solicitud pendiente ha sido actualizada.";
  }
  return cuerpo;
}

const fechaAviso = new Intl.DateTimeFormat("es-EC", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Guayaquil",
});

export default function CampanaNotificaciones({ rol, actualizarAcceso }: {
  rol: "admin" | "supervisor" | "responsable";
  actualizarAcceso: () => Promise<void>;
}) {
  const navegar = useNavigate();
  const botonCampana = useRef<HTMLButtonElement>(null);
  const contenedor = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const carga = useRef<AbortController | null>(null);
  const actualizacionManual = useRef(false);
  const [abierta, setAbierta] = useState(false);
  const [actualizando, setActualizando] = useState(false);
  const [estadoActualizacion, setEstadoActualizacion] = useState("");
  const [posicion, setPosicion] = useState({ top: 0, right: 0 });
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState({ items: [] as AvisoSolicitud[], noLeidas: 0, hayMas: false });
  const [cargada, setCargada] = useState(false);
  const [error, setError] = useState("");
  const [abriendo, setAbriendo] = useState(false);

  const recargar = useCallback(async () => {
    carga.current?.abort();
    const controlador = new AbortController();
    carga.current = controlador;
    try {
      const resultado = await obtenerAvisosSolicitudes(pagina, controlador.signal);
      if (controlador.signal.aborted) return;
      setDatos(resultado);
      setError("");
      return true;
    } catch {
      if (!controlador.signal.aborted) setError("No se pudieron consultar las notificaciones.");
      return false;
    } finally {
      if (!controlador.signal.aborted) setCargada(true);
    }
  }, [pagina]);

  useEffect(() => {
    const actualizar = () => { if (!document.hidden && !actualizacionManual.current) void recargar(); };
    actualizar();
    const intervalo = window.setInterval(actualizar, 30_000);
    window.addEventListener("focus", actualizar);
    document.addEventListener("visibilitychange", actualizar);
    return () => {
      carga.current?.abort();
      window.clearInterval(intervalo);
      window.removeEventListener("focus", actualizar);
      document.removeEventListener("visibilitychange", actualizar);
    };
  }, [recargar]);

  useEffect(() => {
    if (!abierta) return;
    const posicionar = () => {
      const rect = contenedor.current?.getBoundingClientRect();
      if (!rect) return;
      setPosicion({ top: Math.max(8, rect.bottom + 8), right: Math.max(12, window.innerWidth - rect.right) });
    };
    const fuera = (evento: PointerEvent) => {
      if (evento.target instanceof Node &&
          !contenedor.current?.contains(evento.target) && !panel.current?.contains(evento.target)) setAbierta(false);
    };
    const escape = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") {
        setAbierta(false);
        botonCampana.current?.focus();
      }
    };
    posicionar();
    const contenido = contenedor.current?.closest(".uleam-apartado-contenido");
    const observador = new ResizeObserver(posicionar);
    if (contenido) observador.observe(contenido);
    window.addEventListener("resize", posicionar);
    window.addEventListener("scroll", posicionar, true);
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", escape);
    return () => {
      observador.disconnect();
      window.removeEventListener("resize", posicionar);
      window.removeEventListener("scroll", posicionar, true);
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", escape);
    };
  }, [abierta]);

  const abrirAviso = async (aviso: AvisoSolicitud) => {
    setAbriendo(true);
    try {
      if (!aviso.leidaAt) await marcarAvisoSolicitudLeido(aviso.id);
      if (aviso.solicitudId || aviso.evento === "abastecimiento") {
        setAbierta(false);
        navegar(aviso.solicitudId
          ? `/${rol}/solicitudes?solicitud=${encodeURIComponent(aviso.solicitudId)}`
          : "/supervisor/stock");
      }
      void recargar();
    } catch {
      setError("No se pudo abrir la notificación. Inténtalo nuevamente.");
    } finally {
      setAbriendo(false);
    }
  };

  const marcarTodas = async () => {
    setAbriendo(true);
    try {
      await marcarTodosLosAvisosLeidos();
      await recargar();
    } catch {
      setError("No se pudieron marcar las notificaciones como leídas.");
    } finally {
      setAbriendo(false);
    }
  };

  const actualizar = async () => {
    if (actualizacionManual.current) return;
    actualizacionManual.current = true;
    setActualizando(true);
    setEstadoActualizacion("");

    try {
      const [avisos, acceso] = await Promise.allSettled([
        recargar(),
        actualizarAcceso(),
        new Promise<void>((resolver) => window.setTimeout(resolver, 650)),
      ]);
      setEstadoActualizacion(avisos.status === "fulfilled" && avisos.value && acceso.status === "fulfilled"
        ? "Notificaciones y acceso actualizados." : "No se pudo completar la actualización. Vuelve a intentarlo.");
    } finally {
      actualizacionManual.current = false;
      setActualizando(false);
    }
  };

  return (
    <div className="notificaciones-barra" ref={contenedor}>
      <button
        ref={botonCampana}
        className="notificaciones-campana"
        type="button"
        aria-label={datos.noLeidas ? `Notificaciones (${datos.noLeidas} sin leer)` : "Notificaciones"}
        aria-expanded={abierta}
        disabled={actualizando}
        onClick={() => {
          setAbierta(!abierta);
          if (!abierta) {
            if (pagina !== 1) setPagina(1);
            else void recargar();
          }
        }}
      >
        <Bell size={20} aria-hidden="true" />
        {datos.noLeidas > 0 && <span aria-hidden="true">{datos.noLeidas > 99 ? "99+" : datos.noLeidas}</span>}
      </button>
      <button className="notificaciones-campana" type="button"
        title="Actualizar notificaciones y acceso" aria-label="Actualizar notificaciones y acceso"
        disabled={actualizando} onClick={() => void actualizar()}>
        <RefreshCw size={19} aria-hidden="true" className={actualizando ? "notificaciones-girando" : undefined} />
      </button>
      <span className="notificaciones-estado" role="status">{estadoActualizacion}</span>
      {actualizando && createPortal(
        <div className="notificaciones-carga-manual">
          <UleamLoader texto="Actualizando notificaciones y acceso…" size={120} />
        </div>,
        document.body,
      )}
      {abierta && createPortal(
        <section ref={panel} className="notificaciones-panel" style={posicion} aria-label="Notificaciones del sistema">
          <div className="notificaciones-titulo">
            <h2>Notificaciones</h2>
            <button type="button" aria-label="Cerrar notificaciones" onClick={() => {
              setAbierta(false);
              botonCampana.current?.focus();
            }}><X size={18} /></button>
          </div>
          {datos.noLeidas > 0 && (
            <button type="button" className="notificaciones-enlace" disabled={abriendo} onClick={() => void marcarTodas()}>
              Marcar todas como leídas
            </button>
          )}
          {error && <p className="notificaciones-mensaje" role="alert">{error}</p>}
          {!error && datos.items.length === 0 && (
            <p className="notificaciones-mensaje">{cargada ? "Todavía no tienes notificaciones." : "Cargando notificaciones…"}</p>
          )}
          <ul className="notificaciones-lista">
            {datos.items.map((aviso) => (
              <li key={aviso.id}>
                <button className={!aviso.leidaAt ? "notificaciones-sin-leer" : undefined}
                  type="button" disabled={abriendo} onClick={() => void abrirAviso(aviso)}>
                  <strong>{mensajes[aviso.evento][0]}</strong>
                  <span>{cuerpoAviso(aviso)}</span>
                  {aviso.codigo && <small>{aviso.codigo}</small>}
                  <time dateTime={aviso.createdAt}>{fechaAviso.format(new Date(aviso.createdAt))}</time>
                </button>
              </li>
            ))}
          </ul>
          {(pagina > 1 || datos.hayMas) && (
            <div className="notificaciones-paginacion">
              {pagina > 1 && (
                <button type="button" className="notificaciones-enlace" onClick={() => setPagina(pagina - 1)}>Anteriores</button>
              )}
              {datos.hayMas && (
                <button type="button" className="notificaciones-enlace" onClick={() => setPagina(pagina + 1)}>Ver más notificaciones</button>
              )}
            </div>
          )}
        </section>,
        document.body,
      )}
    </div>
  );
}
