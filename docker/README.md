# Despliegue de NexHire en Hostinger VPS

Esta configuración ejecuta el frontend, Django/Gunicorn y MongoDB en
contenedores Docker. Caddy termina HTTPS y obtiene/renueva el certificado
automáticamente. MongoDB no publica puertos en Internet. Los datos de MongoDB,
los currículums subidos y los certificados usan volúmenes persistentes.

## Requisitos

- VPS de Hostinger con Ubuntu 22.04/24.04 LTS y Docker Engine con el plugin
  Docker Compose v2.
- Un dominio con sus registros DNS `A` (y `AAAA`, si se usa IPv6) apuntando a
  la IP pública del VPS.
- Puertos TCP 80 y 443 accesibles desde Internet. Mantén también accesible el
  puerto SSH configurado en el VPS; no publiques los puertos 8000 ni 27017.
- Acceso SSH al VPS y al repositorio Git del proyecto.

## Instalar Docker en Ubuntu

Instala Docker Engine desde el repositorio oficial de Docker para Ubuntu y
verifica la instalación:

```bash
sudo apt update
sudo apt install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io \
  docker-buildx-plugin docker-compose-plugin
sudo docker run --rm hello-world
```

Usa `sudo docker` en los comandos siguientes. Añadir una cuenta al grupo
`docker` equivale a darle privilegios de root; hazlo solo si aceptas ese riesgo.

## Configurar dominio y secretos

Clona el repositorio en el VPS (usa la URL HTTPS o SSH a la que tengas acceso),
entra a su carpeta raíz y crea el archivo local de producción:

```bash
git clone <URL_DEL_REPOSITORIO> nexhire
cd nexhire
cp .env.production.example .env.production
chmod 600 .env.production
openssl rand -hex 32
openssl rand -hex 32
openssl rand -hex 32
```

Edita `.env.production` y reemplaza los valores de ejemplo:

- `DOMAIN`: dominio exacto que apuntará a este VPS, sin `https://`.
- `ACME_EMAIL`: correo para avisos del emisor del certificado TLS.
- `DJANGO_SECRET_KEY`: genera un valor largo y aleatorio. No reutilices ninguno
  de los secretos de MongoDB.
- `MONGO_INITDB_ROOT_PASSWORD` y `MONGO_APP_PASSWORD`: dos valores distintos,
  cada uno generado con `openssl rand -hex 32`.
- `MONGO_INITDB_ROOT_USERNAME` y `MONGO_APP_USERNAME`: nombres de usuarios no
  vacíos y distintos.
- `MONGODB_NAME`: nombre simple de la base, por ejemplo `nexhire`.

Los valores hexadecimales para las contraseñas MongoDB evitan problemas de
escape en la URI de conexión. `.env.production` está excluido de Git; no lo
envíes al repositorio ni lo compartas. No uses las cuentas ni contraseñas de
demostración en este VPS.

El ejemplo deja vacíos dominio, correo y secretos a propósito: el chequeo de
Compose falla hasta que completes esos valores.

Antes del despliegue, configura en el DNS del dominio los registros que apunten
al VPS. En el firewall de Hostinger y en UFW permite el puerto SSH que uses y
los puertos TCP 80 y 443. Caddy necesita que el dominio resuelva al VPS y que
el puerto 80 esté disponible para emitir el certificado.

## Primer despliegue

Ejecuta estos comandos desde la raíz del repositorio:

```bash
sudo docker compose --env-file .env.production \
  -f docker/docker-compose.yml config --quiet
sudo docker compose --env-file .env.production \
  -f docker/docker-compose.yml build
sudo docker compose --env-file .env.production \
  -f docker/docker-compose.yml up -d mongodb
sudo docker compose --env-file .env.production \
  -f docker/docker-compose.yml run --rm backend \
  python manage.py migrate --noinput
sudo docker compose --env-file .env.production \
  -f docker/docker-compose.yml run --rm backend \
  python manage.py bootstrap_roles --roles-only
sudo docker compose --env-file .env.production \
  -f docker/docker-compose.yml run --rm backend \
  python manage.py createsuperuser
sudo docker compose --env-file .env.production \
  -f docker/docker-compose.yml up -d
```

`createsuperuser` solicita usuario, correo y contraseña de administrador. El
comando `bootstrap_roles --roles-only` no crea las cuentas demo. No ejecutes
`seed_vacancies` en producción: crea vacantes de muestra.

Visita `https://TU_DOMINIO/` y comprueba `https://TU_DOMINIO/api/health/`. HTTPS
se obtiene de forma automática. Los cambios al modo HTTPS, las cookies seguras y
HSTS están preparados en Django para esta arquitectura Caddy → Gunicorn.

## Actualizaciones y operación

Para desplegar una actualización:

```bash
git pull
sudo docker compose --env-file .env.production \
  -f docker/docker-compose.yml build
sudo docker compose --env-file .env.production \
  -f docker/docker-compose.yml run --rm backend \
  python manage.py migrate --noinput
sudo docker compose --env-file .env.production \
  -f docker/docker-compose.yml up -d
```

Consulta el estado y los registros con:

```bash
sudo docker compose --env-file .env.production \
  -f docker/docker-compose.yml ps
sudo docker compose --env-file .env.production \
  -f docker/docker-compose.yml logs --tail=100
```

Haz respaldos periódicos de MongoDB y descarga también una copia del volumen
`candidate_media`; contiene currículums. Guarda los respaldos fuera del VPS y
prueba que puedas restaurarlos. Ejemplo de respaldo; crea primero la carpeta
local `backups/`:

```bash
mkdir -p backups
sudo docker compose --env-file .env.production \
  -f docker/docker-compose.yml exec -T mongodb sh -c \
  'mongodump --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db "$MONGODB_NAME" --archive' \
  > "backups/mongodb-$(date +%F-%H%M%S).archive"
sudo docker compose --env-file .env.production \
  -f docker/docker-compose.yml exec -T backend \
  tar -czf - -C /app private-media \
  > "backups/curriculums-$(date +%F-%H%M%S).tar.gz"
```

Los respaldos contienen datos personales: cifra y almacena copias fuera del
VPS con acceso restringido. El volumen `mongodb_data` conserva la base al
recrear los contenedores. El archivo `mongo-init.js` crea el usuario de la
aplicación solo cuando MongoDB inicializa una base nueva: no cambies las
credenciales del usuario en `.env.production` sin actualizarlas también dentro
de MongoDB.

No ejecutes `docker compose down -v`: eliminaría los volúmenes persistentes y
con ellos la base, currículums y certificados.

Django mantiene HSTS de un año para el dominio principal. La inclusión de
subdominios y el preload permanecen desactivados deliberadamente; habilítalos
solo después de verificar que todos los subdominios usan HTTPS y que aceptas
que los navegadores recuerden esa política. Por esa decisión, `check --deploy`
puede mostrar los avisos W005 y W021; no afectan el certificado HTTPS de Caddy.