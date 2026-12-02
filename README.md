# NexHire

NexHire está organizado en un frontend y un backend con Django:

- `frontend/`: aplicación con React, TypeScript y Vite.
- `backend/`: estructura del proyecto Django y módulos para la API de reclutamiento.
- `docker/`: carpeta reservada para la configuración de contenedores; por ahora, sus archivos son marcadores de posición.

## Ejecutar todo el proyecto

Instala las dependencias del frontend y del backend una sola vez, desde la raíz del proyecto:

```bash
npm run install:all
```

Para mantener aisladas las dependencias de Python, crea y activa el entorno virtual `backend/.venv` antes de ejecutar ese comando. En PowerShell:

```powershell
python -m venv backend/.venv
.\backend\.venv\Scripts\Activate.ps1
```

Después, inicia ambos servidores con un solo comando:

```bash
npm run dev
```

El backend usa MongoDB local. Asegúrate de que MongoDB Server esté iniciado
antes de ejecutar el comando. En MongoDB Compass, conéctate a
`mongodb://127.0.0.1:27017` y abre la base `nexhire`; las migraciones la crean
automáticamente. Puedes cambiar la conexión con `MONGODB_URI` y `MONGODB_NAME`.

## Roles y cuentas locales

Después de instalar el proyecto, crea los roles y las cuentas de prueba una vez:

```powershell
npm run setup:roles
```

El comando crea `admin` (Administrador), `empresa` (Empresa) y `candidato`
(Candidato). Genera contraseñas aleatorias y las guarda solo en
`backend/.demo-credentials.txt`, un archivo local ignorado por Git. Consúltalas
con `Get-Content .\backend\.demo-credentials.txt`. No se incluyen contraseñas
reutilizables en este README ni en el código.

Al iniciar el proyecto con `npm run dev`, se agregan automáticamente vacantes
tecnológicas de ejemplo si aún no existen. También puedes agregarlas con
`python backend/manage.py seed_vacancies`.

El rol Empresa solo administra sus vacantes, postulaciones, entrevistas e
informes. El rol Candidato consulta vacantes abiertas y únicamente su propio
expediente, postulaciones y entrevistas. La cuenta Administrador tiene acceso
completo. Para registrar candidatos nuevos, usa el formulario de registro; se
les asigna automáticamente ese rol y su expediente.

Las vacantes abiertas son visibles para candidatos y visitantes. Dentro de la
plataforma, cada empresa solo puede consultar y administrar sus propias
vacantes, postulaciones, entrevistas, candidatos relacionados e informes; la
API también aplica este aislamiento aunque se intente consultar directamente
el registro de otra empresa. Para crear una cuenta de empresa, entra como
Administrador a Usuarios, elige Empresa y deja vacía la contraseña inicial. Se
generará una contraseña segura que se muestra una sola vez: guárdala y
compártela con la empresa por un canal seguro.

En el panel de Empresa, Candidatos muestra perfiles que postularon a sus
vacantes. Se puede generar un borrador de examen según la vacante o importar
un cuestionario Word `.docx`; la empresa puede revisar y editar las preguntas
antes de asignarlo. La plantilla descargable contiene una tabla con las
columnas Pregunta, Tipo, Opciones (separadas por `|`) y Respuesta correcta o
guía de revisión. Usa `Cerrada` para opción múltiple e indica la respuesta
correcta, o `Abierta` y agrega una guía para la revisión manual. El examen
califica automáticamente las preguntas cerradas: se aprueba con al menos 70%
y se permiten hasta dos intentos. Las preguntas abiertas requieren revisión
manual; si el examen contiene solo preguntas abiertas, el resultado también
pasa a revisión manual. Al invitar a un candidato a la etapa de examen, este lo
responde desde Mis postulaciones. La empresa también puede programar
entrevistas desde cada postulación. Para
comparar currículums con referencias laborales, descarga la plantilla Word en
Datos históricos y completa su tabla con puesto, habilidades y años de
experiencia. No incluyas información personal. Se aceptan documentos `.docx`
de hasta 5 MB y 1,000 perfiles; cada importación reemplaza las referencias
anteriores de esa empresa. La comparación acepta currículums PDF y DOCX y es
orientativa; no toma decisiones automáticas de contratación. En Reportes puedes
consultar gráficas semanales o mensuales de postulaciones, entrevistas y
contrataciones, además de comparar la actividad por vacante. Ayuda muestra una
guía de preguntas frecuentes específica para empresas.

La página inicial muestra las vacantes abiertas. Cualquier visitante puede
consultar sus detalles; para postularse debe iniciar sesión o crear una cuenta
de candidato. Al completar el acceso, la postulación se envía automáticamente.
El registro requiere aceptar los términos y el aviso de privacidad; el
consentimiento y su versión quedan registrados. Los usuarios autenticados
pueden enviar consultas desde Ayuda; el administrador las revisa en
“Mensajes de ayuda”. Los textos legales incluidos son informativos y deben
revisarse y adaptarse antes de publicar la plataforma.

Las cuentas de demostración son solo para desarrollo local. Cambia las
contraseñas antes de desplegar el proyecto; puedes hacerlo con
`python backend/manage.py changepassword admin` (cambia `admin` por el usuario
que corresponda). En producción, configura HTTPS, `DJANGO_DEBUG=false` y una
`DJANGO_SECRET_KEY` segura; las cookies de sesión y CSRF se marcan como seguras
cuando el modo de depuración está desactivado.

Abre el frontend en `http://localhost:5173`. El backend de Django se ejecuta en
`http://127.0.0.1:8000`, y las solicitudes del frontend a `/api` se redirigen al
backend. Puedes comprobar que la API responde en
`http://localhost:5173/api/health/`. Las migraciones de la base de datos se
ejecutan automáticamente al iniciar el backend. Presiona `Ctrl+C` para detener
ambos servidores.

## Verificar los cambios

Ejecuta el analizador de código, la compilación de producción, las
comprobaciones de Django y las pruebas del backend desde la raíz del proyecto:

```powershell
npm run check
```

La compilación también comprueba los tipos de TypeScript. Si solo necesitas una
comprobación, ejecuta `npm run lint` o `npm run build` por separado.

## Backend

Consulta [backend/README.md](./backend/README.md) para ver cómo configurar el
backend, las responsabilidades de sus módulos, las rutas de la API y los
comandos de desarrollo local.

Para preparar la aplicación en un servidor Hostinger VPS con Ubuntu, consulta
[docker/README.md](./docker/README.md). El despliegue utiliza Docker Compose,
Gunicorn, Caddy/HTTPS y volúmenes persistentes para MongoDB y currículums.
