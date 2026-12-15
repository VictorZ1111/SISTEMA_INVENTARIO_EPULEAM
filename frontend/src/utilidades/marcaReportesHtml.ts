import logoOriginal from "../assets/logos/logo-documentos-inicio-verde.png";
import franjaSuperior from "../assets/logos/franja-superior-reportes.png";
import franjaInferior from "../assets/logos/franja-inferior-reportes.png";
import { ocultarReferenciaSolicitud } from "./referenciasInternas";

export function escaparHtmlReporte(valor: string | number | null | undefined): string {
  return String(valor ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

interface OpcionesReporte {
  numero: string;
  titulo: string;
  periodo: string;
  contenido: string;
  firmas?: string[];
}

async function cargarImagen(url: string): Promise<HTMLImageElement> {
  const imagen = new Image();
  imagen.src = url;
  await imagen.decode();
  return imagen;
}

export async function descargarReporteInstitucional({ numero, titulo, periodo, contenido, firmas = [] }: OpcionesReporte) {
  const [{ jsPDF }, { autoTable }, logo, superior, inferior] = await Promise.all([
    import("jspdf"), import("jspdf-autotable"), cargarImagen(logoOriginal),
    cargarImagen(franjaSuperior), cargarImagen(franjaInferior),
  ]);
  const doc = new jsPDF({ orientation: "landscape", format: "a4" });
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  const margen = 12;
  const anchoTexto = ancho - 2 * margen;
  const textoSeguro = ocultarReferenciaSolicitud;
  let y = 34;
  const escribir = (texto: string, tamano: number, negrita = false) => {
    doc.setFont("helvetica", negrita ? "bold" : "normal");
    doc.setFontSize(tamano);
    doc.setTextColor(22, 48, 82);
    const lineas = doc.splitTextToSize(textoSeguro(texto), anchoTexto);
    for (const linea of lineas) {
      if (y > alto - 22) {
        doc.addPage();
        y = 34;
      }
      doc.text(linea, margen, y);
      y += tamano * 0.43;
    }
    y += 2;
  };

  escribir(titulo.toUpperCase(), 16, true);
  escribir(periodo, 10);
  const cuerpo = new DOMParser().parseFromString(contenido, "text/html").body;
  for (const elemento of cuerpo.children) {
    if (elemento.tagName !== "TABLE") {
      const texto = elemento.textContent?.trim();
      if (texto) escribir(texto, elemento.tagName === "H2" ? 12 : 9, elemento.tagName === "H2");
      continue;
    }
    const tabla = elemento as HTMLTableElement;
    const filas = (seccion: HTMLTableSectionElement | null) => Array.from(seccion?.rows ?? [], fila =>
      Array.from(fila.cells, celda => ({ content: textoSeguro(celda.textContent ?? ""), colSpan: celda.colSpan })),
    );
    let finalTabla = y;
    autoTable(doc, {
      head: filas(tabla.tHead),
      body: filas(tabla.tBodies[0] ?? null),
      startY: y,
      margin: { top: 34, bottom: 19, left: margen, right: margen },
      theme: "grid",
      styles: { fontSize: 8, cellPadding: 2, overflow: "linebreak", lineColor: [198, 216, 232] },
      headStyles: { fillColor: [233, 242, 250], textColor: [23, 59, 104] },
      alternateRowStyles: { fillColor: [247, 251, 255] },
      rowPageBreak: "avoid",
      didDrawPage: ({ cursor }) => { finalTabla = cursor?.y ?? finalTabla; },
    });
    y = finalTabla + 8;
  }
  if (firmas.length) {
    if (y + 22 > alto - 18) { doc.addPage(); y = 34; }
    const anchoFirma = anchoTexto / firmas.length;
    firmas.forEach((firma, i) => {
      const centro = margen + anchoFirma * (i + 0.5);
      doc.setDrawColor(80, 98, 123);
      doc.line(centro - 30, y + 12, centro + 30, y + 12);
      doc.setFontSize(9);
      doc.text(textoSeguro(firma), centro, y + 17, { align: "center" });
    });
  }
  const total = doc.getNumberOfPages();
  for (let pagina = 1; pagina <= total; pagina++) {
    doc.setPage(pagina);
    doc.addImage(logo, "PNG", margen, 5, 62, 20, "logo");
    doc.addImage(superior, "PNG", 85, 5, ancho - 97, 17, "franja-superior");
    doc.addImage(inferior, "PNG", margen, alto - 12, anchoTexto, 9, "franja-inferior");
    doc.setFontSize(8);
    doc.setTextColor(71, 94, 119);
    doc.text(`${numero} · ${pagina}/${total}`, ancho - margen, alto - 14, { align: "right" });
  }
  doc.setProperties({ title: `${titulo} - ${numero}` });
  doc.save(`${numero}.pdf`);
}
