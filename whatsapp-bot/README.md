# Bot de WhatsApp Business PCG SPA (Lenovo Tiny)

Servicio Node.js con **Baileys** que vincula tu número de **WhatsApp Business** mediante QR (igual que WhatsApp Web) y lo conecta directo con `https://pcginformatica.cl/backend/api/whatsapp_webhook.php`.

No requiere abrir puertos en el router de tu casa.

---

## Instalación rápida en tu Lenovo Tiny

### Opción 1: Con Node.js + PM2 (Windows o Linux)

1. Instala **Node.js 20+** en la Lenovo Tiny.
2. Copia esta carpeta `whatsapp-bot/` a la Lenovo Tiny.
3. Crea el archivo `.env` a partir de `.env.example`:
   ```bash
   cp .env.example .env
   ```
   *(Verifica que `PCG_WA_KEY` coincida con el que ves en tu portal web -> **Bot WhatsApp**).*
4. Instala dependencias y ejecuta por primera vez para escanear el QR:
   ```bash
   npm install
   npm start
   ```
5. En tu teléfono abre **WhatsApp Business** -> **Dispositivos vinculados** -> **Vincular un dispositivo** y escanea el QR de la pantalla.
6. Para dejarlo corriendo 24/7 aunque reinicies la Lenovo Tiny:
   ```bash
   npm install -g pm2
   pm2 start index.js --name pcg-whatsapp
   pm2 save
   pm2 startup
   ```

---

### Opción 2: Con Docker (si tu Lenovo Tiny usa Ubuntu/Debian/Proxmox)

```bash
cp .env.example .env
docker compose up -d --build
docker compose logs -f
```
Escanea el QR que aparece en los logs y luego presiona `Ctrl + C` (el contenedor seguirá corriendo 24/7 con `restart: unless-stopped`).

---

## Recomendaciones para cuidar tu chip nuevo
- Usa el chip nuevo normalmente unos 2 o 3 días antes de enviar avisos automáticos seguidos.
- Cuando tú respondes manualmente desde tu celular en WhatsApp Business, el bot se **silencia automáticamente** en ese chat durante 60 minutos (configurable desde el panel web) para no interrumpirte.
