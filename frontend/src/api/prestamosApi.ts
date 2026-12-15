import { clienteApi } from "./clienteApi";

export interface Prestamo {
  id: string;
  numero: number;
  productoId: string;
  bien: string;
  codigo: string;
  unidad: string;
  origen: string;
  destino: string;
  entregante: string;
  receptor: string;
  administradorId: string;
  supervisorId: string;
  solicitudId: string | null;
  devoluciones: Array<{ id: string; fecha: string; cantidad: number; administrador: string | null; observacion: string }>;
  cantidad: number;
  devuelto: number;
  observacion: string;
  creadoEn: string;
  fechaPrevista: string;
  revertidoEn: string | null;
  estado: "vigente" | "parcial" | "devuelto" | "vencido" | "revertido";
  atributos: Record<"serie" | "modelo" | "marca" | "material" | "color" | "procedencia", string | null>;
}

export const referenciaPrestamo = (numero: number) => `PRE-${numero}`;

export const fechaPrestamoLocal = (fecha: string | Date) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Guayaquil" }).format(new Date(fecha));

export async function listarPrestamosApi() {
  const { data } = await clienteApi.get<Prestamo[]>("/prestamos");
  return data;
}

export async function crearPrestamoApi(datos: {
  productoId: string;
  bodegaId: string;
  cantidad: number;
  fechaPrevista: string;
  observacion?: string;
}) {
  const { data } = await clienteApi.post<Pick<Prestamo, "id" | "numero">>("/prestamos", datos);
  return data;
}

export async function devolverPrestamoApi(id: string, cantidad: number, observacion: string) {
  await clienteApi.post(`/prestamos/${id}/devolver`, { cantidad, observacion });
}

export async function revertirPrestamoApi(id: string, motivo: string) {
  await clienteApi.post(`/prestamos/${id}/revertir`, { motivo });
}
