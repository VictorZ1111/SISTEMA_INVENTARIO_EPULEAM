import type { DataSourceOptions } from "typeorm";

type VariablesPostgres = (nombre: string) => string | undefined;
type OpcionesConexion = Pick<
  Extract<DataSourceOptions, { type: "postgres" }>, "url" | "host" | "port" | "username" | "password" | "database" | "ssl" | "extra"
>;

export function configuracionPostgres(
  leer: VariablesPostgres,
  paraMigraciones = false,
): OpcionesConexion {
  const urlConexion = (paraMigraciones ? leer("DATABASE_URL_UNPOOLED")?.trim() : undefined) ||
    leer("DATABASE_URL")?.trim();

  if (urlConexion) {
    let url: URL;

    try {
      url = new URL(urlConexion);
    } catch {
      throw new Error("La URL de PostgreSQL no es válida.");
    }

    if (!["postgres:", "postgresql:"].includes(url.protocol) ||
        !url.hostname || !url.username || !url.password || url.pathname.length < 2) {
      throw new Error("La URL de PostgreSQL debe incluir un servidor, un usuario, una contraseña y una base.");
    }

    // El controlador pg da prioridad a estos parámetros sobre el objeto ssl.
    for (const parametro of ["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert", "uselibpqcompat"]) {
      url.searchParams.delete(parametro);
    }

    return {
      url: url.toString(),
      ssl: { rejectUnauthorized: true },
      extra: { enableChannelBinding: true },
    };
  }

  const host = leer("DB_HOST");
  const username = leer("DB_USERNAME");
  const password = leer("DB_PASSWORD");
  const database = leer("DB_DATABASE");

  if (!host || !username || !password || !database) {
    throw new Error("Configura DATABASE_URL o completa DB_HOST, DB_USERNAME, DB_PASSWORD y DB_DATABASE.");
  }

  return {
    host,
    port: Number(leer("DB_PORT") ?? 5432),
    username,
    password,
    database,
    ssl: leer("DB_SSL") === "true" ? { rejectUnauthorized: true } : false,
  };
}
