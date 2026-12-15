import { PrestamosModule } from "./modulos/prestamos/prestamos.module";
import { UnidadesModule } from "./modulos/unidades/unidades.module";
import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { TypeOrmModule } from "@nestjs/typeorm";
import * as Joi from "joi";

import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { configuracionPostgres } from "./database/configuracion-postgres";
import { AsignacionesModule } from "./modulos/asignaciones/asignaciones.module";
import { AuthModule } from "./modulos/auth/auth.module";
import { BodegasModule } from "./modulos/bodegas/bodegas.module";
import { CategoriasModule } from "./modulos/categorias/categorias.module";
import { InventarioModule } from "./modulos/inventario/inventario.module";
import { MovimientosModule } from "./modulos/movimientos/movimientos.module";
import { ProductosModule } from "./modulos/productos/productos.module";
import { ReportesModule } from "./modulos/reportes/reportes.module";
import { SolicitudesModule } from "./modulos/solicitudes/solicitudes.module";
import { UsuariosModule } from "./modulos/usuarios/usuarios.module";
import * as pg from "pg";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validationSchema: Joi.object({
        NODE_ENV: Joi.string()
          .valid("development", "production", "test")
          .default("development"),
        PORT: Joi.number().port().default(3000),

        DATABASE_URL: Joi.string().trim().empty("").uri({ scheme: ["postgres", "postgresql"] }),
        DB_HOST: Joi.string().when("DATABASE_URL", { is: Joi.exist(), otherwise: Joi.required() }),
        DB_PORT: Joi.number().port().default(5432),
        DB_USERNAME: Joi.string().when("DATABASE_URL", { is: Joi.exist(), otherwise: Joi.required() }),
        DB_PASSWORD: Joi.string().when("DATABASE_URL", { is: Joi.exist(), otherwise: Joi.required() }),
        DB_DATABASE: Joi.string().when("DATABASE_URL", { is: Joi.exist(), otherwise: Joi.required() }),
        DB_SSL: Joi.boolean().default(false),

        CORREO_HABILITADO: Joi.boolean().default(false),
        CORREO_PROVEEDOR: Joi.string().valid("graph", "resend", "smtp").default("graph"),
        CORREO_DESTINO_PRUEBA: Joi.string().email().when("CORREO_HABILITADO", {
          is: true, then: Joi.when("CORREO_PROVEEDOR", { is: "resend", then: Joi.required() }),
        }),
        RESEND_API_KEY: Joi.string().when("CORREO_HABILITADO", {
          is: true, then: Joi.when("CORREO_PROVEEDOR", { is: "resend", then: Joi.required() }),
        }),
        CORREO_DOMINIO_DESTINO: Joi.string().trim().domain().empty(""),
        GRAPH_TENANT_ID: Joi.string().guid().when("CORREO_HABILITADO", {
          is: true, then: Joi.when("CORREO_PROVEEDOR", { is: "graph", then: Joi.required() }),
        }),
        GRAPH_CLIENT_ID: Joi.string().guid().when("CORREO_HABILITADO", {
          is: true, then: Joi.when("CORREO_PROVEEDOR", { is: "graph", then: Joi.required() }),
        }),
        GRAPH_CLIENT_SECRET: Joi.string().when("CORREO_HABILITADO", {
          is: true, then: Joi.when("CORREO_PROVEEDOR", { is: "graph", then: Joi.required() }),
        }),
        GRAPH_REMITENTE: Joi.string().email().when("CORREO_HABILITADO", {
          is: true, then: Joi.when("CORREO_PROVEEDOR", { is: "graph", then: Joi.required() }),
        }),
        SMTP_HOST: Joi.string().trim().hostname().when("CORREO_HABILITADO", {
          is: true, then: Joi.when("CORREO_PROVEEDOR", { is: "smtp", then: Joi.required() }),
        }),
        SMTP_PORT: Joi.number().valid(465, 587).default(465),
        SMTP_USER: Joi.string().email().when("CORREO_HABILITADO", {
          is: true, then: Joi.when("CORREO_PROVEEDOR", { is: "smtp", then: Joi.required() }),
        }),
        SMTP_PASSWORD: Joi.string().when("CORREO_HABILITADO", {
          is: true, then: Joi.when("CORREO_PROVEEDOR", { is: "smtp", then: Joi.required() }),
        }),
        CRON_SECRET: Joi.string().min(16),

        NOTIFICACIONES_URL_LOGO: Joi.string().trim().uri({ scheme: ["https"] }).empty(""),
        NOTIFICACIONES_URL_PUBLICA: Joi.string().trim().uri({ scheme: ["https", "http"] }).empty(""),
        FRONTEND_URL: Joi.string().uri().required(),

        JWT_SECRET: Joi.string().min(64).required(),
        JWT_EXPIRES_IN: Joi.string().default("8h"),
        ACCESS_CODE_PEPPER: Joi.string().min(64).required(),
        ACCESS_CODE_ENCRYPTION_KEY: Joi.string().pattern(/^[a-fA-F0-9]{64}$/).required(),

        ADMIN_GENERAL_NAME: Joi.string().min(3).max(120).required(),
        ADMIN_GENERAL_EMAIL: Joi.string().email().required(),
        ADMIN_GENERAL_CODE: Joi.string()
          .pattern(/^(?=(?:[^A-Za-z]*[A-Za-z]){2}[^A-Za-z]*$)(?=(?:\D*\d){5}\D*$)\S{8}$/)
          .required(),
      }),
    }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: "postgres",
        driver: pg,
        ...configuracionPostgres((nombre) => {
          const valor = configService.get<string | number | boolean>(nombre);
          return valor === undefined ? undefined : String(valor);
        }),
        autoLoadEntities: true,
        synchronize: false,
        migrationsRun: false,
        logging:
          configService.get<string>("NODE_ENV") === "development"
            ? ["error", "warn"]
            : false,
        retryAttempts: 5,
        retryDelay: 3000,
      }),
    }),

    UsuariosModule,
    BodegasModule,
    AsignacionesModule,
    CategoriasModule,
    UnidadesModule,
    ProductosModule,
    InventarioModule,
    MovimientosModule,
    ReportesModule,
    SolicitudesModule,
    AuthModule,
    PrestamosModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
