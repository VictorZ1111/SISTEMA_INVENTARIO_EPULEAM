import { Children, Fragment, cloneElement, isValidElement, useLayoutEffect, useRef, type ReactNode } from "react";

interface Props {
  titulo?: string;
  columnas: string[];
  children?: ReactNode;
  mensajeVacio?: string;
  accion?: ReactNode;
  margenInferior?: number;
  claseTabla?: string;
  fichasMoviles?: boolean;
}

function aplanarCeldas(nodos: ReactNode): ReactNode[] {
  return Children.toArray(nodos).flatMap(nodo =>
    isValidElement<{ children?: ReactNode }>(nodo) && nodo.type === Fragment
      ? aplanarCeldas(nodo.props.children)
      : [nodo],
  );
}

function TablaBase({
  titulo,
  columnas,
  children,
  mensajeVacio,
  accion,
  margenInferior,
  claseTabla,
  fichasMoviles = true,
}: Props) {
  const contenedorRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const contenedor = contenedorRef.current;
    if (margenInferior === undefined || !contenedor) return;
    const ajustar = () => {
      const altura = Math.max(240, window.innerHeight - contenedor.getBoundingClientRect().top - margenInferior);
      contenedor.style.setProperty("--altura-tabla-disponible", `${Math.floor(altura)}px`);
    };
    const observador = new ResizeObserver(ajustar);
    const pagina = contenedor.closest(".pagina-admin");
    if (pagina) observador.observe(pagina);
    window.addEventListener("resize", ajustar);
    window.visualViewport?.addEventListener("resize", ajustar);
    ajustar();
    return () => {
      observador.disconnect();
      window.removeEventListener("resize", ajustar);
      window.visualViewport?.removeEventListener("resize", ajustar);
    };
  }, [margenInferior]);

  const filas = Children.toArray(children);
  const mostrarFichas = fichasMoviles && filas.every(fila => isValidElement(fila) && fila.type === "tr");
  const cabeceraFicha = columnas.findIndex(titulo => /^(bien(?: solicitado)?|producto|nombre|registro)$/i.test(titulo));
  const filasConEtiquetas = mostrarFichas ? Children.map(children, fila => {
    if (!isValidElement<{ children?: ReactNode; role?: string }>(fila) || fila.type !== "tr") return fila;
    return cloneElement(fila, {
      role: "row",
      children: aplanarCeldas(fila.props.children).map((celda, indice) => {
        if (!isValidElement<{ role?: string; colSpan?: number; "data-campo-movil"?: string; "data-tipo-movil"?: string }>(celda) || celda.type !== "td") return celda;
        const campo = columnas[indice];
        return cloneElement(celda, {
          key: indice,
          role: "cell",
          "data-campo-movil": campo,
          "data-tipo-movil": celda.props.colSpan ? "completa"
            : campo === "Acciones" ? "acciones"
            : indice === cabeceraFicha ? "principal" : undefined,
        });
      }),
    });
  }) : children;
  const estaVacia = filas.length === 0;
  const tieneAcciones = columnas.at(-1)?.trim().toLowerCase() === "acciones";
  const identificador = `${titulo || ""} ${columnas.join(" ")}`.toLowerCase();
  const mensajeVacioPredeterminado = identificador.includes("solicitud") || identificador.includes("solicitado")
    ? "Aún no se han registrado solicitudes."
    : identificador.includes("movimiento") || identificador.includes("tipo movimiento")
      ? "Aún no se han registrado movimientos."
      : identificador.includes("usuario") || identificador.includes("correo")
        ? "Aún no se han registrado usuarios."
        : identificador.includes("bodega") && !identificador.includes("bien")
          ? "Aún no se han registrado bodegas."
          : identificador.includes("bien") || identificador.includes("producto")
            ? "Aún no se han registrado productos en este inventario."
            : "Aún no se han registrado elementos en este apartado.";

  const columnasCentradas = columnas
    .map((columna, indice) => {
      const etiqueta = columna
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .toLowerCase();

      const esCantidad =
        etiqueta.includes("cantidad") ||
        [
          "solicitado",
          "entregado",
          "rechazado",
          "pendiente",
          "stock",
          "disponible",
          "medida",
          "unidad de medida",
        ].includes(etiqueta);

      return esCantidad ? `tabla-columna-centro-${indice + 1}` : null;
    })
    .filter(Boolean)
    .join(" ");

  return (
    <div className="tabla-card">
      {(titulo || accion) && (
        <div className="tabla-card-header">
          {titulo && <h2>{titulo}</h2>}
          {accion && <div>{accion}</div>}
        </div>
      )}

      <div className="tabla-contenedor" ref={margenInferior === undefined ? undefined : contenedorRef}>
        <table role={mostrarFichas ? "table" : undefined}
          className={[columnasCentradas, claseTabla, tieneAcciones && "tabla-con-acciones", mostrarFichas && "tabla-fichas-movil"].filter(Boolean).join(" ")}>
          <thead role={mostrarFichas ? "rowgroup" : undefined}>
            <tr role={mostrarFichas ? "row" : undefined}>
              {columnas.map((columna) => (
                <th scope="col" role={mostrarFichas ? "columnheader" : undefined} key={columna}>{columna}</th>
              ))}
            </tr>
          </thead>

          <tbody role={mostrarFichas ? "rowgroup" : undefined}>
            {estaVacia ? (
              <tr role={mostrarFichas ? "row" : undefined}>
                <td role={mostrarFichas ? "cell" : undefined} colSpan={columnas.length} className="tabla-vacia" data-tipo-movil="completa">
                  {mensajeVacio?.trim().toLowerCase().startsWith("cargando")
                    ? <span role="status">Cargando...</span>
                    : mensajeVacio ?? mensajeVacioPredeterminado}
                </td>
              </tr>
            ) : (
              filasConEtiquetas
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default TablaBase;