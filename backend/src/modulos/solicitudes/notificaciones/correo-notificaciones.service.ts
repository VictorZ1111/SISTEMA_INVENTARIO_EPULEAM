import { programarAvisosDelDia } from "./avisos-programados";
import { obtenerResumenStockVisible } from "./resumen-stock";
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createTransport } from "nodemailer";
import { DataSource } from "typeorm";

import { RolUsuario } from "../../usuarios/enums/rol-usuario.enum";
import type { EventoNotificacionSolicitud } from "./notificacion-solicitud.entity";
import { NotificacionesSolicitudesService } from "./notificaciones-solicitudes.service";

interface AvisoPendiente {
  id: string;
  destinatario_id: string;
  solicitud_id: string | null;
  producto_id: string | null;
  prestamo_id: string | null;
  detalle_aviso: string | null;
  producto: string | null;
  codigo_producto: string | null;
  solicitante: string | null;
  ubicacion: string | null;
  unidad: string | null;
  stock_actual: string | null;
  evento: EventoNotificacionSolicitud;
  correo_intentos: number;
  correo: string;
  rol: RolUsuario;
  estado: string;
}

const asuntos: Record<EventoNotificacionSolicitud, string> = {
  nueva_responsable: "Nueva solicitud pendiente",
  nueva_supervisor: "Nueva solicitud pendiente",
  editada_responsable: "Solicitud editada",
  editada_supervisor: "Solicitud editada",
  parcial: "Solicitud atendida parcialmente",
  atendida: "Solicitud atendida",
  rechazada: "Solicitud rechazada",
  solicitud_revertida: "Se revirtió la atención de tu solicitud",
  pendientes_rechazados: "Saldo pendiente de solicitud rechazado",
  abastecimiento: "Nuevo abastecimiento de bienes",
  codigo_actualizado: "Código de acceso actualizado",
  horario_actualizado: "Horario de solicitudes actualizado",
  rol_actualizado: "Rol actualizado",
  cuenta_reactivada: "Cuenta habilitada",
  solicitudes_restringidas: "Solicitudes restringidas temporalmente",
  solicitudes_habilitadas: "Solicitudes habilitadas temporalmente",
  correo_actualizado: "Correo institucional actualizado",
  stock_bajo: "Producto próximo a terminarse",
  stock_critico: "Producto por terminarse",
  stock_resumen_semanal: "Resumen semanal de stock bajo",
  prestamo_entregado: "Préstamo registrado",
  prestamo_devuelto_parcial: "Devolución parcial de préstamo",
  prestamo_devuelto: "Préstamo devuelto",
  prestamo_revertido: "Préstamo revertido",
  prestamo_vence_hoy: "El préstamo vence hoy",
  prestamo_vencido: "Préstamo vencido",
  stock_agotado: "Alerta de producto agotado",
};

const INTENTOS_MAXIMOS = 5;
const ESPERA_CORREO_MS = 3500;

class ErrorProveedorCorreo extends Error {
  constructor(readonly estado: number, readonly esperaSegundos = 60) {
    super(`El proveedor de correo respondió con estado ${estado}.`);
  }
}

@Injectable()
export class CorreoNotificacionesService {
  private readonly logger = new Logger(CorreoNotificacionesService.name);
  private token?: { valor: string; expira: number };
  private solicitandoToken?: Promise<string>;
  private transporteSmtp?: ReturnType<typeof createTransport>;

  constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly notificaciones: NotificacionesSolicitudesService,
  ) {}

  generarProgramadas() {
    return programarAvisosDelDia(this.db);
  }

  async procesar(limite = 4): Promise<number> {
    if (!this.config.get<boolean>("CORREO_HABILITADO")) return 0;

    // La reserva se confirma antes de llamar al proveedor de correo. Otra instancia omite las filas reservadas.
    const avisos = await this.db.query<AvisoPendiente[]>(`
      WITH disponibles AS (
        SELECT id FROM notificaciones_solicitudes
        WHERE (correo_proximo_intento <= now() OR (
          (bodega_id IS NOT NULL OR prestamo_id IS NOT NULL OR semana_stock IS NOT NULL)
          AND correo_proximo_intento IS NULL AND correo_intentos = 0 AND correo_resultado IS NULL
        ))
          AND correo_intentos < $1
        ORDER BY (correo_intentos = 0 AND evento IN ('nueva_responsable', 'nueva_supervisor')) DESC, correo_proximo_intento NULLS FIRST, id
        LIMIT $2 FOR UPDATE SKIP LOCKED
      ), lote AS (
        UPDATE notificaciones_solicitudes n
        SET correo_intentos = n.correo_intentos + 1,
            correo_proximo_intento = now() + interval '2 minutes'
        FROM disponibles
        WHERE n.id = disponibles.id
        RETURNING n.id, n.destinatario_id, n.solicitud_id, n.producto_id, n.prestamo_id, n.detalle_aviso, n.bodega_id,
          n.evento, n.correo_intentos, n.stock_actual
      )
      SELECT lote.*, u.correo, u.rol, u.estado, p.nombre AS producto, p.codigo AS codigo_producto,
        solicitante.nombre AS solicitante,
        CASE WHEN b.tipo = 'stock_supervisor'
          THEN concat_ws(' · ', 'Stock del supervisor', area.nombre)
          ELSE b.nombre END AS ubicacion
      FROM lote JOIN usuarios u ON u.id = lote.destinatario_id
      LEFT JOIN productos p ON p.id = lote.producto_id
      LEFT JOIN bodegas b ON b.id = lote.bodega_id
      LEFT JOIN bodegas area ON area.id = b.bodega_padre_id
      LEFT JOIN solicitudes s ON s.id = lote.solicitud_id
      LEFT JOIN usuarios solicitante ON solicitante.id = s.usuario_solicitante_id
    `, [INTENTOS_MAXIMOS, limite]);

    await Promise.all(avisos.map((aviso) => this.enviar(aviso)));
    return avisos.length;
  }

  private async enviar(aviso: AvisoPendiente) {
    const proveedor = this.config.get<string>("CORREO_PROVEEDOR", "graph");
    const correo = aviso.correo.trim().toLowerCase();
    const dominioDestino = this.config.get<string>("CORREO_DOMINIO_DESTINO")?.trim().toLowerCase();
    const destinatarioPermitido = proveedor === "resend"
      ? correo === this.config.getOrThrow<string>("CORREO_DESTINO_PRUEBA").toLowerCase()
      : Boolean(correo) && (!dominioDestino || correo.endsWith(`@${dominioDestino}`));
    const aunVisible = aviso.estado === "activo" && destinatarioPermitido &&
      await this.notificaciones.avisoVisible({ id: aviso.destinatario_id, rol: aviso.rol }, aviso.id);

    if (!aunVisible) {
      await this.finalizar(aviso, "omitido", null);
      return;
    }

    try {
      const frontend = new URL(this.config.get<string>("NOTIFICACIONES_URL_PUBLICA") ||
        this.config.getOrThrow<string>("FRONTEND_URL"));
      const publico = !["localhost", "127.0.0.1", "[::1]"].includes(frontend.hostname);
      if (!frontend.pathname.endsWith("/")) frontend.pathname += "/";
      const rol = aviso.rol === RolUsuario.ADMINISTRADOR ? "admin" : aviso.rol;
      const ruta = aviso.prestamo_id ? `/${rol}/prestamos`
        : aviso.solicitud_id ? `/${rol}/solicitudes`
        : aviso.producto_id && rol === "admin" ? "/admin/inventario"
        : aviso.evento === "abastecimiento" ? "/supervisor/stock" : `/${rol}`;
      const enlace = new URL(ruta.slice(1), frontend);
      if (aviso.prestamo_id) enlace.searchParams.set("prestamo", aviso.prestamo_id);
      else if (aviso.solicitud_id) enlace.searchParams.set("solicitud", aviso.solicitud_id);
      if (aviso.producto_id && rol === "admin") enlace.searchParams.set("producto", aviso.producto_id);

      const asunto = `EPULEAM — ${asuntos[aviso.evento]}`;
      let detalle = aviso.detalle_aviso ?? "";
      if (aviso.evento === "nueva_responsable" || aviso.evento === "nueva_supervisor") {
        detalle = aviso.solicitante
          ? `Tienes una solicitud pendiente de ${aviso.solicitante}.`
          : "Tienes una solicitud pendiente.";
      }
      if (aviso.producto && aviso.stock_actual !== null) {
        detalle = `${aviso.producto} · ${aviso.ubicacion || "Inventario General"} · ${Number(aviso.stock_actual)}`;
        if (aviso.codigo_producto) detalle += `\nCódigo: ${aviso.codigo_producto}`;
      }
      if (aviso.evento === "stock_resumen_semanal") {
        const lineas = await obtenerResumenStockVisible(this.db, aviso.id, aviso.destinatario_id);
        if (!lineas.length) {
          await this.finalizar(aviso, "omitido", null);
          return;
        }
        const categorizar = (nivel: 1 | 2) => lineas.filter((linea) => linea.nivel === nivel)
          .map(({ codigo, bien, ubicacion, cantidad }) => `- ${bien} · ${ubicacion}: ${cantidad} · Código: ${codigo}`)
          .join("\n");
        const grupos = [{ nivel: 2, titulo: "Por terminarse (1 a 3)" },
          { nivel: 1, titulo: "Próximos a terminarse (10 a 15)" }] as const;
        detalle = grupos
          .map(({ nivel, titulo }) => ({ titulo, listado: categorizar(nivel) }))
          .filter(({ listado }) => Boolean(listado))
          .map(({ titulo, listado }) => `${titulo}\n${listado}`).join("\n\n");
      }
      detalle = detalle.replace(/\b(?:REV-)?SOL-[A-Z0-9-]+\b/gi, "").trim();
      const enlacePublico = publico ? enlace.href : undefined;
      const logoPublico = this.config.get<string>("NOTIFICACIONES_URL_LOGO") || (
        publico && frontend.protocol === "https:"
          ? new URL("logo-correo-epuleam.png", frontend).href
          : undefined
      );
      const texto = [asuntos[aviso.evento], detalle, enlacePublico
        ? `Consulta el aviso en el sistema con tu cuenta:\n${enlacePublico}`
        : "Consulta el aviso en el Sistema de Inventario EPULEAM."]
        .filter(Boolean).join("\n\n");

      if (proveedor === "resend") {
        await this.enviarPorResend(aviso.id, correo, asunto, texto);
      } else if (proveedor === "smtp") {
        await this.enviarPorSmtp(aviso.id, correo, asunto, texto, detalle, enlacePublico, logoPublico);
      } else {
        await this.enviarPorGraph(correo, asunto, texto);
      }
    } catch (error) {
      const respuestaSmtp: unknown = typeof error === "object" && error !== null && "responseCode" in error
        ? error.responseCode : undefined;
      const estado = error instanceof ErrorProveedorCorreo ? error.estado
        : typeof respuestaSmtp === "number" ? respuestaSmtp : undefined;
      const reintentar = estado === undefined || (proveedor === "smtp"
        ? estado >= 400 && estado < 500
        : estado === 401 || estado === 429 || estado >= 500);
      const esperaSegundos = error instanceof ErrorProveedorCorreo ? error.esperaSegundos : 60;
      const proximo = reintentar && aviso.correo_intentos < INTENTOS_MAXIMOS
        ? new Date(Date.now() + Math.max(esperaSegundos, 30 * 2 ** aviso.correo_intentos) * 1000) : null;
      this.logger.warn(estado === undefined
        ? `Correo ${proveedor}: error de transporte.`
        : `Correo ${proveedor}: código ${estado}.`);
      await this.finalizar(aviso, proximo ? "reintento" : "fallido", proximo);
      return;
    }

    await this.finalizar(aviso, "aceptado", null);
  }

  private async enviarPorSmtp(id: string, correo: string, asunto: string, texto: string, detalle: string, enlace?: string, logo?: string) {
    const htmlSeguro = (valor: string) => valor.replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const titulo = htmlSeguro(asunto.replace(/^EPULEAM — /, ""));
    const cuerpo = htmlSeguro(detalle).replace(/\n/g, "<br>");
    const html = `<!doctype html><html lang="es"><body style="margin:0;padding:24px 12px;background:#eef2f7;color:#18253a;font-family:Calibri,'Segoe UI',Arial,sans-serif">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:auto;background:#fff;border:1px solid #dce4ee;border-radius:16px">
        <tr><td align="center" style="padding:12px 24px;border-bottom:1px solid #e4eaf1">
          ${logo ? `<img src="${htmlSeguro(logo)}" alt="EP ULEAM" width="128" height="128" style="display:block;margin:0 auto;border:0">`
            : '<strong style="color:#102a4c">EP ULEAM</strong>'}
        </td></tr>
        <tr><td style="padding:24px 28px 30px;font-size:17px;line-height:1.5">
          <h1 style="font-size:25px;line-height:1.2;margin:0 0 16px;color:#102a4c">${titulo}</h1>
          ${cuerpo ? `<div style="background:#f1f5fa;border-left:4px solid #235a99;padding:14px 16px;margin:0 0 20px">${cuerpo}</div>` : ""}
          <p style="margin:0 0 16px">Consulta el detalle en el Sistema de Inventario EP ULEAM.</p>
          ${enlace ? `<a href="${htmlSeguro(enlace)}" style="display:inline-block;background:#13355f;color:#fff;padding:11px 19px;border-radius:8px;text-decoration:none;font-weight:bold">Abrir el sistema</a>` : ""}
        </td></tr>
        <tr><td style="font-size:13px;color:#4b5d74;border-top:1px solid #e4eaf1;padding:13px 28px">Notificación automática del Sistema de Inventario</td></tr>
      </table>
    </body></html>`;
    const remitente = this.config.getOrThrow<string>("SMTP_USER");
    const puerto = this.config.get<number>("SMTP_PORT", 465);
    this.transporteSmtp ??= createTransport({
      host: this.config.getOrThrow<string>("SMTP_HOST"),
      port: puerto,
      secure: puerto === 465,
      requireTLS: puerto !== 465,
      auth: { user: remitente, pass: this.config.getOrThrow<string>("SMTP_PASSWORD") },
      connectionTimeout: 8000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
      tls: { minVersion: "TLSv1.2" },
    });

    await this.transporteSmtp.sendMail({
      from: { name: "Sistema de Inventario EPULEAM", address: remitente },
      to: correo,
      subject: asunto,
      text: texto,
      html,
      messageId: `<${id}@${remitente.split("@")[1]}>`,
    });
  }

  private async enviarPorResend(id: string, correo: string, asunto: string, texto: string) {
    const respuesta = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.config.getOrThrow<string>("RESEND_API_KEY")}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `epuleam-notificacion/${id}`,
      },
      signal: AbortSignal.timeout(ESPERA_CORREO_MS),
      body: JSON.stringify({
        from: "EPULEAM <onboarding@resend.dev>",
        to: [correo],
        subject: asunto,
        text: texto,
      }),
    });
    if (!respuesta.ok) this.lanzarErrorProveedor(respuesta);
  }

  private async enviarPorGraph(correo: string, asunto: string, texto: string) {
    const remitente = this.config.getOrThrow<string>("GRAPH_REMITENTE");
    const token = await this.obtenerToken();
    const respuesta = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(remitente)}/sendMail`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(ESPERA_CORREO_MS),
      body: JSON.stringify({
        message: {
          subject: asunto,
          body: { contentType: "Text", content: texto },
          toRecipients: [{ emailAddress: { address: correo } }],
        },
      }),
    });
    if (respuesta.status === 401) this.token = undefined;
    if (respuesta.status !== 202) this.lanzarErrorProveedor(respuesta);
  }

  private lanzarErrorProveedor(respuesta: Response): never {
    const reintentarEn = Number(respuesta.headers.get("Retry-After"));
    throw new ErrorProveedorCorreo(respuesta.status, reintentarEn > 0 ? reintentarEn : 60);
  }

  private async finalizar(aviso: AvisoPendiente, resultado: string, proximo: Date | null) {
    await this.db.query(`
      UPDATE notificaciones_solicitudes
      SET correo_proximo_intento = $3, correo_resultado = $4::varchar,
          correo_aceptado_at = CASE WHEN $4::varchar = 'aceptado' THEN now() ELSE NULL END
      WHERE id = $1 AND correo_intentos = $2
    `, [aviso.id, aviso.correo_intentos, proximo, resultado]);
  }

  private obtenerToken() {
    if (this.token && this.token.expira > Date.now()) return Promise.resolve(this.token.valor);
    this.solicitandoToken ??= this.solicitarToken().finally(() => { this.solicitandoToken = undefined; });
    return this.solicitandoToken;
  }

  private async solicitarToken() {
    const tenant = this.config.getOrThrow<string>("GRAPH_TENANT_ID");
    const respuesta = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.config.getOrThrow<string>("GRAPH_CLIENT_ID"),
        client_secret: this.config.getOrThrow<string>("GRAPH_CLIENT_SECRET"),
        scope: "https://graph.microsoft.com/.default",
        grant_type: "client_credentials",
      }),
      signal: AbortSignal.timeout(ESPERA_CORREO_MS),
    });
    if (!respuesta.ok) this.lanzarErrorProveedor(respuesta);
    const datos = await respuesta.json() as { access_token: string; expires_in: number };
    this.token = { valor: datos.access_token, expira: Date.now() + Math.max(0, datos.expires_in - 60) * 1000 };
    return datos.access_token;
  }
}
