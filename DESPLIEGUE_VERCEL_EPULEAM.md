# Publicar EPULEAM en Vercel

## Proyectos y base de datos

Crea dos proyectos desde la misma rama de `VictorZ1111/SISTEMA_INVENTARIO_EPULEAM`.

| Proyecto | Directorio raíz | Configuración |
| --- | --- | --- |
| API NestJS | `backend` | Node.js 22 o una versión compatible con las dependencias. Configura las variables de `backend/.env.example`. `FRONTEND_URL` debe ser el origen HTTPS de la web, sin ruta. |
| Web Vite | `frontend` | Preset Vite. `VITE_API_URL=https://tu-api.vercel.app/api`. Usa el dominio permanente de la API. |

Conecta Neon al proyecto del backend en el entorno **Production**. El backend toma `DATABASE_URL` de la integración con Neon. Para ejecutar migraciones, copia de forma privada `DATABASE_URL_UNPOOLED` desde Neon y configúrala en la terminal que va a ejecutarlas o en tu `backend/.env` local. Esa variable tiene prioridad para las migraciones. El backend local sigue admitiendo `DB_*`.

Ejecuta la migración desde `backend` contra la base de pruebas de Neon. Deja `CORREO_HABILITADO=false` en Vercel mientras el correo esté pausado.

```powershell
npm run typeorm -- migration:run -d src/database/data-source.ts
```

Configura `JWT_SECRET`, `ACCESS_CODE_PEPPER`, `ACCESS_CODE_ENCRYPTION_KEY` y el acceso del Administrador General únicamente como variables privadas. El Administrador General aprovisiona las cuentas de los compañeros desde la aplicación. Si el proyecto devuelve una pantalla de protección de Vercel, usa el dominio de producción del proyecto y su configuración de acceso para compartir la web con las personas autorizadas.

## Activar el correo institucional de cPanel

En las variables privadas del **backend**, usa la configuración **Secure SSL/TLS Settings** de **Email Accounts → Connect Devices**. Para el buzón configurado en EPULEAM:

```env
CORREO_HABILITADO=true
CORREO_PROVEEDOR=smtp
SMTP_HOST=mail.ep-uleam.gob.ec
SMTP_PORT=465
SMTP_USER=avisos@ep-uleam.gob.ec
SMTP_PASSWORD=CONTRASEÑA_DEL_BUZON
```

Configura la contraseña real solo en tu `backend/.env` local o en las variables privadas del despliegue. Deja `CORREO_DOMINIO_DESTINO` sin definir para permitir los correos registrados de cualquier proveedor. Si aún falta la migración `CorreoNotificaciones1794560000000`, aplícala antes de activar el envío.

Tras reiniciar el backend, un Supervisor puede enviar una solicitud nueva para comprobar que el Administrador recibe el aviso desde `avisos@ep-uleam.gob.ec`.

## Activar el envío por Microsoft 365

1. Registra una aplicación en Microsoft Entra y autoriza el envío mediante Microsoft Graph con alcance al buzón remitente. Usa un buzón institucional dedicado.
2. En las variables privadas del **backend** configura `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET`, `GRAPH_REMITENTE` y `CRON_SECRET`. Deja `CORREO_DOMINIO_DESTINO` sin definir para enviar a los correos registrados de cualquier proveedor. Define `CORREO_HABILITADO=true` cuando el remitente ya esté autorizado.
3. Confirma que la migración `CorreoNotificaciones1794560000000` está aplicada y vuelve a desplegar el backend. Crea una solicitud con una cuenta de prueba y comprueba la recepción en el buzón del destinatario correspondiente.

Se programan los avisos creados desde la activación. Los destinatarios deben estar activos y conservar acceso al aviso. Se utiliza el correo registrado en su cuenta. Si se configura `CORREO_DOMINIO_DESTINO`, solo se envía a ese dominio. Los mensajes contienen un resumen y un enlace a EPULEAM. Los enlaces a solicitudes abren el detalle después de iniciar sesión con el rol correspondiente.

El backend intenta despachar un lote después de las operaciones que generan avisos. La tarea programada diaria del backend ayuda a reintentar pendientes en el despliegue de producción. El estado `aceptado` registra que Microsoft Graph aceptó el mensaje. Comprueba la entrega en el buzón durante la prueba.
