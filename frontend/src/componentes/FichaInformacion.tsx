import type { ReactNode } from "react";
import { X } from "lucide-react";
import "../estilos/fichas-informacion.css";

export interface CampoFicha {
  etiqueta: string;
  valor: ReactNode;
}

export interface SeccionFicha {
  titulo: string;
  campos: CampoFicha[];
}

export interface ObservacionFicha {
  titulo: string;
  contenido: ReactNode;
}

interface FichaInformacionProps {
  titulo: string;
  descripcion?: string;
  codigo?: ReactNode;
  nombre?: ReactNode;
  estado?: ReactNode;
  secciones: SeccionFicha[];
  observaciones?: ObservacionFicha[];
  observacionLateral?: ObservacionFicha;
  contenidoExtra?: ReactNode;
  acciones?: ReactNode;
  onCerrar: () => void;
  ancho?: "normal" | "amplio";
}

/** Presentación de datos de solo lectura para los tres roles.
 *  La información y los permisos siguen siendo responsabilidad de cada pantalla. */
export default function FichaInformacion({
  titulo,
  descripcion,
  codigo,
  nombre,
  estado,
  secciones,
  observaciones = [],
  observacionLateral,
  contenidoExtra,
  acciones,
  onCerrar,
  ancho = "normal",
}: FichaInformacionProps) {
  return (
    <div className="modal-fondo">
      <div className={`modal-contenedor ficha-informacion ficha-informacion-${ancho}`} role="dialog" aria-modal="true" aria-label={titulo}>
        <div className="modal-header ficha-informacion-header">
          <div>
            <h2>{titulo}</h2>
            {descripcion && <p>{descripcion}</p>}
          </div>
          <div className="ficha-informacion-header-acciones">
            {estado}
            <button className="modal-cerrar" type="button" onClick={onCerrar} aria-label={`Cerrar ${titulo.toLowerCase()}`}>
              <X size={20} />
            </button>
          </div>
        </div>
        <div className="ficha-informacion-contenido">
          {(codigo != null || nombre != null) && (
            <div className="ficha-informacion-resumen">
              {codigo != null && <div className="ficha-informacion-codigo"><span>Código: </span><strong>{codigo}</strong></div>}
              {nombre != null && <h3>{nombre}</h3>}
            </div>
          )}
          <PanelesFicha secciones={secciones} observacionLateral={observacionLateral} />
          {observaciones.map((observacion) => (
            <section className="ficha-informacion-panel ficha-informacion-observacion" key={observacion.titulo}>
              <h3>{observacion.titulo}</h3>
              <p>{observacion.contenido || "Sin observación"}</p>
            </section>
          ))}
          {contenidoExtra && <div className="ficha-informacion-extra">{contenidoExtra}</div>}
          {acciones && <div className="ficha-informacion-acciones">{acciones}</div>}
        </div>
      </div>
    </div>
  );
}

export function PanelesFicha({ secciones, observacionLateral }: { secciones: SeccionFicha[]; observacionLateral?: ObservacionFicha }) {
  return (
    <div className="ficha-informacion-paneles">
            {secciones.map((seccion) => (
              <section className="ficha-informacion-panel" key={seccion.titulo}>
                <h3>{seccion.titulo}</h3>
                <div className="ficha-informacion-campos">
                  {seccion.campos.map((campo) => (
                    <div className="ficha-informacion-campo" key={`${seccion.titulo}-${campo.etiqueta}`}>
                      <span>{campo.etiqueta}</span>
                      <p>{campo.valor === null || campo.valor === undefined || campo.valor === "" ? "No registrado" : campo.valor}</p>
                    </div>
                  ))}
                </div>
              </section>
            ))}
            {observacionLateral && (
              <section className="ficha-informacion-panel ficha-observacion-lateral">
                <h3>{observacionLateral.titulo}</h3>
                <p>{observacionLateral.contenido || "Sin observación"}</p>
              </section>
            )}
          </div>
  );
}
