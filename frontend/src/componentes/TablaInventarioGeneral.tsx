import { nombreConMarca } from "../utilidades/nombreBien";
import { nivelStock } from "../utilidades/nivelesStock";
import type { ReactNode } from "react";
import TablaBase from "./TablaBase";
import { useConfiguracion } from "../contexto/ConfiguracionContext";
import type { EstadoBien, EstadoProducto, TipoProducto } from "../tipos/producto";

type BienInventario = {
  id: string | number;
  codigo: string;
  descripcion: string;
  categoria: string;
  unidad: string;
  cantidad: number;
  tipoProducto: TipoProducto;
  empresa?: string;
  estadoBien: EstadoBien;
  estado?: EstadoProducto;
  stockMinimo?: number | null;
  ubicacion?: string;
  marca?: string;
  prestamoActivo?: { cantidad: number };
};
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
      {bienes.map((bien) => {
        const esOculto = bien.estado === "inactivo";
        const enGeneral = !bien.ubicacion || bien.ubicacion === "Inventario General";
        const nivel = mostrarCantidad && enGeneral && !esOculto && bien.tipoProducto === "consumible" ? nivelStock(bien.cantidad) : null;

        return (
          <tr key={bien.id} className={esOculto ? "fila-bien-oculto" : undefined}>
            <td><strong>{bien.codigo}</strong></td>
            <td>
              <div className="celda-producto">
                <strong>{nombreConMarca(bien.descripcion, bien.marca)}</strong>
                {bien.prestamoActivo && <span className="badge-movimiento badge-movimiento-prestamo">En préstamo</span>}
                {esOculto && <span className="badge-visibilidad-oculta">Oculto</span>}
              </div>
            </td>
            <td>{bien.tipoProducto === "no_consumible" ? bien.empresa || "No registrado" : "No aplica"}</td>
            <td>{abreviarUnidad(bien.unidad)}</td>
            {mostrarCantidad && (
              <td>
                <div className="celda-cantidad-alerta">
                  <strong>{bien.cantidad > 0 || !bien.prestamoActivo ? bien.cantidad : bien.prestamoActivo.cantidad}</strong>
                  {bien.cantidad > 0 && bien.prestamoActivo && <small>{bien.prestamoActivo.cantidad} en préstamo</small>}
                  {nivel && (
                      <span className={nivel === "bajo" ? "badge-stock-bajo" : "badge-stock-agotado"}>
                        {nivel === "agotado" ? "Agotado" : nivel === "critico" ? "Por terminarse" : "Próximo a terminarse"}
                      </span>
                    )}
                </div>
              </td>
            )}
            <td>{obtenerBodega(bien)}</td>
            <td><span className={`badge-bien badge-bien-${bien.estadoBien}`}>{bien.estadoBien === "regular" ? "Medio" : bien.estadoBien === "malo" ? "Malo" : "Bueno"}</span></td>
            <td>{acciones(bien)}</td>
          </tr>
        );
      })}
    </TablaBase>
  );
}
