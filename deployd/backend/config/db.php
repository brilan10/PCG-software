<?php
/**
 * PCG SPA - ConexiÃ³n de Base de Datos PDO MySQL
 * ConfiguraciÃ³n oficial y resiliente para WebHost Chile / cPanel y Local
 */

declare(strict_types=1);

class DB {
    private static $pdo = null;

    public static function connect(): PDO {
        if (self::$pdo !== null) {
            return self::$pdo;
        }

        $options = [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_TIMEOUT => 3,
        ];

        // 1. Variables de entorno (si se definen en cPanel / .env / Apache)
        $envHost = getenv('DB_HOST') ?: null;
        $envDb   = getenv('DB_NAME') ?: null;
        $envUser = getenv('DB_USER') ?: null;
        $envPass = getenv('DB_PASS') !== false ? getenv('DB_PASS') : null;

        $configs = [];

        if ($envHost && $envDb && $envUser) {
            $configs[] = [
                'host' => $envHost,
                'port' => (int)(getenv('DB_PORT') ?: 3306),
                'db'   => $envDb,
                'user' => $envUser,
                'pass' => $envPass ?? '',
            ];
        }

        // 2. Perfiles oficiales de WebHost Chile (cPanel: pcginfor_admin)
        $prodDbs = [
            'pcginfor_basededatos',
            'pcginfor_software',
            'pcginfor_pcg',
            'pcginfor_pcgsoftware',
            'pcginfor_pcg_software',
            'pcginfor_bd',
            'pcg_software',
        ];
        foreach ($prodDbs as $dbName) {
            $configs[] = [
                'host' => 'localhost',
                'port' => 3306,
                'db'   => $dbName,
                'user' => 'pcginfor_admin',
                'pass' => 'abc.1233.abc.123',
            ];
            $configs[] = [
                'host' => '127.0.0.1',
                'port' => 3306,
                'db'   => $dbName,
                'user' => 'pcginfor_admin',
                'pass' => 'abc.1233.abc.123',
            ];
        }

        // 3. Perfil Local XAMPP (solo en localhost/CLI, nunca en producciÃ³n)
        $httpHost = $_SERVER['HTTP_HOST'] ?? '';
        $isLocal = PHP_SAPI === 'cli' || $httpHost === '' || strpos($httpHost, 'localhost') === 0 || strpos($httpHost, '127.0.0.1') === 0;
        if ($isLocal) {
            $configs[] = [
                'host' => 'localhost',
                'port' => 3306,
                'db'   => 'pcg_software',
                'user' => 'root',
                'pass' => '',
            ];
            $configs[] = [
                'host' => '127.0.0.1',
                'port' => 3306,
                'db'   => 'pcg_software',
                'user' => 'root',
                'pass' => '',
            ];
        }

        $firstError = null;
        $lastError = null;
        $deadHosts = [];
        foreach ($configs as $cfg) {
            if (!empty($deadHosts[$cfg['host']])) {
                continue;
            }
            try {
                $dsn = "mysql:host={$cfg['host']};port={$cfg['port']};dbname={$cfg['db']};charset=utf8mb4";
                $pdo = new PDO($dsn, $cfg['user'], $cfg['pass'], $options);
                if ($pdo) {
                    self::$pdo = $pdo;
                    return self::$pdo;
                }
            } catch (PDOException $e) {
                if ($firstError === null) {
                    $firstError = "{$cfg['host']}/{$cfg['db']}: " . $e->getMessage();
                }
                $lastError = "{$cfg['host']}/{$cfg['db']}: " . $e->getMessage();
                if (strpos($e->getMessage(), '[2002]') !== false) {
                    $deadHosts[$cfg['host']] = true;
                }
            }
        }

        http_response_code(500);
        echo json_encode([
            "ok" => false,
            "error" => "Error MySQL WebHost Chile (primer intento: {$firstError} | Ãºltimo: {$lastError})"
        ], JSON_UNESCAPED_UNICODE);
        exit();
    }
}