import { useEffect, useState } from "react";
import { clienteApi, consultarEstadoServidor, EVENTO_ESTADO_SERVIDOR } from "./api/clienteApi";
import { BrowserRouter } from "react-router-dom";

import { ConfiguracionProvider } from "./contexto/ConfiguracionContext";
import { InventarioProvider } from "./contexto/InventarioContext";
import { TemaProvider } from "./contexto/TemaContext";
import { UsuariosProvider } from "./contexto/UsuariosContext";
import { AuthProvider, useAuth } from "./contexto/AuthContext";
import CargaApartado from "./componentes/CargaApartado";

import RutasAplicacion from "./rutas/RutasAplicacion";

function ContenidoAplicacion() {
  const { cargandoSesion } = useAuth();

  const [conexion, setConexion] = useState<"cargando" | "disponible" | "sinConexion">("cargando");

  useEffect(() => {
    const controlador = new AbortController();
    let enCurso = false;
    let estado: typeof conexion = "cargando";

    const comprobar = async (mostrarCarga: boolean) => {
      if (enCurso || controlador.signal.aborted) return;
      enCurso = true;

      if (mostrarCarga) setConexion("cargando");
      const inicio = performance.now();
      let siguiente: typeof conexion;
      try {
        const { data } = await clienteApi.get<{ status: string }>("/health", { signal: controlador.signal });
        siguiente = data.status === "ok" ? "disponible" : "sinConexion";
      } catch {
        siguiente = "sinConexion";
      }
      if (mostrarCarga) {
        await new Promise<void>(resolver => setTimeout(resolver, Math.max(0, 1200 - (performance.now() - inicio))));
      }
      if (!controlador.signal.aborted) {
        estado = siguiente;
        setConexion(siguiente);
      }
      enCurso = false;
    };

    const cambioServidor = () => {
      if (!consultarEstadoServidor() && estado === "disponible") void comprobar(true);
    };
    const volvioInternet = () => {
      if (estado === "sinConexion") void comprobar(true);
    };
    window.addEventListener(EVENTO_ESTADO_SERVIDOR, cambioServidor);
    window.addEventListener("online", volvioInternet);
    const reloj = window.setInterval(() => {
      if (estado === "sinConexion" && !document.hidden) void comprobar(false);
    }, 15_000);
    void comprobar(true);

    return () => {
      controlador.abort();
      window.clearInterval(reloj);
      window.removeEventListener(EVENTO_ESTADO_SERVIDOR, cambioServidor);
      window.removeEventListener("online", volvioInternet);
    };
  }, []);

  if (conexion === "sinConexion") {
    return <main className="pantalla-sin-conexion uleam-apartado-cargando uleam-apartado-cargando--pantalla-completa">
      <p role="alert">No se pudo conectar con el sistema</p>
    </main>;
  }
  if (conexion === "cargando" || cargandoSesion) return <CargaApartado pantallaCompleta />;
  return <RutasAplicacion />;
}

function App() {
  return (
    <TemaProvider>
      <BrowserRouter>
        <AuthProvider>
          <ConfiguracionProvider>
            <UsuariosProvider>
              <InventarioProvider>
                <ContenidoAplicacion />
              </InventarioProvider>
            </UsuariosProvider>
          </ConfiguracionProvider>
        </AuthProvider>
      </BrowserRouter>
    </TemaProvider>
  );
}

export default App;
