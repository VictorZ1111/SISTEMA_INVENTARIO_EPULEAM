import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Secretos recuperables exclusivamente con una clave privada de 32 bytes.
 * ACCESS_CODE_ENCRYPTION_KEY = 64 dígitos hexadecimales (no guardar en Git).
 * Formato versionado: v1.<nonce>.<authTag>.<ciphertext>, en base64url.
 */
function obtenerClave(variable: string | undefined): Buffer {
  if (!variable || !/^[a-fA-F0-9]{64}$/.test(variable)) {
    throw new Error(
      "ACCESS_CODE_ENCRYPTION_KEY no está configurada. Debe contener 64 caracteres hexadecimales.",
    );
  }
  return Buffer.from(variable, "hex");
}

export function cifrarCodigoAcceso(codigo: string, variable: string | undefined): string {
  const clave = obtenerClave(variable);
  const nonce = randomBytes(12);
  const cifrador = createCipheriv("aes-256-gcm", clave, nonce);
  const cuerpo = Buffer.concat([cifrador.update(codigo, "utf8"), cifrador.final()]);
  const etiqueta = cifrador.getAuthTag();
  return `v1.${nonce.toString("base64url")}.${etiqueta.toString("base64url")}.${cuerpo.toString("base64url")}`;
}

export function descifrarCodigoAcceso(cifrado: string, variable: string | undefined): string {
  const [version, nonce, etiqueta, cuerpo, extra] = cifrado.split(".");
  if (version !== "v1" || !nonce || !etiqueta || !cuerpo || extra) {
    throw new Error("Formato de código cifrado no válido.");
  }
  const descifrador = createDecipheriv(
    "aes-256-gcm",
    obtenerClave(variable),
    Buffer.from(nonce, "base64url"),
  );
  descifrador.setAuthTag(Buffer.from(etiqueta, "base64url"));
  return Buffer.concat([
    descifrador.update(Buffer.from(cuerpo, "base64url")),
    descifrador.final(),
  ]).toString("utf8");
}
