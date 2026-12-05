import type { ReactNode } from "react";
import TablaBase from "./TablaBase";
import { useConfiguracion } from "../contexto/ConfiguracionContext";
import type { EstadoBien, TipoProducto } from "../tipos/producto";

type BienInventario = { id: string | number; codigo: string; descripcion: string; categoria: string; unidad: string; cantidad: number; tipoProducto: TipoProducto; empresa?: string; estadoBien: EstadoBien };
interface Props<T extends BienInventario> {
  bienes: T[];
  mostrarCantidad: boolean;
  obtenerBodega: (bien: T) => string;
  acciones: (bien: T) => ReactNode;
  mensajeVacio?: string;
}

/** La presentación del inventario es común; cada perfil conserva su alcance y acciones. */
export default function TablaInventarioGeneral<T extends BienInventario>({ bienes, mostrarCantidad, obtenerBodega, acciones, mensajeVacio }: Props<T>) {
  const { abreviarUnidad } = useConfiguracion();
  return (
    <TablaBase columnas={["Código", "Bien", "Atributo", "Medida", ...(mostrarCantidad ? ["Cantidad"] : []), "Bodega", "Estado", "Acciones"]}
      mensajeVacio={mensajeVacio || "No existen bienes registrados en el inventario"}>
      {bienes.map((bien) => (
        <tr key={bien.id}>
          <td><strong>{bien.codigo}</strong></td>
          <td><div className="celda-producto"><strong>{bien.descripcion}</strong><span>{bien.categoria || "Sin categoría"}</span></div></td>
          <td>{bien.tipoProducto === "no_consumible" ? bien.empresa || "No registrado" : "No aplica"}</td>
          <td>{abreviarUnidad(bien.unidad)}</td>
          {mostrarCantidad && <td><strong>{bien.cantidad}</strong></td>}
          <td>{obtenerBodega(bien)}</td>
          <td><span className={`badge-bien badge-bien-${bien.estadoBien}`}>{bien.estadoBien === "regular" ? "Medio" : bien.estadoBien === "malo" ? "Malo" : "Bueno"}</span></td>
          <td>{acciones(bien)}</td>
        </tr>
      ))}
    </TablaBase>
  );
}
