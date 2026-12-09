import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays } from "lucide-react";

import {
  convertirTextoFechaAIso,
  crearFechaIsoLocal,
  DIAS_CALENDARIO,
  formatearFechaFiltro,
  fechaCalendarioEcuador,
  MESES_CALENDARIO,
  normalizarEntradaFecha,
} from "../utilidades/fechas";

interface SelectorFechaFiltroProps {
  valor: string;
  alCambiar: (valor: string) => void;
  ariaLabel?: string;
  className?: string;
  fechaMinima?: string;
}

export default function SelectorFechaFiltro({
  valor,
  alCambiar,
  ariaLabel = "Filtrar por fecha",
  className = "",
  fechaMinima = "",
}: SelectorFechaFiltroProps) {
  const contenedorRef = useRef<HTMLDivElement | null>(null);
  const calendarioRef = useRef<HTMLDivElement | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [posicion, setPosicion] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 310,
  });
  const [textoFecha, setTextoFecha] = useState(() => formatearFechaFiltro(valor));
  const [fechaInvalida, setFechaInvalida] = useState(false);
  const [mesVisible, setMesVisible] = useState(() => {
    const [anio, mes] = (valor || fechaCalendarioEcuador()).split("-").map(Number);
    return new Date(anio, mes - 1, 1);
  });

  const actualizarPosicion = useCallback(() => {
    const rect = contenedorRef.current?.getBoundingClientRect();
    if (!rect) return;
    const margen = 12;
    const separacion = 8;
    const ancho = Math.min(310, window.innerWidth - margen * 2);
    const altoEstimado = calendarioRef.current?.offsetHeight || 340;
    const espacioAbajo = window.innerHeight - rect.bottom - margen;
    const abrirArriba = espacioAbajo < altoEstimado && rect.top - margen > espacioAbajo;
    const top = abrirArriba
      ? Math.max(margen, rect.top - altoEstimado - separacion)
      : Math.min(window.innerHeight - altoEstimado - margen, rect.bottom + separacion);
    const leftIdeal = rect.left + ancho <= window.innerWidth - margen
      ? rect.left
      : rect.right - ancho;
    const left = Math.max(margen, Math.min(leftIdeal, window.innerWidth - ancho - margen));
    setPosicion({ top: Math.max(margen, top), left, width: ancho });
  }, []);

  useEffect(() => {
    if (!abierto) return;
    actualizarPosicion();
    const raf = window.requestAnimationFrame(actualizarPosicion);

    const cerrarAlHacerClickFuera = (evento: MouseEvent) => {
      const objetivo = evento.target as Node;
      if (
        contenedorRef.current?.contains(objetivo) ||
        calendarioRef.current?.contains(objetivo)
      ) {
        return;
      }
      setAbierto(false);
    };

    const cerrarConEscape = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") setAbierto(false);
    };

    document.addEventListener("mousedown", cerrarAlHacerClickFuera);
    document.addEventListener("keydown", cerrarConEscape);
    window.addEventListener("resize", actualizarPosicion);
    window.addEventListener("scroll", actualizarPosicion, true);
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener("mousedown", cerrarAlHacerClickFuera);
      document.removeEventListener("keydown", cerrarConEscape);
      window.removeEventListener("resize", actualizarPosicion);
      window.removeEventListener("scroll", actualizarPosicion, true);
    };
  }, [abierto, actualizarPosicion]);

  useEffect(() => {
    setTextoFecha(formatearFechaFiltro(valor));
    setFechaInvalida(false);

    if (!valor) return;
    const [anio, mes] = valor.split("-").map(Number);
    if (anio && mes) setMesVisible(new Date(anio, mes - 1, 1));
  }, [valor]);

  const anio = mesVisible.getFullYear();
  const mes = mesVisible.getMonth();
  const primerDia = new Date(anio, mes, 1);
  const desplazamientoLunes = (primerDia.getDay() + 6) % 7;
  const diasMes = new Date(anio, mes + 1, 0).getDate();
  const celdas = Array.from(
    { length: desplazamientoLunes + diasMes },
    (_, indice) => {
      if (indice < desplazamientoLunes) return null;
      return indice - desplazamientoLunes + 1;
    },
  );

  const hoyIso = fechaCalendarioEcuador();

  const aplicarTextoFecha = () => {
    if (!textoFecha.trim()) {
      setFechaInvalida(false);
      alCambiar("");
      return;
    }

    const fechaIso = convertirTextoFechaAIso(textoFecha);
    if (!fechaIso || (fechaMinima && fechaIso < fechaMinima)) {
      setFechaInvalida(true);
      return;
    }

    setFechaInvalida(false);
    alCambiar(fechaIso);
    const [nuevoAnio, nuevoMes] = fechaIso.split("-").map(Number);
    setMesVisible(new Date(nuevoAnio, nuevoMes - 1, 1));
  };

  const seleccionarDia = (dia: number) => {
    const fechaIso = crearFechaIsoLocal(new Date(anio, mes, dia));
    if (fechaMinima && fechaIso < fechaMinima) return;
    alCambiar(fechaIso);
    setTextoFecha(formatearFechaFiltro(fechaIso));
    setFechaInvalida(false);
    setAbierto(false);
  };

  const seleccionarHoy = () => {
    const fechaIso = fechaCalendarioEcuador();
    if (fechaMinima && fechaIso < fechaMinima) return;
    alCambiar(fechaIso);
    setTextoFecha(formatearFechaFiltro(fechaIso));
    setFechaInvalida(false);
    const [anioHoy, mesHoy] = fechaIso.split("-").map(Number);
    setMesVisible(new Date(anioHoy, mesHoy - 1, 1));
    setAbierto(false);
  };

  const limpiar = () => {
    alCambiar("");
    setTextoFecha("");
    setFechaInvalida(false);
    setAbierto(false);
  };

  const claseContenedor = ["movimientos-fecha-selector", className]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={claseContenedor} ref={contenedorRef}>
      <div
        className={`movimientos-fecha-filtro${abierto ? " movimientos-fecha-filtro--abierto" : ""}${fechaInvalida ? " movimientos-fecha-filtro--invalido" : ""}`}
      >
        <button
          className="movimientos-fecha-filtro__calendario"
          type="button"
          aria-label="Abrir calendario"
          aria-haspopup="dialog"
          aria-expanded={abierto}
          title="Seleccionar fecha"
          onMouseDown={(evento) => evento.preventDefault()}
          onClick={() => setAbierto((estado) => !estado)}
        >
          <CalendarDays size={21} strokeWidth={1.8} aria-hidden="true" />
        </button>

        <input
          type="text"
          inputMode="numeric"
          value={textoFecha}
          placeholder="dd/mm/aaaa"
          aria-label={ariaLabel}
          maxLength={10}
          onChange={(evento) => {
            const textoNormalizado = normalizarEntradaFecha(evento.target.value);
            setTextoFecha(textoNormalizado);
            setFechaInvalida(false);
            if (!textoNormalizado) alCambiar("");
          }}
          onBlur={aplicarTextoFecha}
          onKeyDown={(evento) => {
            if (evento.key === "Enter") {
              evento.preventDefault();
              aplicarTextoFecha();
              evento.currentTarget.blur();
            }
          }}
        />
      </div>

      {abierto && createPortal(
        <div
          ref={calendarioRef}
          className="movimientos-calendario"
          role="dialog"
          aria-label="Seleccionar fecha"
          style={{
            position: "fixed",
            top: `${posicion.top}px`,
            left: `${posicion.left}px`,
            right: "auto",
            width: `${posicion.width}px`,
            zIndex: 12100,
          }}
        >
          <div className="movimientos-calendario__cabecera">
            <button
              type="button"
              className="movimientos-calendario__navegacion"
              aria-label="Mes anterior"
              onClick={() => setMesVisible(new Date(anio, mes - 1, 1))}
            >
              ‹
            </button>
            <strong>{`${MESES_CALENDARIO[mes]} de ${anio}`}</strong>
            <button
              type="button"
              className="movimientos-calendario__navegacion"
              aria-label="Mes siguiente"
              onClick={() => setMesVisible(new Date(anio, mes + 1, 1))}
            >
              ›
            </button>
          </div>

          <div className="movimientos-calendario__semana" aria-hidden="true">
            {DIAS_CALENDARIO.map((dia) => (
              <span key={dia}>{dia}</span>
            ))}
          </div>

          <div className="movimientos-calendario__dias">
            {celdas.map((dia, indice) => {
              if (!dia) {
                return (
                  <span
                    className="movimientos-calendario__vacio"
                    key={`vacio-${indice}`}
                  />
                );
              }

              const fechaIso = crearFechaIsoLocal(new Date(anio, mes, dia));
              const seleccionado = fechaIso === valor;
              const esHoy = fechaIso === hoyIso;

              return (
                <button
                  type="button"
                  key={fechaIso}
                  className={[
                    "movimientos-calendario__dia",
                    seleccionado ? "movimientos-calendario__dia--seleccionado" : "",
                    esHoy ? "movimientos-calendario__dia--hoy" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  aria-pressed={seleccionado}
                  disabled={Boolean(fechaMinima && fechaIso < fechaMinima)}
                    onClick={() => seleccionarDia(dia)}
                >
                  {dia}
                </button>
              );
            })}
          </div>

          <div className="movimientos-calendario__pie">
            <button type="button" onClick={limpiar} disabled={!valor && !textoFecha}>
              Borrar
            </button>
            <button type="button" onClick={seleccionarHoy}>
              Hoy
            </button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
