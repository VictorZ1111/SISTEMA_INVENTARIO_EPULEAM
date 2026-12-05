import { AlertTriangle, Edit, Plus, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useConfiguracion } from "../contexto/ConfiguracionContext";
import type { DatosUnidadMedida, UnidadMedida } from "../api/unidadesApi";
import TablaBase from "./TablaBase";
import "../estilos/unidades-medida.css";

const inicial: DatosUnidadMedida = { nombre: "", abreviatura: "", decimales: false };

export default function ConfiguracionUnidades() {
  const { unidades, guardarUnidad, eliminarUnidad } = useConfiguracion();
  const [form, setForm] = useState<DatosUnidadMedida | null>(null);
  const [edicion, setEdicion] = useState<UnidadMedida | null>(null);
  const [eliminando, setEliminando] = useState<UnidadMedida | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");

  const abrir = (u?: UnidadMedida) => {
    setError(""); setMensaje(""); setEdicion(u ?? null);
    setForm(u ? { nombre: u.nombre, abreviatura: u.abreviatura, decimales: u.decimales } : { ...inicial });
  };
  const cerrar = () => { setForm(null); setEdicion(null); setEliminando(null); setError(""); };
  const guardar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!form || ocupado) return;
    const datos = { ...form, nombre: form.nombre.trim(), abreviatura: form.abreviatura.trim() };
    if (!datos.nombre || !datos.abreviatura) { setError("Completa el nombre y la abreviatura."); return; }
    setOcupado(true); setError("");
    try {
      await guardarUnidad(datos, edicion?.codigo);
      setMensaje(edicion ? "Unidad actualizada correctamente." : "Unidad creada correctamente.");
      cerrar();
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo guardar la unidad."); }
    finally { setOcupado(false); }
  };
  const confirmarEliminacion = async () => {
    if (!eliminando || ocupado) return;
    setOcupado(true); setError("");
    try {
      await eliminarUnidad(eliminando.codigo);
      cerrar(); setMensaje("Unidad eliminada correctamente.");
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo eliminar la unidad."); }
    finally { setOcupado(false); }
  };

  return <section className="seccion-dashboard seccion-configuracion-categorias unidades-configuracion">
    <div className="seccion-dashboard-header configuracion-categorias-header">
      <div><h2>Unidades de medida</h2><p>Define cómo se registran las cantidades de todos los bienes.</p></div>
      <button type="button" className="boton-principal" onClick={() => abrir()}><Plus size={18}/> Nueva unidad</button>
    </div>
    {mensaje && <div role="status" className="unidad-exito">{mensaje}</div>}
    <div className="configuracion-categorias-tabla-scroll">
      <TablaBase columnas={["Unidad", "Abreviatura", "Decimales", "Acciones"]} mensajeVacio="No se encontraron unidades de medida">
        {unidades.map(u => <tr key={u.codigo}>
          <td>{u.nombre}</td><td>{u.abreviatura}</td><td>{u.decimales ? "Sí" : "No"}</td>
          <td><div className="acciones-tabla">
            <button type="button" className="boton-icono-tabla" title="Editar unidad" aria-label={`Editar ${u.nombre}`} onClick={() => abrir(u)}><Edit size={17}/></button>
            <button type="button" className="boton-icono-tabla boton-icono-peligro" disabled={u.codigo === "Unidad"} title={u.codigo === "Unidad" ? "Unidad predeterminada protegida" : "Eliminar unidad"} aria-label={`Eliminar ${u.nombre}`} onClick={() => { setError(""); setMensaje(""); setEliminando(u); }}><Trash2 size={17}/></button>
          </div></td>
        </tr>)}
      </TablaBase>
    </div>
    {form && <div className="modal-fondo"><div className="modal-contenedor modal-categoria-compacto modal-unidad-medida" role="dialog" aria-modal="true" aria-label={edicion ? "Editar unidad" : "Nueva unidad"}>
      <div className="modal-header">
        <div><h2>{edicion ? "Editar unidad" : "Nueva unidad"}</h2><p>Define la medida que se utilizará para registrar cantidades.</p></div>
        <button type="button" className="modal-cerrar" disabled={ocupado} onClick={cerrar} aria-label="Cerrar"><X size={20}/></button>
      </div>
      <form className="formulario-modal" onSubmit={guardar}>
        <div className="grid-formulario">
          <div className="campo-formulario"><label htmlFor="unidad-nombre">Nombre *</label><input id="unidad-nombre" required maxLength={80} disabled={ocupado} value={form.nombre} placeholder="Ej. Kilogramo" onChange={e => setForm({...form,nombre:e.target.value})}/></div>
          <div className="campo-formulario"><label htmlFor="unidad-abreviatura">Abreviatura *</label><input id="unidad-abreviatura" required maxLength={20} disabled={ocupado} value={form.abreviatura} placeholder="Ej. kg" onChange={e => setForm({...form,abreviatura:e.target.value})}/></div>
          <div className="unidad-precision">
            <label className="unidad-check"><input type="checkbox" disabled={ocupado || edicion?.codigo === "Unidad"} checked={form.decimales} onChange={e => setForm({...form,decimales:e.target.checked})}/> Permite decimales</label>
            <p>{edicion?.codigo === "Unidad" ? "La unidad predeterminada admite únicamente cantidades enteras." : "Activa esta opción para admitir cantidades como 1,5 o 2,250."}</p>
          </div>
        </div>
        {error && <p role="alert" className="unidad-error">{error}</p>}
        <div className="modal-acciones"><button type="button" className="boton-secundario" disabled={ocupado} onClick={cerrar}>Cancelar</button><button className="boton-principal" type="submit" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar"}</button></div>
      </form>
    </div></div>}
    {eliminando && <div className="modal-fondo"><div className="modal-contenedor modal-confirmacion-categoria" role="dialog" aria-modal="true" aria-label="Eliminar unidad">
      <div className="modal-header"><div><h2>Eliminar unidad</h2><p>{eliminando.nombre} ({eliminando.abreviatura})</p></div><button type="button" className="modal-cerrar" disabled={ocupado} onClick={cerrar} aria-label="Cerrar"><X size={20}/></button></div>
      <div className="formulario-modal">
        <div className="advertencia-eliminar-categoria"><AlertTriangle size={22}/><div><h3>Esta acción eliminará la unidad de medida.</h3><p>Solo se pueden eliminar unidades que no estén asociadas a bienes ni solicitudes.</p></div></div>
        {error && <p role="alert" className="unidad-error">{error}</p>}
        <div className="modal-acciones"><button type="button" className="boton-secundario" disabled={ocupado} onClick={cerrar}>Cancelar</button><button type="button" className="boton-principal" disabled={ocupado} onClick={confirmarEliminacion}>{ocupado ? "Eliminando…" : "Eliminar unidad"}</button></div>
      </div>
    </div></div>}
  </section>;
}
