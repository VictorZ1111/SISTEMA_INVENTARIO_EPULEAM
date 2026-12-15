import TablaBase from "../componentes/TablaBase";
import { nombreConMarca } from "../utilidades/nombreBien";
import { Link, useSearchParams } from "react-router-dom";
import { fechaCalendarioEcuador } from "../utilidades/fechas";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDownAZ, ArrowDownZA, Eye, Paintbrush, Plus, RotateCcw, Search, Undo2, X } from "lucide-react";
import CampoDesplegable from "../componentes/CampoDesplegable";
import SelectorFechaFiltro from "../componentes/SelectorFechaFiltro";
import {
  devolverPrestamoApi, fechaPrestamoLocal, listarPrestamosApi, referenciaPrestamo, revertirPrestamoApi, type Prestamo,
} from "../api/prestamosApi";
import EncabezadoPagina from "../componentes/EncabezadoPagina";
import { useAuth } from "../contexto/AuthContext";
import "../estilos/actas.css";
import "../estilos/prestamos.css";

const ESTADOS: Record<Prestamo["estado"], string> = {
  vigente: "Vigente", parcial: "Parcial", devuelto: "Devuelto", vencido: "Vencido", revertido: "Revertido",
};

function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

const mostrarFecha = (fecha: string) => fecha.split("-").reverse().join("/");

