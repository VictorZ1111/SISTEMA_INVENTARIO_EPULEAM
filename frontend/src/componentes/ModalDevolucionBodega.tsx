import CampoCantidad from "./CampoCantidad";
import { useConfiguracion } from "../contexto/ConfiguracionContext";
import { cantidadValida } from "../utilidades/cantidades";
import axios from "axios";
import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { devolverDesdeBodegaApi } from "../api/movimientosApi";
import type { InventarioBodega } from "../contexto/InventarioContext";
import "../estilos/consumo-consumibles.css";

interface Props {
  bien: InventarioBodega;
  alCerrar: () => void;
  alCompletar: () => Promise<void>;
}

function mensajeError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const mensaje = error.response?.data?.message;
    if (typeof mensaje === "string" && mensaje.trim()) return mensaje;
    if (Array.isArray(mensaje)) return mensaje.join(" ");
    if (!error.response) return "No se pudo conectar con el servidor.";
  }
  return "No se pudo completar la devolución.";
}

export default function ModalDevolucionBodega({ bien, alCerrar, alCompletar }: Props) {
  const { permiteDecimales, abreviarUnidad } = useConfiguracion();
  const paso = permiteDecimales(bien.unidad) ? 0.001 : 1;
  const [cantidad, setCantidad] = useState("1");
  const [observacion, setObservacion] = useState("");
  const [procesando, setProcesando] = useState(false);
  const [guardado, setGuardado] = useState(false);
  const [error, setError] = useState("");

  const confirmar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (procesando || guardado) return;
    const unidades = Number(cantidad);
    if (!cantidadValida(unidades, permiteDecimales(bien.unidad)) || unidades <= 0 || unidades > bien.cantidad) {
      setError(`Ingresa una cantidad mayor que cero y hasta ${bien.cantidad} ${abreviarUnidad(bien.unidad)}.`);
      return;
    }
    setProcesando(true);
    setError("");
    try {
      await devolverDesdeBodegaApi({
        existenciaId: String(bien.id),
        cantidad: unidades,
        ...(observacion.trim() ? { observacion: observacion.trim() } : {}),
      });
      setGuardado(true);
      try {
        await alCompletar();
        alCerrar();
      } catch {
        setError("La devolución fue registrada. Actualiza la página para ver las existencias nuevas.");
      }
    } catch (fallo) {
      setError(mensajeError(fallo));
    } finally {
      setProcesando(false);
    }
  };

  return (
    <div className="modal-fondo consumo-modal-fondo" onMouseDown={(evento) => {
      if (evento.target === evento.currentTarget && !procesando) alCerrar();
    }}>
      <section className="modal-contenedor consumo-modal" role="dialog" aria-modal="true" aria-label="Devolver bien al Inventario General">
        <div className="modal-header">
          <div><h2>Devolver producto</h2><p>Destino: Inventario General</p></div>
          <button className="modal-cerrar" type="button" aria-label="Cerrar" disabled={procesando} onClick={alCerrar}><X size={20} /></button>
        </div>
        <form className="consumo-formulario" onSubmit={(evento) => void confirmar(evento)}>
          <div className="consumo-resumen">
            <div><span>Bien</span><strong>{bien.descripcion}</strong></div>
            <div><span>Origen</span><strong>{bien.bodega}</strong></div>
            <div><span>Disponible</span><strong>{bien.cantidad} {abreviarUnidad(bien.unidad)}</strong></div>
          </div>
          <div className="consumo-campo"><label htmlFor="cantidad-devolucion">Cantidad a devolver <span className="campo-obligatorio" aria-hidden="true">*</span></label>
            <CampoCantidad id="cantidad-devolucion" aria-label="Cantidad a devolver"  min={paso} max={bien.cantidad} decimales={permiteDecimales(bien.unidad)} required disabled={procesando || guardado}
              value={cantidad} alCambiar={(valor) => setCantidad(valor)} />
          </div>
          <label className="consumo-campo"><span>Observación</span>
            <textarea rows={2} maxLength={255} disabled={procesando || guardado} placeholder="Detalle opcional de la devolución"
              value={observacion} onChange={(evento) => setObservacion(evento.target.value)} />
          </label>
          {error && <p className="consumo-error" role="alert">{error}</p>}
          <div className="consumo-acciones">
            <button type="button" className="boton-secundario" disabled={procesando} onClick={alCerrar}>{guardado ? "Cerrar" : "Cancelar"}</button>
            <button type="submit" className="boton-principal" disabled={procesando || guardado}>{procesando ? "Devolviendo..." : guardado ? "Devuelto" : "Confirmar devolución"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
