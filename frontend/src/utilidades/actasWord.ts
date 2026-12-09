/**
 * Generación de actas Word a partir de las plantillas maestras aprobadas.
 * La maquetación, el logotipo y las franjas son los originales del DOCX.
 * Solo se modifican textos y celdas vinculados a datos existentes.
 * No ejecuta escrituras en el backend ni modifica inventarios.
 */
import JSZip from "../vendor/jszip.min.js";
import plantillaEntrega from "../assets/plantillas/acta-entrega-recepcion.docx?url";
import plantillaRecepcion from "../assets/plantillas/acta-recepcion-interna.docx?url";

export const RECEPTORA_INTERNA = "Ing. Irma Velásquez Bravo";
const CARGO_RECEPTORA_INTERNA = "Gerente General";

interface DatosActaBase {
  id: string;
  fecha: string;
  codigo: string | null;
  bien: string;
  cantidad: number;
  unidad?: string | null;
  origen: string;
  destino: string;
  observacion: string;
  entregante: string;
  receptor?: string | null;
  referencia?: string | null;
  atributos?: {
    serie: string | null;
    modelo: string | null;
    marca: string | null;
    material: string | null;
    color: string | null;
    procedencia: string | null;
  };
  revertido: boolean;
}

export type DatosActaWord = DatosActaBase & (
  | { tipo: "interna" | "recepcion" | "devolucion" }
  | { tipo: "prestamo"; fechaDevolucion: string }
);

const TITULOS: Record<DatosActaWord["tipo"], string> = {
  interna: "ACTA INTERNA",
  recepcion: "ACTA DE RECEPCIÓN DE BIENES",
  devolucion: "ACTA DE DEVOLUCIÓN DE BIENES",
  prestamo: "ACTA DE ENTREGA–RECEPCIÓN EN CALIDAD DE PRÉSTAMO",
};

interface ArchivoZip { async(tipo: "string"): Promise<string> }
interface ArchivoDocx {
  file(nombre: string): ArchivoZip | null;
  file(nombre: string, contenido: string): ArchivoDocx;
  generateAsync(opciones: { type: "uint8array"; compression: "DEFLATE" }): Promise<Uint8Array>;
}
interface LectorZip { loadAsync(contenido: ArrayBuffer): Promise<ArchivoDocx> }

const NAMESPACE_DOCX = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const TIPO_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function escaparXml(texto: string): string {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function desescaparXml(texto: string): string {
  return texto.replace(/&#(x[0-9a-f]+|\d+);|&(?:amp|lt|gt|quot|apos);/gi, (coincidencia) => {
    switch (coincidencia) {
      case "&amp;": return "&";
      case "&lt;": return "<";
      case "&gt;": return ">";
      case "&quot;": return '"';
      case "&apos;": return "'";
      default: {
        const valor = coincidencia.slice(2, -1);
        const numero = valor.startsWith("x") ? parseInt(valor.slice(1), 16) : parseInt(valor, 10);
        return Number.isFinite(numero) ? String.fromCodePoint(numero) : coincidencia;
      }
    }
  });
}

/** Reemplaza solo el contenido de w:t; así preserva runs, resaltados y estilos. */
function reemplazarNodosTexto(xml: string, reemplazar: (texto: string) => string | undefined): string {
  return xml.replace(/(<w:t(?:\s[^>]*)?>)([\s\S]*?)(<\/w:t>)/g, (coincidencia, apertura: string, contenido: string, cierre: string) => {
    const original = desescaparXml(contenido);
    const nuevo = reemplazar(original);
    return nuevo === undefined ? coincidencia : apertura + escaparXml(nuevo) + cierre;
  });
}

function fechaDocumento(valor: string): { dia: string; mes: string; anio: string } {
  const fecha = new Date(/^\d{4}-\d{2}-\d{2}$/.test(valor) ? `${valor}T12:00:00-05:00` : valor);
  if (!Number.isFinite(fecha.getTime())) return { dia: "[Día]", mes: "[Mes]", anio: "[Año]" };
  const opciones = { timeZone: "America/Guayaquil" };
  const dia = new Intl.DateTimeFormat("es-EC", { ...opciones, day: "numeric" }).format(fecha);
  const mes = new Intl.DateTimeFormat("es-EC", { ...opciones, month: "long" }).format(fecha);
  const anio = new Intl.DateTimeFormat("es-EC", { ...opciones, year: "numeric" }).format(fecha);
  return { dia, mes, anio };
}

