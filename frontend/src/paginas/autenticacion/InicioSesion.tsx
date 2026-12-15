import { consultarEstadoServidor } from "../../api/clienteApi";
import { useTema } from "../../contexto/temaContexto";
import logoEpuleamBlanco from "../../assets/logos/EPULEAM-blanco.png";
import logoUleamBlanco from "../../assets/logos/ULEAM-blanco.png";
import { Eye, EyeOff } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { useAuth } from "../../contexto/AuthContext";
import type { RolUsuario } from "../../tipos/usuario";
import BotonTema from "../../componentes/BotonTema";
import UleamLoader from "../../componentes/UleamLoader";

import imagenFondo from "../../assets/imagenes/EP.png";
import logoEpuleam from "../../assets/logos/EPULEAM.png";
import logoUleam from "../../assets/logos/ULEAM.png";

import "../../estilos/login.css";

const REGEX_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// El usuario pidió apreciar al menos un ciclo del logo tras pulsar Ingresar.
const TIEMPO_MINIMO_LOADER_INGRESO_MS = 1650;

function InicioSesion() {
  const { esOscuro } = useTema();
  const navigate = useNavigate();
  const { state } = useLocation();
  const volverA: unknown = state?.volverA;

  const {
    iniciarSesion,
    obtenerRutaPorRol,
    estaAutenticado,
    usuarioActual,
    cargandoSesion,
  } = useAuth();

  const destinoDeSesion = useCallback((rol: RolUsuario) => {
    const inicio = obtenerRutaPorRol(rol);
    if (typeof volverA === "string" && !volverA.includes("\\") &&
        (volverA === inicio || volverA.startsWith(inicio + "/"))) return volverA;
    return inicio;
  }, [obtenerRutaPorRol, volverA]);

  const [usuarioCorreo, setUsuarioCorreo] = useState("");
  const [codigoAcceso, setCodigoAcceso] = useState("");
  const [codigoVisible, setCodigoVisible] = useState(false);
  const [mensajeError, setMensajeError] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!enviando && !cargandoSesion && estaAutenticado && usuarioActual) {
      navigate(destinoDeSesion(usuarioActual.rol), {
        replace: true,
      });
    }
  }, [
    cargandoSesion,
    enviando,
    estaAutenticado,
    usuarioActual,
    navigate,
    destinoDeSesion,
  ]);

  const enviarFormulario = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const usuarioCorreoLimpio = usuarioCorreo.trim().toLowerCase();

    if (!usuarioCorreoLimpio) {
      setMensajeError("Ingresa el correo institucional completo.");
      return;
    }

    if (!REGEX_CORREO.test(usuarioCorreoLimpio)) {
      setMensajeError("Escribe el correo completo, por ejemplo usuario@epuleam.com.");
      return;
    }

    if (!codigoAcceso.trim()) {
      setMensajeError("Ingresa tu código de acceso.");
      return;
    }

    const correoCompleto = usuarioCorreoLimpio;

    setMensajeError("");
    setCodigoVisible(false);
    setEnviando(true);
    const inicio = Date.now();
    let rutaDestino = "";

    try {
      const usuario = await iniciarSesion(correoCompleto, codigoAcceso);
      rutaDestino = destinoDeSesion(usuario.rol);
    } catch (error) {
      setMensajeError(
        error instanceof Error
          ? error.message
          : "No fue posible iniciar sesión.",
      );
    } finally {
      // El servidor responde en paralelo: solo se mantiene visible el logo
      // el tiempo restante para que el usuario vea el efecto de dibujo.
      const restante = Math.max(0, TIEMPO_MINIMO_LOADER_INGRESO_MS - (Date.now() - inicio));
      if (restante > 0) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, restante));
      }
      setEnviando(false);
    }

    if (rutaDestino) {
      navigate(rutaDestino, { replace: true });
    }
  };

  return (
    <div className="pantalla-login">
      <section className="login-panel-formulario">
        <BotonTema className="login-boton-tema" />
        <div className="login-contenido">
          <div className="login-logos">
            <img
              src={esOscuro ? logoEpuleamBlanco : logoEpuleam}
              alt="Logo EPULEAM"
              className="logo-epuleam"
            />

            <img src={esOscuro ? logoUleamBlanco : logoUleam} alt="Logo ULEAM" className="logo-uleam" />
          </div>

          <div className="login-texto">
            <h1>¡Bienvenido!</h1>
            <p>
              Accede al sistema institucional de inventario y bodegas de
              EPULEAM
            </p>
          </div>

          <form className="formulario-login" onSubmit={enviarFormulario}>
            <div className="grupo-campo">
              <label htmlFor="correo-institucional-login">Correo institucional</label>

              <input
                id="correo-institucional-login"
                className="login-input"
                type="email"
                autoComplete="username"
                inputMode="email"
                value={usuarioCorreo}
                onChange={(evento) => {
                  setUsuarioCorreo(evento.target.value);
                  setMensajeError("");
                }}
                placeholder="usuario@epuleam.com"
                required
                disabled={enviando || cargandoSesion}
              />
            </div>

            <div className="grupo-campo">
              <label htmlFor="codigo-acceso-login">Código de acceso</label>
              <div className="login-campo-codigo">
                <input
                  id="codigo-acceso-login"
                  className="login-input"
                  type={codigoVisible ? "text" : "password"}
                  value={codigoAcceso}
                  onChange={(e) => {
                    setCodigoAcceso(e.target.value);
                    setMensajeError("");
                  }}
                  placeholder="Código de acceso"
                  maxLength={128}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  disabled={enviando || cargandoSesion}
                />
                <button
                  type="button"
                  className="login-visibilidad-codigo"
                  aria-controls="codigo-acceso-login"
                  aria-label={codigoVisible ? "Ocultar código de acceso" : "Mostrar código de acceso"}
                  onClick={() => setCodigoVisible((visible) => !visible)}
                  disabled={enviando || cargandoSesion}
                >
                  {codigoVisible
                    ? <EyeOff size={18} aria-hidden="true" />
                    : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
            </div>

            {(mensajeError || (!enviando && !consultarEstadoServidor())) && (
              <div className="mensaje-error-login" role="alert">
                {mensajeError || "Sistema no disponible. Comprueba tu conexión y vuelve a intentar."}
              </div>
            )}

            {enviando ? (
              <div className="login-loader-sustituto" aria-live="polite">
                <UleamLoader size={118} texto="Ingresando..." />
              </div>
            ) : (
              <button
                className="login-boton"
                type="submit"
                disabled={cargandoSesion}
              >
                Ingresar
              </button>
            )}
          </form>
        </div>
      </section>

      <section
        className="login-panel-imagen"
        style={{
          backgroundImage: `url(${imagenFondo})`,
        }}
      >
        <div className="capa-imagen-login" />
      </section>
    </div>
  );
}

export default InicioSesion;
