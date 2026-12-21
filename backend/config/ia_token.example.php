<?php
/**
 * Plantilla de token para consulta de solo lectura desde n8n / Asistente IA.
 * Copia este archivo a ia_token.php (o ejecuta prepare_deploy.ps1) con tu token real.
 */
return [
    'token' => getenv('PCG_IA_TOKEN') ?: 'CAMBIAR_ESTE_TOKEN_SEGURO',
];
