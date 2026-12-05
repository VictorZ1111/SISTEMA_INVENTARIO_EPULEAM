import type { InputHTMLAttributes } from "react";
import { siguienteCantidad } from "../utilidades/cantidades";
import "../estilos/campo-cantidad.css";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "step" | "value" | "onChange"> & {
  value: string | number;
  decimales: boolean;
  alCambiar: (valor: string) => void;
};

/** Un solo control de cantidad para solicitudes, existencias y movimientos. */
export default function CampoCantidad({ value, decimales, alCambiar, min, max, className, disabled, readOnly, onKeyDown, ...props }: Props) {
  const minimo = min === undefined ? 0 : Number(min);
  const maximo = max === undefined ? Infinity : Number(max);
  const bloqueado = disabled || readOnly;
  const mover = (direccion: 1 | -1) => {
    if (bloqueado) return;
    const siguiente = siguienteCantidad(value, decimales, direccion, minimo, maximo);
    if (Number.isFinite(siguiente) && siguiente !== Number(value)) alCambiar(String(siguiente));
  };
  const etiqueta = props["aria-label"] || "cantidad";
  return (
    <div className={`campo-cantidad${className?.includes("input-cantidad-tabla") ? " campo-cantidad--tabla" : ""}`}>
      <input {...props} className={className} type="number" min={min} max={max}
        step={decimales ? "any" : 1} inputMode={decimales ? "decimal" : "numeric"}
        disabled={disabled} readOnly={readOnly} value={value}
        onChange={(e) => alCambiar(e.target.value)}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (!e.defaultPrevented && !bloqueado && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
            e.preventDefault(); mover(e.key === "ArrowUp" ? 1 : -1);
          }
        }} />
      <div className="campo-cantidad-flechas">
        <button type="button" aria-label={`Aumentar ${etiqueta}`} disabled={bloqueado || Number(value) >= maximo}
          onMouseDown={(e) => e.preventDefault()} onClick={() => mover(1)}><span className="campo-cantidad-arriba" aria-hidden="true" /></button>
        <button type="button" aria-label={`Disminuir ${etiqueta}`} disabled={bloqueado || Number(value) <= minimo}
          onMouseDown={(e) => e.preventDefault()} onClick={() => mover(-1)}><span className="campo-cantidad-abajo" aria-hidden="true" /></button>
      </div>
    </div>
  );
}