export default function Prestamos() {
  const { usuarioActual } = useAuth();
  const [parametros, setParametros] = useSearchParams();
  const idAviso = parametros.get("prestamo");
  const admin = usuarioActual?.rol === "admin";
  const [prestamos, setPrestamos] = useState<Prestamo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [estado, setEstado] = useState<Prestamo["estado"] | "todos">("todos");
  const [busqueda, setBusqueda] = useState("");
  const [custodio, setCustodio] = useState("");
  const [fecha, setFecha] = useState(fechaCalendarioEcuador);
  const [orden, setOrden] = useState<"asc" | "desc">("asc");
  const [detalle, setDetalle] = useState<Prestamo | null>(null);
  const [operacion, setOperacion] = useState<{ prestamo: Prestamo; revertir: boolean } | null>(null);
  const [cantidad, setCantidad] = useState("1");
  const [observacion, setObservacion] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [errorOperacion, setErrorOperacion] = useState("");
  const peticionActiva = useRef(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError("");
    try {
      setPrestamos(await listarPrestamosApi());
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No se pudieron cargar los préstamos.");
      throw fallo;
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { void cargar().catch(() => undefined); }, [cargar]);

  useEffect(() => {
    if (!idAviso || cargando) return;
    const registro = prestamos.find(({ id }) => id === idAviso);
    if (!registro) return;
    setDetalle(registro);
    setFecha("");
    setParametros({}, { replace: true });
  }, [idAviso, cargando, prestamos, setParametros]);

  const abrir = (prestamo: Prestamo, revertir: boolean) => {
    setCantidad(String(prestamo.cantidad - prestamo.devuelto));
    setObservacion("");
    setErrorOperacion("");
    setOperacion({ prestamo, revertir });
  };

  const confirmar = async (evento: FormEvent) => {
    evento.preventDefault();
    if (!operacion || peticionActiva.current) return;
    const { prestamo, revertir } = operacion;
    peticionActiva.current = true;
    setGuardando(true);
    setErrorOperacion("");
    try {
      if (revertir) await revertirPrestamoApi(prestamo.id, observacion.trim());
      else await devolverPrestamoApi(prestamo.id, Number(cantidad), observacion.trim());
      setOperacion(null);
      setAviso(revertir ? "Se revirtió el préstamo." : "Se registró la devolución.");
      await cargar().catch(() => undefined);
    } catch (fallo) {
      setErrorOperacion(fallo instanceof Error ? fallo.message : "No se pudo guardar la operación.");
    } finally {
      setGuardando(false);
      peticionActiva.current = false;
    }
  };

  const custodios = Array.from(new Map(prestamos.map(({ supervisorId, receptor }) => [supervisorId, receptor])).entries())
    .sort((a, b) => a[1].localeCompare(b[1], "es"));
  const visibles = prestamos.filter((prestamo) =>
    (estado === "todos" || prestamo.estado === estado) &&
    (!custodio || prestamo.supervisorId === custodio) &&
    (!fecha || fechaPrestamoLocal(prestamo.creadoEn) === fecha) &&
    normalizar([referenciaPrestamo(prestamo.numero), prestamo.bien, prestamo.codigo, prestamo.destino,
      admin ? prestamo.receptor : ""].join(" ")).includes(normalizar(busqueda))
  ).sort((a, b) => (orden === "asc" ? 1 : -1) * a.bien.localeCompare(b.bien, "es", { sensitivity: "base", numeric: true }) ||
    b.numero - a.numero);
  const limpiar = () => {
    setBusqueda(""); setCustodio(""); setEstado("todos"); setFecha(""); setOrden("asc");
  };
  const columnas = ["Préstamo", "Bien", ...(admin ? ["Custodio"] : []), "Bodega", "Fecha préstamo", "Fecha de devolución", "Estado", "Acciones"];
  const tituloOperacion = operacion?.revertir ? "Revertir préstamo" : "Registrar devolución";

  return (
    <div className="pagina-admin pagina-actas">
      <EncabezadoPagina titulo="Préstamos" alActualizar={cargar} descripcion={admin
        ? "Consulta las entregas temporales y registra sus devoluciones."
        : "Consulta tus préstamos y registra sus devoluciones."} />

      <section className="actas-listado">
        {usuarioActual?.rol === "supervisor" && (
          <div className="prestamos-acciones-superiores">
            <Link className="boton-principal" to="/supervisor/solicitudes?nueva=prestamo">
              <Plus size={18} aria-hidden="true" /> Solicitar préstamo
            </Link>
          </div>
        )}
        <div className="prestamos-filtros">
          <label className="buscador-input-contenedor">
            <Search size={20} aria-hidden="true" />
            <input aria-label="Buscar préstamos" value={busqueda} placeholder="Buscar préstamo o bien..."
              onChange={(evento) => setBusqueda(evento.target.value)} />
          </label>
          <button className="actas-boton-limpiar" type="button" onClick={() => setOrden(orden === "asc" ? "desc" : "asc")}
            title={orden === "asc" ? "Orden A–Z. Cambiar a Z–A" : "Orden Z–A. Cambiar a A–Z"}
            aria-label={orden === "asc" ? "Cambiar orden a Z–A" : "Cambiar orden a A–Z"}>
            {orden === "asc" ? <ArrowDownAZ size={19} /> : <ArrowDownZA size={19} />}
          </button>
          <button className="actas-boton-limpiar" type="button" onClick={limpiar} title="Limpiar filtros" aria-label="Limpiar filtros">
            <Paintbrush size={19} />
          </button>
        </div>
        <div className="prestamos-filtros-secundarios">
          {admin && <CampoDesplegable ariaLabel="Filtrar por custodio" valor={custodio} onChange={setCustodio}
            opciones={[{ valor: "", texto: "Todos los custodios" }, ...custodios.map(([id, nombre]) => ({ valor: id, texto: nombre }))]} />}
          <CampoDesplegable ariaLabel="Filtrar por estado" valor={estado} onChange={(valor) => setEstado(valor as typeof estado)}
            opciones={[{ valor: "todos", texto: "Todos los estados" }, ...Object.entries(ESTADOS).map(([valor, texto]) => ({ valor, texto }))]} />
          <SelectorFechaFiltro valor={fecha} alCambiar={setFecha} ariaLabel="Filtrar por fecha de préstamo" />
        </div>
        {aviso && <p className="prestamos-aviso" role="status">{aviso}</p>}
        {error && <p className="actas-error" role="alert">{error}</p>}
        <div className="actas-tabla-scroll">
          <TablaBase claseTabla="actas-tabla" columnas={columnas}
            mensajeVacio={cargando ? "Cargando..." : error ? "No se pudieron cargar los registros." : "Sin préstamos para los filtros seleccionados."}>
              {visibles.map((prestamo) => {
                const cerrado = prestamo.estado === "devuelto" || prestamo.estado === "revertido";
                return <tr key={prestamo.id}>
                  <td>{referenciaPrestamo(prestamo.numero)}</td>
                  <td><strong>{nombreConMarca(prestamo.bien, prestamo.atributos.marca)}</strong><br />{prestamo.codigo}</td>
                  {admin && <td>{prestamo.receptor}</td>}
                  <td>{prestamo.destino.replace(/^Bodega\s+/i, "")}</td>
                  <td>{mostrarFecha(fechaPrestamoLocal(prestamo.creadoEn))}</td>
                  <td>{mostrarFecha(prestamo.fechaPrevista)}</td>
                  <td><span className={`actas-estado ${prestamo.estado === "revertido" ? "revertida" : "registrada"}`}>{ESTADOS[prestamo.estado]}</span></td>
                  <td><div className="prestamos-acciones">
                    <button type="button" className="boton-icono-tabla" title="Ver detalle" aria-label="Ver detalle"
                      onClick={() => setDetalle(prestamo)}><Eye size={18} /></button>
                    {!cerrado && <button type="button" className="boton-icono-tabla" title="Registrar devolución" aria-label="Registrar devolución"
                      onClick={() => abrir(prestamo, false)}><Undo2 size={18} /></button>}
                    {admin && !cerrado && !prestamo.solicitudId && prestamo.devuelto === 0 &&
                      <button type="button" className="boton-icono-tabla boton-icono-peligro" title="Revertir préstamo" aria-label="Revertir préstamo"
                        onClick={() => abrir(prestamo, true)}><RotateCcw size={18} /></button>}
                  </div></td>
                </tr>;
              })}
          </TablaBase>
        </div>
      </section>

      {detalle && <div className="modal-fondo">
        <div className="modal-contenedor prestamos-modal" role="dialog" aria-modal="true" aria-labelledby="detalle-prestamo"
          onKeyDown={(evento) => { if (evento.key === "Escape") setDetalle(null); }}>
          <div className="modal-header"><div>
            <h2 id="detalle-prestamo">{referenciaPrestamo(detalle.numero)}</h2><p>{detalle.bien} · {detalle.codigo}</p>
          </div><button type="button" className="modal-cerrar" aria-label="Cerrar detalle" onClick={() => setDetalle(null)}><X size={20} /></button></div>
          <div className="formulario-modal">
            <dl className="prestamos-datos">
              <dt>Bodega</dt><dd>{detalle.destino.replace(/^Bodega\s+/i, "")}</dd>
              {admin && <><dt>Custodio</dt><dd>{detalle.receptor}</dd></>}
              <dt>Entregado por</dt><dd>{detalle.entregante}</dd>
              <dt>Prestado</dt><dd>{detalle.cantidad}</dd>
              <dt>Devuelto</dt><dd>{detalle.devuelto}</dd>
              <dt>Pendiente</dt><dd>{detalle.revertidoEn ? 0 : detalle.cantidad - detalle.devuelto}</dd>
              {detalle.observacion && <><dt>Observación</dt><dd>{detalle.observacion}</dd></>}
              {admin && detalle.solicitudId && <><dt>Origen</dt><dd>Solicitud de Supervisor</dd></>}
            </dl>
            {detalle.devoluciones?.length > 0 && <div>
              <strong>Devoluciones registradas</strong>
              <ul>{detalle.devoluciones.map((dato) => <li key={dato.id}>
                {mostrarFecha(fechaPrestamoLocal(dato.fecha))} · {dato.cantidad} unidades
              </li>)}</ul>
            </div>}
          </div>
        </div>
      </div>}

      {operacion && <div className="modal-fondo">
        <div className="modal-contenedor prestamos-modal" role="dialog" aria-modal="true" aria-labelledby="titulo-operacion-prestamo"
          onKeyDown={(evento) => { if (evento.key === "Escape" && !guardando) setOperacion(null); }}>
          <div className="modal-header"><div>
            <h2 id="titulo-operacion-prestamo">{tituloOperacion}</h2>
            <p>{referenciaPrestamo(operacion.prestamo.numero)} · {operacion.prestamo.bien}</p>
          </div></div>
          <form className="formulario-modal" onSubmit={(evento) => void confirmar(evento)}>
            {!operacion.revertir && <div className="campo-formulario">
              <label htmlFor="cantidad-devolucion">Cantidad a devolver</label>
              <input id="cantidad-devolucion" type="number" min="1" step="1" required
                max={operacion.prestamo.cantidad - operacion.prestamo.devuelto}
                value={cantidad} onChange={(evento) => setCantidad(evento.target.value)} />
            </div>}
            {operacion.revertir && <p>Las unidades volverán al Inventario General y el acta quedará revertida.</p>}
            <div className="campo-formulario">
              <label htmlFor="observacion-prestamo">{operacion.revertir ? "Motivo de reversión" : "Observación"}</label>
              <textarea id="observacion-prestamo" maxLength={255} required={operacion.revertir}
                value={observacion} onChange={(evento) => setObservacion(evento.target.value)} />
            </div>
            {errorOperacion && <p className="actas-error" role="alert">{errorOperacion}</p>}
            <div className="modal-acciones">
              <button type="button" className="boton-secundario" disabled={guardando} onClick={() => setOperacion(null)}>Cancelar</button>
              <button type="submit" className="boton-principal" disabled={guardando || (operacion.revertir && !observacion.trim())}>Confirmar</button>
            </div>
          </form>
        </div>
      </div>}
    </div>
  );
}
