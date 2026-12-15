# Sistema de Inventario EPULEAM

Aplicación web para gestionar los bienes de EP ULEAM, desde su ingreso al Inventario General hasta su distribución a bodegas y sucursales. Reúne existencias, solicitudes, movimientos, actas y reportes para que cada área pueda consultar qué tiene disponible, qué se entregó y quién realizó cada operación.

[Aplicación web de EPULEAM](https://epuleam-web.vercel.app)

## Contenido

- [Qué permite hacer](#qué-permite-hacer)
- [Roles y funcionamiento](#roles-y-funcionamiento)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Ejecutar en local](#ejecutar-en-local)
- [Pruebas y diagnóstico](#pruebas-y-diagnóstico)
- [Despliegue en Vercel y Neon](#despliegue-en-vercel-y-neon)
- [Cómo contribuir](#cómo-contribuir)

## Qué permite hacer

| Módulo | Uso |
| --- | --- |
| Inventario | Registrar bienes consumibles y no consumibles, consultar sus existencias por ubicación y administrar categorías y unidades de medida. |
| Bodegas | Asignar áreas y sucursales a los usuarios, transferir bienes al stock de un Supervisor y distribuirlos a sus destinos. |
| Solicitudes | Pedir bienes registrados o indicar bienes faltantes, consultar solicitudes recibidas, atender cantidades en uno o varios despachos y gestionar rechazos y reversas autorizadas. |
| Movimientos | Consultar entradas, transferencias, devoluciones y otras operaciones según los permisos del usuario. |
| Actas y reportes | Descargar actas editables en Word y generar reportes de inventario y movimientos para imprimir o guardar como PDF desde el navegador. |
| Usuarios y avisos | Administrar cuentas, asignaciones y horarios de solicitudes. Los avisos aparecen en la campana del sistema y pueden enviarse por correo cuando el servicio está configurado. |

## Roles y funcionamiento

| Perfil | Alcance |
| --- | --- |
| Administrador General | Es una cuenta administrativa especial creada al iniciar el backend sobre una base nueva. Puede autorizar operaciones sensibles de gestión de códigos. |
| Administrador | Gestiona Inventario General, bienes, usuarios, bodegas, categorías y unidades. Atiende las solicitudes de Supervisores y accede a movimientos, actas y reportes administrativos. |
| Supervisor | Gestiona las áreas asignadas, distribuye stock, atiende solicitudes de Responsables y puede pedir abastecimiento al Administrador cuando hace falta. |
| Responsable | Consulta el inventario de las bodegas o sucursales asignadas, solicita bienes y registra el uso de consumibles donde tiene permiso. |

### Distribución de bienes

1. El Administrador registra un bien y su existencia inicial en **Inventario General**.
2. La asignación transfiere unidades al **stock técnico del Supervisor** para el área correspondiente. Un mismo Supervisor puede tener varias áreas y cada una conserva su propia existencia.
3. El Supervisor distribuye las unidades a **Bodega Limpieza**, **Bodega Oficina** o, para Gastronomía, a **Tasty 1–5**. Las devoluciones autorizadas pueden retornar al Inventario General.

Los consumibles se controlan por cantidad disponible y unidad de medida. Los no consumibles conservan su registro en el inventario general y se puede consultar su ubicación. En Limpieza y Oficina, Supervisor y Responsable pueden tener asignada la misma bodega física, con permisos distintos.

### Solicitudes y abastecimiento

- **Responsable → Supervisor.** El Responsable elige una bodega asignada, agrega bienes y revisa el avance desde Solicitudes. El Supervisor atiende desde el stock disponible para esa área.
- **Supervisor → Administrador.** El Supervisor solicita bienes para su área o genera un abastecimiento vinculado a una solicitud de Responsable. El Administrador entrega desde Inventario General al stock del Supervisor.
- Las solicitudes nuevas incluyen bienes del inventario. El historial de solicitudes con bienes registrados manualmente sigue disponible.
- Una solicitud puede quedar **pendiente**, **parcial**, **atendida** o **rechazada**. En las operaciones que admiten reversa, el sistema conserva el historial y restaura las cantidades según las reglas de la operación. El horario y las excepciones de acceso determinan cuándo se pueden enviar solicitudes.

### Visibilidad y alertas de stock

El Administrador puede activar u ocultar un bien desde **Inventario General**. Supervisor y Responsable consultan únicamente bienes activos. Las bandas automáticas aplican a los consumibles y se calculan por ubicación y en la unidad registrada para el bien: **10–15** próximo a terminarse, **1–3** por terminarse y **0** agotado. Entre **4 y 9** no se emite un aviso de banda. El ciclo se rearma al superar **15**. Cada usuario recibe como máximo un resumen por semana de Ecuador con los bienes dentro de las dos bandas positivas. La edición y la baja de un bien requieren el código del Administrador General.

### Préstamos

Desde **Inventario General → Asignar → Préstamo**, el Administrador puede prestar unidades de un bien no consumible al Supervisor de un área y fijar la fecha prevista de devolución. El Supervisor también puede elegir **Préstamo** al crear una solicitud. Al atenderla, el Administrador fija esa fecha y registra la entrega temporal. Desde **Préstamos**, el Administrador y el Supervisor receptor pueden registrar devoluciones parciales o completas. Las unidades pendientes quedan reservadas y regresan a Inventario General al devolverse. El Administrador puede revertir un préstamo sin devoluciones registradas.

### Actas y trazabilidad

Las actas se generan a partir de movimientos existentes. El módulo ofrece actas **internas** para entradas en Inventario General, **de recepción** para entregas al Supervisor y **de devolución** para retornos al Inventario General y **de préstamo** para entregas temporales a Supervisores. Cada devolución de un préstamo genera un registro independiente en **Actas → Devolución**. El archivo Word se genera con la plantilla institucional y los datos registrados. Un movimiento revertido queda en el historial y su acta ya no se puede descargar desde el módulo.

## Estructura del proyecto

| Ruta | Contenido |
| --- | --- |
| [`frontend/`](frontend) | Interfaz en React y TypeScript, compilada con Vite. |
| [`frontend/src/paginas/`](frontend/src/paginas) | Inicio de sesión y pantallas de Administrador, Supervisor y Responsable. |
| [`frontend/src/api/`](frontend/src/api) | Cliente HTTP Axios y funciones para consumir la API. |
| [`frontend/src/contexto/`](frontend/src/contexto) | Estado compartido de sesión, inventario, usuarios y configuración, entre otros. |
| [`backend/`](backend) | API REST en NestJS y TypeScript. |
| [`backend/src/modulos/`](backend/src/modulos) | Autenticación, usuarios, asignaciones, inventario, bodegas, movimientos, solicitudes, auditoría y reportes. |
| [`backend/src/database/migrations/`](backend/src/database/migrations) | Migraciones de PostgreSQL administradas con TypeORM. |

El navegador consume la API bajo el prefijo `/api`. El inicio de sesión utiliza correo y código de acceso. La API entrega un JWT y comprueba el rol y las asignaciones para las operaciones protegidas. PostgreSQL almacena usuarios, bodegas, existencias, movimientos, solicitudes y avisos.

## Ejecutar en local

Necesitas **Git**, **Node.js 22.13 o posterior de la serie 22**, **npm** y un servidor **PostgreSQL** disponible. Los ejemplos usan PowerShell y los puertos por defecto del proyecto.

### 1. Clonar el repositorio y crear la base

```powershell
git clone https://github.com/VictorZ1111/SISTEMA_INVENTARIO_EPULEAM.git
cd SISTEMA_INVENTARIO_EPULEAM
```

Crea una base vacía llamada `inventario_epuleam` en PostgreSQL. Puedes ejecutar lo siguiente desde la herramienta de consultas de pgAdmin conectado a la base `postgres`:

```sql
CREATE DATABASE inventario_epuleam;
```

### 2. Configurar e iniciar el backend

Desde la raíz del proyecto:

```powershell
cd backend
npm ci
Copy-Item .env.example .env
```

Abre `backend/.env` y reemplaza los valores de ejemplo antes de iniciar. El archivo [`backend/.env.example`](backend/.env.example) contiene los nombres y valores de referencia.

| Variables | Qué configurar |
| --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE` | Datos de tu PostgreSQL local. Para el ejemplo, usa `localhost`, puerto `5432` y base `inventario_epuleam`. |
| `PORT`, `FRONTEND_URL` | `3000` y `http://localhost:5173` para la configuración local por defecto. |
| `JWT_SECRET`, `ACCESS_CODE_PEPPER` | Dos secretos distintos de al menos 64 caracteres cada uno. |
| `ACCESS_CODE_ENCRYPTION_KEY` | Otra clave distinta, de exactamente 64 caracteres hexadecimales. Conserva esta clave para poder recuperar los códigos cifrados que ya existan. |
| `ADMIN_GENERAL_NAME`, `ADMIN_GENERAL_EMAIL`, `ADMIN_GENERAL_CODE` | Datos de la cuenta inicial. El código debe tener ocho caracteres sin espacios, con dos letras, cinco dígitos y un carácter especial. |
| `CORREO_HABILITADO` | Usa `false` para iniciar sin configurar un proveedor de correo. La campana funciona dentro del sistema. |

Genera cada secreto por separado ejecutando este comando tres veces y guarda cada resultado en su variable correspondiente:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Desde `backend`, aplica las migraciones y arranca la API:

```powershell
npm run typeorm -- migration:run -d src/database/data-source.ts
npm run start:dev
```

Comprueba [`http://localhost:3000/api/health`](http://localhost:3000/api/health). Si la API se comunica con PostgreSQL, devuelve `status: ok` y `database: connected`.

### 3. Iniciar el frontend

Abre otra terminal en la raíz del repositorio:

```powershell
cd frontend
npm ci
Copy-Item .env.example .env
npm run dev
```

El archivo [`frontend/.env.example`](frontend/.env.example) usa `VITE_API_URL=http://localhost:3000/api`. Abre [`http://localhost:5173`](http://localhost:5173) y entra con el correo y el código de tu Administrador General. En una base nueva, el backend crea esa cuenta en el primer arranque después de aplicar las migraciones. Si la cuenta ya existe, editar las variables de arranque no reemplaza su correo ni su código.

Para probar el flujo entre roles, crea un **Supervisor** con un área asignada y un **Responsable** con una bodega de esa área. Registra un bien con saldo en Inventario General, transfiere unidades al Supervisor y atiende una solicitud del Responsable. Revisa los saldos y los movimientos desde cada cuenta.

## Pruebas y diagnóstico

Desde `backend`:

```powershell
npm test -- --runInBand
npm run build
npm run typeorm -- migration:show -d src/database/data-source.ts
```

Desde `frontend`:

```powershell
npm run build
```

| Si ocurre esto | Revisa |
| --- | --- |
| La API no inicia | El servicio de PostgreSQL, las credenciales en `backend/.env`, el formato del código inicial, los secretos y que las migraciones estén aplicadas. |
| La web abre, pero falla al consultar la API | La dirección de `VITE_API_URL`, incluido `/api`. Verifica que `FRONTEND_URL` coincida con el origen que muestra Vite. Reinicia los procesos después de cambiar sus archivos `.env`. |
| No aparece una bodega o un botón | El rol, el estado de la cuenta, la asignación de la bodega y, para solicitudes, el horario de acceso. |
| El reporte no abre | Revisa si el navegador bloqueó la ventana emergente de impresión. |

El esquema se administra con migraciones. Para una base existente, respalda PostgreSQL antes de aplicar cambios y conserva los secretos del backend fuera del repositorio.

## Despliegue en Vercel y Neon

El repositorio puede alimentar dos proyectos de Vercel que siguen `main` en producción.

| Proyecto | Root Directory | Configuración de producción |
| --- | --- | --- |
| Web | `frontend` | Preset **Vite**. Define `VITE_API_URL` como la URL HTTPS de la API, con `/api` al final. |
| API | `backend` | NestJS. Define `FRONTEND_URL` como el origen HTTPS de la web, sin ruta. Configura las variables privadas del backend y conecta PostgreSQL desde Neon. |

1. Configura `DATABASE_URL` en la API para la conexión normal. Para migraciones desde una terminal de confianza, usa preferentemente `DATABASE_URL_UNPOOLED`, que el comando de TypeORM prioriza.
2. Aplica las migraciones pendientes contra la base que usará el backend. Para una actualización, respalda la base y prueba primero en una copia.
3. Despliega el backend y comprueba su ruta `/api/health`. Despliega el frontend con la URL correcta de la API y verifica una sesión de prueba en producción.
4. En **Deployments**, confirma que el despliegue esperado figure como **Production** y **Ready**. Si cambias `VITE_API_URL`, vuelve a desplegar la web para que Vite la incorpore a la compilación.

Configura los secretos y el código del Administrador General exclusivamente en las variables privadas del backend. Los archivos `.env`, los respaldos y las credenciales de Neon quedan fuera de Git.

### Correo de notificaciones

En el backend, `NOTIFICACIONES_URL_PUBLICA` apunta a la dirección HTTPS del frontend definitivo en cPanel. Esta variable controla los enlaces de los correos. `FRONTEND_URL` sigue controlando el origen de CORS. Si el candidato al enlace es localhost, el correo omite el enlace. El logo del correo se carga como imagen HTTPS y se publica desde `frontend/public/logo-correo-epuleam.png`. Con `NOTIFICACIONES_URL_LOGO` puedes usar una URL HTTPS pública distinta para la imagen, incluso durante pruebas con el frontend local. Si cambias el archivo, actualiza también su URL o versión para evitar que Gmail conserve una copia anterior. En producción, deja `CORREO_DOMINIO_DESTINO` vacío para admitir Gmail, Outlook y otros dominios con SMTP.

El envío es opcional. Aplica las migraciones pendientes hasta `1794620000000-AlertasSoloConsumibles` y configura las variables del proveedor en el backend. Elige `CORREO_PROVEEDOR` y activa `CORREO_HABILITADO=true` cuando el buzón esté listo.

| Proveedor | Variables |
| --- | --- |
| SMTP institucional o cPanel | `SMTP_HOST`, `SMTP_PORT` (465 o 587), `SMTP_USER` y `SMTP_PASSWORD`. Toma los datos de conexión segura del buzón. |
| Microsoft Graph | `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET` y `GRAPH_REMITENTE`. El registro de Microsoft Entra debe tener permiso de envío para el buzón. |
| Resend en modo de prueba | `RESEND_API_KEY` y `CORREO_DESTINO_PRUEBA`. El remitente de prueba debe respetar las restricciones de la cuenta de Resend. |

Define `CRON_SECRET` en el backend. La tarea diaria de [`backend/vercel.json`](backend/vercel.json) genera los avisos de plazo y el resumen semanal, y procesa la cola de correo. En local puedes llamar a `GET /api/notificaciones/correo/procesar` desde un cliente que envíe `Authorization: Bearer <CRON_SECRET>`. El resultado distingue filas generadas de intentos procesados. Confirma la recepción con una cuenta de prueba antes de habilitar un buzón real para todo el equipo. `CORREO_DOMINIO_DESTINO` permite limitar la entrega a un dominio.

| Aviso | Destinatario |
| --- | --- |
| Solicitud nueva o editada | Supervisor asignado si solicita un Responsable. Administradores activos si solicita un Supervisor. |
| Solicitud atendida, parcial, rechazada, cierre del saldo o atención revertida | Solicitante. |
| Abastecimiento directo | Supervisor que recibe las existencias. |
| Cambios de cuenta | Usuario afectado. Incluye código, horario, rol, habilitación, excepción horaria y correo. |
| Préstamo registrado o revertido | Supervisor custodio. |
| Devolución parcial o completa | Administrador que emitió el préstamo si devuelve el Supervisor. Supervisor custodio si registra la devolución un Administrador. |
| Vence hoy o vencido | Supervisor y Administrador que emitió el préstamo con saldo pendiente. |
| Stock próximo a terminarse, por terminarse, agotado y resumen semanal | Administradores por Inventario General. Supervisores por sus existencias y ubicaciones asignadas. Responsables por su bodega o sucursal asignada. |

## Cómo contribuir

1. Actualiza tu copia de `main` y crea una rama de trabajo.
2. Aplica el cambio, ejecuta las pruebas del módulo y compila el servicio afectado.
3. Abre un pull request hacia `main`. Describe qué cambió, cómo lo verificaste y si se requiere una migración o una variable nueva.
4. El Administrador del repositorio revisa el PR y decide si lo fusiona. Mantén las credenciales, archivos `.env` y datos institucionales fuera del PR.
