# Publicar GER

Tres piezas: **PostgreSQL**, **backend** (`backend/Dockerfile`) y **web** (`frontend/Dockerfile.prod`).
La web sirve la app y pasa `/api`, `/media`, `/static` y `/admin` al backend, así que todo vive en **un solo dominio** y no hay que configurar CORS.

## Variables

| Servicio | Variable | Valor |
|---|---|---|
| backend | `DJANGO_SECRET_KEY` | Clave larga y aleatoria. Sin ella no arranca. |
| backend | `DJANGO_DEBUG` | `False` |
| backend | `DJANGO_ALLOWED_HOSTS` | El dominio público, ej. `karta.midominio.com` |
| backend | `CSRF_TRUSTED_ORIGINS` | `https://karta.midominio.com` (para `/admin`) |
| backend | `DB_ENGINE` | `postgres`, más `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT` |
| backend | `SERVE_MEDIA` / `MEDIA_ROOT` | `True` y la ruta del **disco persistente** con las fotos |
| backend | `NUM_PROXIES` | Proxies delante del backend: `1` solo con la web, `2` si además hay uno con HTTPS |
| web | `BACKEND_URL` | Dirección interna del backend, ej. `backend:8000` |

Sin disco persistente en `MEDIA_ROOT`, las fotos se pierden en cada despliegue.

## En un servidor propio

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
docker compose -f docker-compose.prod.yml exec backend python manage.py seed_modulos
docker compose -f docker-compose.prod.yml exec backend python manage.py seed_planes
docker compose -f docker-compose.prod.yml exec backend python manage.py createsuperuser
```

Escucha en `WEB_PORT` (8080). Ponle delante un proxy con HTTPS. Las migraciones corren solas al arrancar.

## Antes de una migración que cambia datos

`python manage.py copiar_base copia_AAAAMMDD` copia todas las tablas a otro esquema de la misma base, antes de `migrate`. Si la copia falla, no sigas. Si ya existe, la conserva. No sustituye a un respaldo: si se pierde el servidor, se pierde también.

Para volver atrás: base vacía, `migrate` con la versión anterior del código, y cargar en ella los datos de ese esquema.

## Antes de tener clientes

- Respaldos automáticos de la base y del disco de fotos.
- Con varios procesos, el límite de solicitudes cuenta por proceso; para que sea exacto hace falta Redis.

## Tarjetas QR + NFC

Cada tarjeta debe apuntar a `https://<dominio>/v/<slug>` (menú o catálogo), a `/v/<slug>?mesa=5` (una mesa) o a `/v/<slug>?p=<id>` (un producto).
