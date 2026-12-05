import { configuracionPostgres } from "./configuracion-postgres";

describe("configuracionPostgres", () => {
  const postgresLocal = {
    DB_HOST: "localhost",
    DB_PORT: "5433",
    DB_USERNAME: "usuario",
    DB_PASSWORD: "clave-local",
    DB_DATABASE: "epuleam",
  };
  const conexionNeon = {
    DATABASE_URL: "postgresql://usuario:clave@ep-demo-pooler.example.test/epuleam?sslmode=require&channel_binding=require",
    DATABASE_URL_UNPOOLED: "postgresql://usuario:clave@ep-demo.example.test/epuleam?sslmode=require",
  };
  const leer = (variables: Record<string, string>) => (nombre: string) => variables[nombre];

  it("preserva la conexión local por variables DB_*", () => {
    expect(configuracionPostgres(leer(postgresLocal))).toEqual({
      host: "localhost", port: 5433, username: "usuario", password: "clave-local", database: "epuleam", ssl: false,
    });
  });

  it("usa la URL del pool en la aplicación y verifica el certificado TLS", () => {
    const opciones = configuracionPostgres(leer({ ...postgresLocal, ...conexionNeon }));
    expect(opciones.url).toBe(
      "postgresql://usuario:clave@ep-demo-pooler.example.test/epuleam?channel_binding=require",
    );
    expect(opciones.ssl).toEqual({ rejectUnauthorized: true });
    expect(opciones.extra).toEqual({ enableChannelBinding: true });
  });

  it("prioriza la conexión directa para las migraciones", () => {
    expect(configuracionPostgres(leer(conexionNeon), true).url).toBe(
      "postgresql://usuario:clave@ep-demo.example.test/epuleam",
    );
  });

  it("informa una URL incorrecta sin exponer su contenido", () => {
    expect(() => configuracionPostgres(leer({ DATABASE_URL: "clave privada mal formada" })))
      .toThrow("La URL de PostgreSQL no es válida.");
  });
});
