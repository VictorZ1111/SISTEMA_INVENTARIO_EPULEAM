import { clienteApi } from "./clienteApi";

export async function obtenerNumeroReporte() {
  const { data } = await clienteApi.post<{ numero: string }>("/reportes/numeros/reporte");
  return data.numero;
}

export async function obtenerNumeroActa(registroId: string) {
  const { data } = await clienteApi.post<{ numero: string }>(`/reportes/numeros/acta/${encodeURIComponent(registroId)}`);
  return data.numero;
}
