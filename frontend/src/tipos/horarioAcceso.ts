export interface HorarioDia {
  dia: number; // 1 lunes ... 7 domingo
  activo: boolean;
  desde: string;
  hasta: string;
}
export type HorarioSemanal = HorarioDia[] | null;
export const DIAS_HORARIO = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
export function horarioPorDefecto(): HorarioDia[] {
  return DIAS_HORARIO.map((_, indice) => ({
    dia: indice + 1,
    activo: false,
    desde: "08:00",
    hasta: "18:00",
  }));
}

/** Consulta visual del horario. La autorización definitiva se verifica en el backend. */
export function estaDentroDeHorario(horario: HorarioSemanal, fecha = new Date()): boolean {
  if (!horario) return true;
  const partes = new Intl.DateTimeFormat("es-EC", {
    timeZone: "America/Guayaquil", weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(fecha);
  const obtener = (tipo: string) => partes.find((dato) => dato.type === tipo)?.value ?? "";
  const dia = obtener("weekday").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const indice = ["", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"].indexOf(dia);
  const franja = horario.find((elemento) => elemento.dia === indice);
  const hora = `${obtener("hour")}:${obtener("minute")}`;
  return Boolean(franja?.activo && hora >= franja.desde && hora < franja.hasta);
}

/** Próxima apertura semanal, calculada siempre en America/Guayaquil. */
export function proximoHorarioSolicitudes(horario: HorarioSemanal, fecha = new Date()): string | null {
  if (!horario || horario.length === 0) return null;
  const partes = new Intl.DateTimeFormat("es-EC", {
    timeZone: "America/Guayaquil", weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(fecha);
  const obtener = (tipo: string) => partes.find((dato) => dato.type === tipo)?.value ?? "";
  const diaActual = obtener("weekday").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const indiceActual = ["", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"].indexOf(diaActual);
  if (indiceActual < 1) return null;
  const minutosActuales = Number(obtener("hour")) * 60 + Number(obtener("minute"));
  for (let diferencia = 0; diferencia <= 7; diferencia += 1) {
    const indice = ((indiceActual - 1 + diferencia) % 7) + 1;
    const franja = horario.find((dato) => dato.dia === indice);
    if (!franja?.activo) continue;
    const [h, m] = franja.desde.split(":").map(Number);
    if (diferencia === 0 && h * 60 + m <= minutosActuales) continue;
    return `${DIAS_HORARIO[indice - 1].toLowerCase()} ${franja.desde}`;
  }
  return null;
}
