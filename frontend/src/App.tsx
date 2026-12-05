import { BrowserRouter } from "react-router-dom";

import { ConfiguracionProvider } from "./contexto/ConfiguracionContext";
import { InventarioProvider } from "./contexto/InventarioContext";
import { UsuariosProvider } from "./contexto/UsuariosContext";
import { AuthProvider, useAuth } from "./contexto/AuthContext";
import CargaApartado from "./componentes/CargaApartado";

import RutasAplicacion from "./rutas/RutasAplicacion";

function ContenidoAplicacion() {
  const { cargandoSesion } = useAuth();

  return cargandoSesion
    ? <CargaApartado pantallaCompleta />
    : <RutasAplicacion />;
}

function App() {
  return (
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
  );
}

export default App;
