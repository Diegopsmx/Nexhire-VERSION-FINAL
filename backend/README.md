# Backend de NexHire

El backend está desarrollado con Django. Los módulos de negocio se encuentran
en `apps/`:

| Módulo | Responsabilidad |
| --- | --- |
| `users` | Inicio de sesión, registro, roles y permisos |
| `candidates` | Expedientes y currículums de candidatos |
| `vacancies` | Creación y administración de vacantes |
| `applications` | Postulaciones y seguimiento del proceso |
| `interviews` | Programación y evaluación de entrevistas |
| `reports` | Estadísticas e informes de reclutamiento |
| `common` | Funciones compartidas y modelos abstractos |

Cada aplicación de Django separa modelos, configuración del administrador,
servicios (lógica de negocio), vistas, rutas y pruebas. El inicio público del
frontend lista vacantes abiertas; el registro asigna el rol de Candidato y
permite postularse después de iniciar sesión.

## Endpoints disponibles

Las rutas comienzan con `/api/` y reciben o devuelven JSON.

| Módulo | Rutas |
| --- | --- |
| Usuarios | `POST /users/register/`, `POST /users/login/`, `POST /users/logout/`, `GET /users/me/`, CRUD en `/users/` y `/users/<id>/` |
| Roles y permisos | CRUD de roles en `/users/roles/`; consulta de permisos en `GET /users/permissions/` |
| Candidatos | CRUD en `/candidates/` y `/candidates/<id>/` |
| Vacantes | Lectura pública solo de vacantes abiertas en `GET /vacancies/public/` y `GET /vacancies/public/<id>/`; CRUD en `/vacancies/` y `/vacancies/<id>/`; configuración de examen por vacante en `GET`/`PUT /vacancies/<id>/exam/`, generación de borrador en `POST /vacancies/<id>/exam/generate/`, importación Word en `POST /vacancies/<id>/exam/import/` y plantilla en `GET /vacancies/<id>/exam/template/`; gestión de referencias históricas en `/vacancies/history/` e instrucciones Word descargables en `/vacancies/history/template/` |
| Postulaciones | CRUD en `/applications/` y `/applications/<id>/`; examen del candidato en `GET`/`POST /applications/<id>/exam/`; comparación orientativa de currículum en `GET /applications/<id>/comparison/` |
| Entrevistas | CRUD en `/interviews/` y `/interviews/<id>/` |
| Informes | CRUD de informes guardados en `/reports/`; resumen actual en `GET /reports/summary/`; análisis por periodos semanales o mensuales y comparación por vacante en `GET /reports/analytics/?period=week` o `?period=month` |

Las listas aceptan `limit` (1 a 100, predeterminado 50) y `offset`.
Las rutas de negocio requieren iniciar sesión y tener el permiso de Django
correspondiente a la acción y al modelo, excepto la lectura pública de vacantes
abiertas. Las cuentas con `is_staff` tienen acceso administrativo. El registro
es público; las rutas de administración de usuarios, roles y permisos requieren
`is_staff`.

La empresa puede generar un borrador de examen por vacante o importar un
cuestionario `.docx` con una tabla de cuatro columnas: Pregunta, Tipo, Opciones
(separadas por `|`) y Respuesta correcta o guía de revisión. Usa `Cerrada` para
preguntas de opción múltiple e indica la respuesta correcta; usa `Abierta` para
respuestas que revisará una persona. La carga acepta hasta 20 preguntas y 5 MB.
El candidato tiene dos intentos; las preguntas cerradas se aprueban con al
menos 70%. Las preguntas abiertas requieren revisión manual. La API del examen
no expone al candidato las respuestas correctas ni las guías de revisión.

Para usar sesiones desde un cliente web, solicita primero
`GET /api/users/csrf/`, conserva la cookie CSRF y envía el token de la respuesta
en la cabecera `X-CSRFToken` en solicitudes de escritura.

## MongoDB local

El backend se conecta por defecto a `mongodb://127.0.0.1:27017` y usa la base
`nexhire`. Inicia MongoDB Server antes de arrancar Django. Para verla en
MongoDB Compass, conecta esa misma dirección y abre `nexhire`; Django crea la
base y sus colecciones al aplicar las migraciones.

Puedes configurar otra instancia con `MONGODB_URI` y cambiar el nombre de la
base con `MONGODB_NAME`. No se requiere usuario ni contraseña para la conexión
local predeterminada.

## Roles y cuentas de desarrollo

Desde la raíz del proyecto ejecuta una vez:

```powershell
npm run setup:roles
```

O, desde esta carpeta, ejecuta `python manage.py migrate` y
`python manage.py bootstrap_roles`. El proceso crea los roles Administrador,
Candidato y Empresa, y las cuentas locales `admin`, `candidato` y `empresa`.
Las contraseñas aleatorias se escriben en `.demo-credentials.txt` en esta
carpeta. Ese archivo está excluido de Git; consulta sus valores con
`Get-Content .\.demo-credentials.txt`. Si las cuentas ya existen, el comando
no cambia sus contraseñas.

El Administrador tiene acceso completo. La Empresa gestiona solo sus vacantes
y los procesos relacionados; no puede borrar postulaciones ni vacantes. El
Candidato ve vacantes abiertas y puede consultar solo su expediente,
postulaciones y entrevistas; puede crear postulaciones, pero no cambiar su
estado. El registro público crea cuentas de Candidato automáticamente.

Para poblar el sitio con vacantes tecnológicas de ejemplo, ejecuta
`python manage.py seed_vacancies`. El comando es idempotente y se ejecuta
automáticamente al iniciar el proyecto desde la raíz con `npm run dev`.

No uses las cuentas de demostración en producción. Para cambiar una contraseña
ejecuta `python manage.py changepassword <usuario>`.

## Ejecutar solo el backend

El comando `npm run dev` ejecutado desde la raíz inicia el frontend y el backend.
Si necesitas ejecutar solo Django, instala las dependencias e inicia el servidor
desde esta carpeta:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python manage.py check
python manage.py test
python manage.py migrate
python manage.py runserver
```

El endpoint de estado está disponible en `http://127.0.0.1:8000/api/health/`.

Para crear una cuenta administradora con acceso a los módulos:

```powershell
python manage.py createsuperuser
```

Para implementar en producción, configura `DJANGO_DEBUG=false`,
`DJANGO_SECRET_KEY` con una clave secreta segura y `DJANGO_ALLOWED_HOSTS` con
los nombres de host permitidos. Si el frontend está en otro origen, configura
`DJANGO_CSRF_TRUSTED_ORIGINS` con los orígenes permitidos separados por comas.