function fechaLarga(valor: string): string {
  const { dia, mes, anio } = fechaDocumento(valor);
  return `${dia} de ${mes} de ${anio}`;
}

function usaTablaDetallada(tipo: DatosActaWord["tipo"]) {
  return tipo === "interna" || tipo === "devolucion";
}

function reemplazarTextosDocumentales(xml: string, datos: DatosActaWord): string {
  const { tipo, entregante } = datos;
  const { anio } = fechaDocumento(datos.fecha);
  const origen = datos.origen?.trim() || "[Origen por completar]";
  const destino = datos.destino?.trim() || "[Destino por completar]";
  const receptor = tipo === "interna" ? RECEPTORA_INTERNA : datos.receptor?.trim() || "[Nombre de quien recibe]";
  const cargoEntrega = tipo === "interna" ? "Custodio de Administración General" : tipo === "devolucion" ? "Supervisor" : "Administrador";
  const cargoRecepcion = tipo === "interna" ? CARGO_RECEPTORA_INTERNA : tipo === "devolucion" ? "Administrador" : "Supervisor";
  const titulo = TITULOS[tipo];
  const referencia = datos.referencia?.trim();
  const novedad = datos.observacion?.trim() || "[Observaciones por completar]";
  let firmaDetallada = 0;
  const propositos: Record<DatosActaWord["tipo"], string> = {
    interna: `Se deja constancia del ingreso de los bienes detallados a ${destino}. El control de custodia corresponde a Administración General.`,
    recepcion: `Se deja constancia de la entrega efectiva de los bienes detallados desde ${origen} a ${destino}.${referencia ? ` Solicitud de referencia ${referencia}.` : ""}`,
    devolucion: `Se deja constancia de la devolución de los bienes detallados desde ${origen} a ${destino}.${referencia ? ` Referencia ${referencia}.` : ""}`,
    prestamo: `Primera. Objeto. Se entregan en calidad de préstamo los bienes detallados desde ${origen} a ${destino}.${referencia ? ` Referencia del préstamo ${referencia}.` : ""}`,
  };

  return xml.replace(/<w:p(?=[\s>])[\s\S]*?<\/w:p>/g, (parrafo) => {
    const partes: string[] = [];
    reemplazarNodosTexto(parrafo, (texto) => { partes.push(texto); return undefined; });
    const texto = partes.join("").trim();
    if (texto.startsWith("ACTA DE ")) return escribirCelda(parrafo, titulo);
    if (tipo === "prestamo" && referencia && /^No\.\s+_+-\d{4}$/.test(texto)) {
      return escribirCelda(parrafo, `No. ${referencia}`);
    }
    if (texto.startsWith("En la ciudad de Manta")) {
      return escribirCelda(parrafo, `En la ciudad de Manta, el ${fechaLarga(datos.fecha)}, comparecen a la firma de la presente acta.`);
    }
    if (texto.startsWith("Por una parte")) {
      return escribirCelda(parrafo, `Comparecen ${entregante}, en calidad de ${cargoEntrega}, y ${receptor}, en calidad de ${cargoRecepcion}.`);
    }
    if (texto.startsWith("A continuación, se detallan") || texto.startsWith("La entrega se realiza")) {
      return escribirCelda(parrafo, propositos[tipo]);
    }
    if (texto.startsWith("Observación:")) return escribirCelda(parrafo, `Observaciones. ${novedad}`);
    if (texto.startsWith("Para constancia")) {
      if (tipo === "prestamo" && datos.tipo === "prestamo") {
        const condiciones = escribirCelda(parrafo, "Segunda. Condiciones del préstamo. Los bienes deben utilizarse para el fin acordado, conservarse y devolverse con sus accesorios. Su cesión requiere autorización.");
        const plazo = escribirCelda(parrafo, `Tercera. Plazo. Desde el ${fechaLarga(datos.fecha)} hasta el ${fechaLarga(datos.fechaDevolucion)}.`);
        return condiciones + plazo;
      }
      return escribirCelda(parrafo, "Para constancia, las partes suscriben la presente acta en el lugar y fecha señalados.");
    }
    if (texto === "ENTREGA") {
      if (tipo === "devolucion") return escribirCelda(parrafo, "DEVUELVE");
      if (tipo === "interna") return escribirCelda(parrafo, "CUSTODIO");
    }
    if (texto.includes("[Nombre completo]") || texto.startsWith("[Nombre del/la")) {
      const esEntrega = texto.includes("[Nombre completo]") ? firmaDetallada++ === 0 : texto.startsWith("[Nombre del/la Entregante]");
      return reemplazarNodosTexto(parrafo, (fragmento) => {
        if (["[Nombre completo]", "[Nombre del/la Entregante]", "[Nombre del/la Receptor/a]"].includes(fragmento)) {
          return esEntrega ? entregante : receptor;
        }
        if (fragmento === "[Cargo]") return esEntrega ? cargoEntrega : cargoRecepcion;
        if (fragmento === "[Dependencia]" || fragmento === "[Área / Bodega / Sucursal]") {
          if (tipo === "interna") return esEntrega ? "Administración General" : "Gerencia General";
          return esEntrega ? origen : destino;
        }
        return undefined;
      });
    }
    return parrafo.replace(/No\. ____-2026/g, `No. ____-${anio === "[Año]" ? "2026" : anio}`);
  });
}

