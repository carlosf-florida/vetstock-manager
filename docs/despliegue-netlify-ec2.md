# Despliegue: frontend en Netlify y backend en AWS EC2

```
Navegador ──https──► Netlify (React)  ──/api/* (proxy)──┐
                                                         ▼
App Android ──https──────────────────────────► EC2: Caddy (443) ─► backend:8080 ─► MySQL
                                                                        └──────► Odoo 18 ─► PostgreSQL
```

- **Netlify** sirve la web y reenvía `/api/*` al EC2. Para el navegador todo está en el dominio de Netlify, así que la cookie de sesión y el login funcionan igual que en local.
- **EC2** ejecuta MySQL, Odoo, el backend y Caddy, que pone HTTPS con un certificado gratuito de Let's Encrypt.
- La **app Android** se conecta directamente al dominio HTTPS del EC2.

## 1. Crear la instancia EC2

1. **Launch instance**: Ubuntu Server 24.04 LTS, tipo **t3.medium** (4 GB de RAM) como mínimo, con 30 GB de disco. Odoo, MySQL, PostgreSQL y Java juntos no caben en 1 GB.
2. **Elastic IP**: asígnale una IP fija, por ejemplo `3.120.45.67`.
3. **Security Group**, reglas de entrada:

   | Puerto | Origen | Para qué |
   |---|---|---|
   | 22 (SSH) | Tu IP | Administrar el servidor |
   | 80 (HTTP) | 0.0.0.0/0 | Caddy obtiene y renueva el certificado |
   | 443 (HTTPS) | 0.0.0.0/0 | API para Netlify y la app Android |
   | 8069 (Odoo) | Tu IP | Panel de Odoo (solo tú) |

   No abras el 8080 ni el 3306: el backend se publica a través de Caddy y MySQL solo escucha dentro del servidor.

4. **Dominio**: si no tienes uno, usa sslip.io, que convierte la IP en un nombre sin configurar nada: `3-120-45-67.sslip.io` (la IP con guiones). Si tienes dominio propio, crea un registro A hacia la Elastic IP.

## 2. Preparar el servidor

Conéctate por SSH y ejecuta:

```bash
sudo apt update && sudo apt install -y docker.io docker-compose-v2 git
sudo usermod -aG docker $USER && newgrp docker
git clone https://github.com/carlosf-florida/vetstock-manager.git
cd vetstock-manager
cp .env.example .env
nano .env
```

En `.env` cambia como mínimo estos valores, con claves largas distintas entre sí:

| Variable | Valor |
|---|---|
| `DB_PASSWORD` | Contraseña de MySQL |
| `ODOO_DB_PASSWORD` | Contraseña de PostgreSQL (quita el `#`) |
| `ODOO_SECRETO_SOLICITUDES`, `PAGOS_SECRETO_WEBHOOK` | Secretos de firma HMAC |
| `DOMINIO_API` | `3-120-45-67.sslip.io` (sin `https://`) |
| `EMPRESA_NOMBRE`, `EMPRESA_NIF`, `EMPRESA_DIRECCION`, `EMPRESA_EMAIL` | Datos del emisor de la factura |

Las contraseñas de MySQL y PostgreSQL se fijan en el **primer arranque**. Si las cambias después, hay que borrar los volúmenes y empezar de cero.

## 3. Arrancar

```bash
docker compose --profile nube up -d --build db-mysql db-odoo odoo backend caddy
docker compose ps
```

El servicio `frontend` no se arranca en el EC2: la web la sirve Netlify. La primera vez tarda varios minutos (construye las imágenes y crea la base de Odoo).

Comprobación desde tu ordenador:

```bash
curl -i https://3-120-45-67.sslip.io/api/auth/me
```

Tiene que responder `401` (sin sesión). Si da un error de certificado, espera un minuto y revisa `docker compose logs caddy`.

**Odoo.** Entra en `http://3.120.45.67:8069` con el usuario `admin`. La contraseña inicial de una base nueva es la predeterminada de Odoo, que coincide con la que usa por defecto `ODOO_CLAVE`. Cámbiala en **Mi perfil → Seguridad de la cuenta**, escribe la nueva en `ODOO_CLAVE` del `.env` y aplica el cambio:

```bash
docker compose --profile nube up -d backend
```

**Cuentas de demostración.** La base se crea con los usuarios de ejemplo del proyecto, cuyas contraseñas están en el repositorio. En un servidor público, cámbialas o desactívalas desde **Administración → Usuarios**.

## 4. Conectar Netlify

1. En Netlify: **Add new site → Import an existing project** y elige el repositorio. Netlify lee `netlify.toml`: carpeta base `frontend`, compilación `npm run build` y publicación de `dist`.
2. **Site configuration → Environment variables**, añade:

   | Variable | Valor |
   |---|---|
   | `VETSTOCK_API_ORIGEN` | `https://3-120-45-67.sslip.io` |

   El script `frontend/scripts/netlify-redirects.mjs` la usa para crear la regla de proxy `/api/*`. Si falta o no empieza por `https://`, la compilación se detiene con un mensaje.
3. **Deploy**. Abre la dirección de Netlify, inicia sesión y comprueba el catálogo.

No hace falta definir `VITE_API_URL` ni `APP_CORS_ORIGINS`.

## 5. App Android

Compila la versión `release` con `vetstockApiUrlProduccion=https://3-120-45-67.sslip.io`. Los pasos están en [`android/README.md`](../android/README.md). Si copias el APK firmado a `frontend/public/descargas/vetstock-android.apk`, el botón de descarga de la portada lo ofrece solo.

Los pedidos de la app, de la web en Netlify y de la aplicación instalada (PWA) llaman a la misma API. Siguen las mismas reglas de firma y pago y se sincronizan con Odoo de la misma forma. Lo comprueba la prueba `unPedidoPagadoFirmadoDesdeLaAppAndroidSeSincronizaConOdoo`.

## 6. Actualizar

```bash
cd vetstock-manager && git pull
docker compose --profile nube up -d --build backend odoo
```

Netlify vuelve a publicar la web solo en cada `git push` a la rama configurada.

## Por qué proxy y no dominios separados

`VITE_API_URL` (frontend) y `APP_CORS_ORIGINS` (backend) están preparados para que la web llame al backend en otro dominio. **No se usan en este despliegue.** Entre dominios distintos, la cookie de sesión tendría que ser `SameSite=None`. Como la API tiene CSRF desactivado, cualquier web podría enviar peticiones en nombre del usuario conectado. Antes de separar dominios habría que activar la protección CSRF con token en el backend y en el frontend. Con el proxy de Netlify, la cookie es `SameSite=Lax` y ese riesgo no existe.

## Limitaciones conocidas

- La pasarela de pago es la de pruebas (`PAGOS_SIMULADO_ACTIVO=true` por defecto): no cobra. Un cobro real necesita un proveedor de pago.
- Las copias de seguridad de `scripts/` son para Windows. En el EC2, programa volcados con `docker exec` y guárdalos fuera de la instancia, por ejemplo en S3.
- El panel de Odoo va por HTTP en el puerto 8069 y solo debe estar abierto a tu IP.
