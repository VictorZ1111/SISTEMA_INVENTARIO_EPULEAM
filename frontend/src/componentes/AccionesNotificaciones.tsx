import { useAuth } from "../contexto/AuthContext";
import CampanaNotificaciones from "./CampanaNotificaciones";

export default function AccionesNotificaciones() {
  const { usuarioActual, actualizarAccesoSolicitudes } = useAuth();
  if (!usuarioActual) return null;
  return <CampanaNotificaciones key={usuarioActual.id} rol={usuarioActual.rol} actualizarAcceso={actualizarAccesoSolicitudes} />;
}