/** Actualiza una celda de una tabla sin perder sus bordes, fuentes ni estilos. */
function escribirCelda(celda: string, nuevoTexto: string): string {
  let escrito = false;
  return reemplazarNodosTexto(celda, () => {
    if (escrito) return "";
    escrito = true;
    return nuevoTexto;
  });
}

function rellenarFilasDeBienes(xml: string, datos: DatosActaWord): string {
  let tablaVigente = 0;
  return xml.replace(/<w:tbl>[\s\S]*?<\/w:tbl>/g, (tabla) => {
    const detallada = usaTablaDetallada(datos.tipo);
    // La primera tabla del formato breve guarda el número del acta.
    const indiceTabla = tablaVigente++;
    if (indiceTabla !== (detallada ? 0 : 1)) return tabla;
    let indiceFila = 0;
    return tabla.replace(/<w:tr(?=[\s>])[\s\S]*?<\/w:tr>/g, (fila) => {
      const i = indiceFila++;
      if (i === 0) return fila;
      if (i > 1) return "";
      const atributos = datos.atributos;
      const cantidad = `${datos.cantidad} ${datos.unidad || ""}`.trim();
      const bien = datos.tipo === "prestamo" && datos.codigo ? `${datos.bien} · ${datos.codigo}` : datos.bien;
      const columnas = detallada
        ? ["1", datos.codigo || "[Código por completar]", datos.bien, cantidad, atributos?.serie ?? "",
          atributos?.modelo ?? "", atributos?.marca ?? "", atributos?.material ?? "", atributos?.color ?? "",
          datos.destino, atributos?.procedencia ?? ""]
        : ["1", bien, cantidad];
      let columna = 0;
      return fila.replace(/<w:tc>[\s\S]*?<\/w:tc>/g, (celda) => escribirCelda(celda, columnas[columna++] ?? ""));
    });
  });
}

export async function crearActaWord(datos: DatosActaWord, bytesPlantilla?: ArrayBuffer): Promise<Uint8Array> {
  const cargadorZip: LectorZip = JSZip;
  const plantilla = usaTablaDetallada(datos.tipo) ? plantillaRecepcion : plantillaEntrega;
  let contenido: ArrayBuffer;
  if (bytesPlantilla) contenido = bytesPlantilla;
  else {
    const respuesta = await fetch(plantilla);
    if (!respuesta.ok) throw new Error("No se pudo cargar la plantilla institucional.");
    contenido = await respuesta.arrayBuffer();
  }
  const zip = await cargadorZip.loadAsync(contenido);
  const parte = zip.file("word/document.xml");
  if (!parte) throw new Error("La plantilla Word no contiene su documento principal.");
  const original = await parte.async("string");
  if (!original.includes(NAMESPACE_DOCX)) throw new Error("El formato de la plantilla Word no es compatible.");
  const documento = rellenarFilasDeBienes(reemplazarTextosDocumentales(original, datos), datos);
  zip.file("word/document.xml", documento);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

export async function descargarActaWord(datos: DatosActaWord): Promise<void> {
  const docx = await crearActaWord(datos);
  const referencia = datos.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 28);
  const clase = datos.tipo.charAt(0).toUpperCase() + datos.tipo.slice(1);
  const nombre = `${datos.revertido ? "REVERTIDA_" : ""}Acta_${clase}_${referencia}.docx`;
  const url = URL.createObjectURL(new Blob([docx as BlobPart], { type: TIPO_DOCX }));
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
