import { clienteApi } from "./clienteApi";

export interface DatosUnidadMedida { nombre: string; abreviatura: string; decimales: boolean }
export interface UnidadMedida extends DatosUnidadMedida { codigo: string }

export async function obtenerUnidadesApi() {
  return (await clienteApi.get<UnidadMedida[]>("/unidades-medida")).data;
}
export async function guardarUnidadApi(datos: DatosUnidadMedida, codigo?: string) {
  return (codigo
    ? await clienteApi.patch<UnidadMedida>(`/unidades-medida/${encodeURIComponent(codigo)}`, datos)
    : await clienteApi.post<UnidadMedida>("/unidades-medida", datos)).data;
}
export async function eliminarUnidadApi(codigo: string): Promise<void> {
  await clienteApi.delete(`/unidades-medida/${encodeURIComponent(codigo)}`);
}
