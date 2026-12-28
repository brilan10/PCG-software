# PCG Vanta Worker 24/7 para OpenMediaVault (Docker Compose)

Este contenedor corre 24/7 en tu OpenMediaVault (`192.168.1.81`) sin abrir puertos en tu router.
Consulta `https://pcginformatica.cl/backend/api/vanta_jobs.php` cada 15 segundos, edita Reels de clientes desde `/app/clips` con FFmpeg + voz chilena gratis (`msedge-tts`) y sube el video final de vuelta al portal del cliente.

## Despliegue rápido en OpenMediaVault
1. Crea `.env` copiando `.env.example` y pon el mismo `VANTA_WORKER_TOKEN` que en `backend/config/vanta_worker.json` de tu web.
2. Levanta el contenedor:
   ```bash
   docker compose up -d --build
   ```
3. Revisa logs:
   ```bash
   docker logs -f pcg-vanta-worker
   ```
