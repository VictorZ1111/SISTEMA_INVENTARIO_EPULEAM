import { Menu } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import logoEpuleam from "../assets/logos/LOGO_EP2.png";
import CargaApartado from "../componentes/CargaApartado";
import BarraLateral from "../componentes/BarraLateral";
import { useAuth } from "../contexto/AuthContext";
import { CargaApartadoContext } from "../contexto/CargaApartadoContext";
import { estaDentroDeHorario } from "../tipos/horarioAcceso";
import "../estilos/layout.css";
import "../estilos/sidebar.css";
import "../estilos/dashboard.css";
import "../estilos/mejorasInterfaz5B5.css";
import "../estilos/tablas-desplazamiento.css";

interface Props {
  children: ReactNode;
}

// Al abrir un apartado, el logo se dibuja dentro de su zona de contenido.
// El contenido ya está montado mientras tanto: los datos se consultan en paralelo.
const TIEMPO_VISUAL_APARTADO_MS = 1650;

function LayoutPrincipal({ children }: Props) {
  const { pathname } = useLocation();
  const { usuarioActual, actualizarAccesoSolicitudes } = useAuth();
  const [momentoActual, setMomentoActual] = useState(Date.now());
  const hastaMs = usuarioActual?.accesoTemporalHasta
    ? new Date(usuarioActual.accesoTemporalHasta).getTime()
    : 0;
  const excepcionVigente = Number.isFinite(hastaMs) && hastaMs > momentoActual;
  const solicitudesRestringidas = excepcionVigente && usuarioActual?.accesoTemporalPermitido === false;
  const solicitudesHabilitadas = excepcionVigente && usuarioActual?.accesoTemporalPermitido === true;
  const horario = usuarioActual?.horarioAcceso ?? null;
  const esUsuarioSolicitante = usuarioActual?.rol === "responsable" || usuarioActual?.rol === "supervisor";
  const fueraDeHorario = esUsuarioSolicitante && !solicitudesRestringidas && !solicitudesHabilitadas &&
    horario !== null && !estaDentroDeHorario(horario, new Date(momentoActual));
  const minutosRestantes = Math.max(1, Math.ceil((hastaMs - momentoActual) / 60_000));
  const duracionRestante = minutosRestantes >= 60
    ? `${Math.floor(minutosRestantes / 60)} h ${String(minutosRestantes % 60).padStart(2, "0")} min`
    : `${minutosRestantes} min`;
  const [rutaLista, setRutaLista] = useState("");
  const [cargaManual, setCargaManual] = useState<{ ruta: string } | null>(null);
  const [rutaMenuAbierto, setRutaMenuAbierto] = useState<string | null>(null);
  const botonMenuRef = useRef<HTMLButtonElement>(null);
  const menuMovilAbierto = rutaMenuAbierto === pathname;
  const mostrandoLoader = rutaLista !== pathname || cargaManual?.ruta === pathname;

  async function ejecutarConCarga<T>(operacion: () => Promise<T>): Promise<T> {
    const carga = { ruta: pathname };
    setCargaManual(carga);
    const tiempoVisual = new Promise<void>((resolver) => {
      window.setTimeout(resolver, TIEMPO_VISUAL_APARTADO_MS);
    });

    try {
      return await operacion();
    } finally {
      await tiempoVisual;
      setCargaManual((actual) => actual === carga ? null : actual);
    }
  }

  useEffect(() => {
    const temporizador = window.setTimeout(() => {
      setRutaLista(pathname);
    }, TIEMPO_VISUAL_APARTADO_MS);
    return () => window.clearTimeout(temporizador);
  }, [pathname]);

  useEffect(() => {
    if (!menuMovilAbierto) return;
    const overflowPrevio = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const desktop = window.matchMedia("(min-width: 901px)");
    const cerrarAlAgrandar = () => {
      if (desktop.matches) setRutaMenuAbierto(null);
    };
    const cerrarConEscape = (evento: KeyboardEvent) => {
      if (evento.key !== "Escape") return;
      setRutaMenuAbierto(null);
      botonMenuRef.current?.focus();
    };
    desktop.addEventListener("change", cerrarAlAgrandar);
    window.addEventListener("keydown", cerrarConEscape);
    return () => {
      document.body.style.overflow = overflowPrevio;
      desktop.removeEventListener("change", cerrarAlAgrandar);
      window.removeEventListener("keydown", cerrarConEscape);
    };
  }, [menuMovilAbierto]);

  useEffect(() => {
    if (!esUsuarioSolicitante) return;
    const actualizar = () => setMomentoActual(Date.now());
    actualizar();
    const reloj = window.setInterval(actualizar, 15_000);
    return () => window.clearInterval(reloj);
  }, [esUsuarioSolicitante, usuarioActual?.accesoTemporalHasta]);

  useEffect(() => {
    if (!esUsuarioSolicitante) return;
    const sincronizar = () => {
      if (!document.hidden) void actualizarAccesoSolicitudes().catch(() => undefined);
    };
    sincronizar();
    const intervalo = window.setInterval(sincronizar, 15_000);
    window.addEventListener("focus", sincronizar);
    document.addEventListener("visibilitychange", sincronizar);
    return () => {
      window.clearInterval(intervalo);
      window.removeEventListener("focus", sincronizar);
      document.removeEventListener("visibilitychange", sincronizar);
    };
  }, [esUsuarioSolicitante, actualizarAccesoSolicitudes]);

  return (
    <div className="layout-principal">
      <header className="barra-movil">
        <button
          type="button"
          ref={botonMenuRef}
          className="barra-movil-menu"
          onClick={() => setRutaMenuAbierto((actual) => (actual === pathname ? null : pathname))}
          aria-label={menuMovilAbierto ? "Cerrar menú de navegación" : "Abrir menú de navegación"}
          aria-expanded={menuMovilAbierto}
          aria-controls="barra-lateral-navegacion"
        >
          <Menu size={22} aria-hidden="true" />
        </button>

        <div className="barra-movil-marca">
          <img
            src={logoEpuleam}
            alt="EPULEAM"
            className="barra-movil-logo"
          />
          <span>Sistema de Inventario</span>
        </div>
      </header>

      <BarraLateral
        abiertoMovil={menuMovilAbierto}
        alCerrarMovil={() => {
          setRutaMenuAbierto(null);
          botonMenuRef.current?.focus();
        }}
      />

      <main className="contenido-principal">
        {mostrandoLoader && <CargaApartado />}
        <div className={mostrandoLoader ? "uleam-apartado-contenido uleam-apartado-contenido--espera" : "uleam-apartado-contenido"}>
          {esUsuarioSolicitante && (solicitudesRestringidas || solicitudesHabilitadas || fueraDeHorario) && (
            <div
              key={`${pathname}-${solicitudesRestringidas ? "restringidas" : solicitudesHabilitadas ? "habilitadas" : "fuera-de-horario"}`}
              className={`aviso-restriccion-solicitudes${solicitudesHabilitadas ? " aviso-restriccion-solicitudes--habilitado" : ""}`}
              role="note"
            >
              {solicitudesRestringidas ? (
                <span>
                  <strong>Solicitudes restringidas temporalmente:</strong>{" "}
                  El administrador restringió tus solicitudes por 2 horas. Ponte en contacto con él.{" "}
                  <span className="aviso-restriccion-solicitudes__tiempo">Tiempo restante: <strong>{duracionRestante}</strong>.</span>
                </span>
              ) : solicitudesHabilitadas ? (
                <span>
                  <strong>Solicitudes habilitadas temporalmente:</strong>{" "}
                  El administrador habilitó tus solicitudes por 2 horas. Si no lo solicitaste, ponte en contacto.{" "}
                  <span className="aviso-restriccion-solicitudes__tiempo">Tiempo restante: <strong>{duracionRestante}</strong>.</span>
                </span>
              ) : (
                <span>
                  <strong>Fuera de horario:</strong>{" "}
                  No puedes realizar solicitudes ahora. Si necesitas hacer alguna, contacta al administrador.
                </span>
              )}
            </div>
          )}
          <CargaApartadoContext.Provider value={ejecutarConCarga}>
            {children}
          </CargaApartadoContext.Provider>
        </div>
      </main>
    </div>
  );
}

export default LayoutPrincipal;
