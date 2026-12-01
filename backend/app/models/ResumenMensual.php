<?php

namespace Models;

use Core\Database;
use Exception;

/**
 * Resumen de un mes para un usuario: ingresos, gastos y ahorro (comparados con
 * el mes anterior), ingresos y gastos por categoría y saldo de cada cuenta al
 * acabar el mes.
 *
 * Los importes se suman en céntimos y por moneda, para que sean exactos y no
 * se mezclen monedas distintas. Los "mover dinero" no cuentan como ingreso ni
 * gasto, pero sí cambian el saldo de cada cuenta.
 *
 * Lo usan la web (/summary), el bot (/resumen) y el correo que envía el cron.
 */
class ResumenMensual
{
    private const MESES = [
        1 => 'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
        'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
    ];

    public const SIN_CATEGORIA = 'Sin categoría';

    private $db;

    public function __construct()
    {
        $this->db = Database::getInstance();
    }

    /**
     * Mes anterior al actual, en formato YYYY-MM
     */
    public static function mesAnterior($mes = null)
    {
        $base = $mes ? $mes . '-01' : date('Y-m-01');
        return date('Y-m', strtotime($base . ' -1 month'));
    }

    public static function esMesValido($mes)
    {
        return is_string($mes)
            && preg_match('/^(\d{4})-(\d{2})$/', $mes, $m)
            && (int) $m[2] >= 1 && (int) $m[2] <= 12
            && (int) $m[1] >= 1970;
    }

    /**
     * "noviembre de 2026"
     */
    public static function nombreMes($mes)
    {
        [$anio, $num] = array_map('intval', explode('-', $mes));
        return self::MESES[$num] . " de {$anio}";
    }

    /**
     * Genera el resumen del mes (YYYY-MM) para el usuario
     */
    public function generar($idUsuario, $mes)
    {
        if (!self::esMesValido($mes)) {
            throw new Exception("El mes no es válido (formato AAAA-MM)");
        }

        [$inicio, $fin] = $this->rango($mes);
        $anterior = self::mesAnterior($mes);
        [$inicioAnt, $finAnt] = $this->rango($anterior);

        $actual = $this->totales($idUsuario, $inicio, $fin);
        $previo = $this->totales($idUsuario, $inicioAnt, $finAnt);

        return [
            'mes' => $mes,
            'mes_nombre' => self::nombreMes($mes),
            'mes_anterior' => $anterior,
            'mes_anterior_nombre' => self::nombreMes($anterior),
            'num_movimientos' => $actual['num_movimientos'],
            'actual' => $this->formatearTotales($actual),
            'anterior' => $this->formatearTotales($previo),
            'ingresos_por_categoria' => $this->porCategoria($idUsuario, 'ingreso', $inicio, $fin),
            'gastos_por_categoria' => $this->porCategoria($idUsuario, 'retirada', $inicio, $fin),
            'cuentas' => $this->cuentas($idUsuario, $fin),
        ];
    }

    /**
     * [inicio incluido, fin excluido] del mes, como 'Y-m-d H:i:s'
     */
    private function rango($mes)
    {
        $inicio = $mes . '-01 00:00:00';
        $fin = date('Y-m-d H:i:s', strtotime($inicio . ' +1 month'));
        return [$inicio, $fin];
    }

    /**
     * Ingresos y gastos reales (sin "mover dinero") del periodo, en céntimos por moneda
     */
    private function totales($idUsuario, $inicio, $fin)
    {
        $filas = $this->db->fetchAll(
            "SELECT m.tipo, COALESCE(c.moneda, 'EUR') AS moneda,
                    SUM(m.cantidad) AS total, COUNT(*) AS num
             FROM movimientos m
             INNER JOIN cuentas c ON c.id = m.id_cuenta
             WHERE c.id_usuario = :u
               AND m.id_transferencia IS NULL
               AND m.fecha_movimiento >= :inicio AND m.fecha_movimiento < :fin
             GROUP BY m.tipo, moneda",
            ['u' => $idUsuario, 'inicio' => $inicio, 'fin' => $fin]
        );

        $r = ['ingresos' => [], 'gastos' => [], 'num_movimientos' => 0];
        foreach ($filas as $f) {
            $clave = $f['tipo'] === 'ingreso' ? 'ingresos' : 'gastos';
            $r[$clave][$f['moneda']] = ($r[$clave][$f['moneda']] ?? 0) + $this->centimos($f['total']);
            $r['num_movimientos'] += (int) $f['num'];
        }

        return $r;
    }

    private function formatearTotales($t)
    {
        $neto = $t['ingresos'];
        foreach ($t['gastos'] as $moneda => $c) {
            $neto[$moneda] = ($neto[$moneda] ?? 0) - $c;
        }

        return [
            'ingresos' => $this->aUnidades($t['ingresos']),
            'gastos' => $this->aUnidades($t['gastos']),
            'neto' => $this->aUnidades($neto),
        ];
    }

    /**
     * Ingresos o gastos ($tipo: 'ingreso' / 'retirada') del periodo agrupados
     * por categoría (los sin categoría juntos), de mayor a menor
     */
    private function porCategoria($idUsuario, $tipo, $inicio, $fin)
    {
        $filas = $this->db->fetchAll(
            "SELECT m.id_categoria, cat.nombre, COALESCE(c.moneda, 'EUR') AS moneda,
                    SUM(m.cantidad) AS total, COUNT(*) AS num
             FROM movimientos m
             INNER JOIN cuentas c ON c.id = m.id_cuenta
             LEFT JOIN categorias cat ON cat.id = m.id_categoria
             WHERE c.id_usuario = :u
               AND m.tipo = :tipo
               AND m.id_transferencia IS NULL
               AND m.fecha_movimiento >= :inicio AND m.fecha_movimiento < :fin
             GROUP BY m.id_categoria, cat.nombre, moneda",
            ['u' => $idUsuario, 'tipo' => $tipo, 'inicio' => $inicio, 'fin' => $fin]
        );

        $grupos = [];
        $totalCentimos = 0;
        foreach ($filas as $f) {
            $clave = $f['id_categoria'] ?? 'sin';
            $grupos[$clave] ??= [
                'id' => $f['id_categoria'] !== null ? (int) $f['id_categoria'] : null,
                'nombre' => $f['nombre'] ?? self::SIN_CATEGORIA,
                'totales' => [],
                'num_movimientos' => 0,
            ];
            $c = $this->centimos($f['total']);
            $grupos[$clave]['totales'][$f['moneda']] = ($grupos[$clave]['totales'][$f['moneda']] ?? 0) + $c;
            $grupos[$clave]['num_movimientos'] += (int) $f['num'];
            $totalCentimos += $c;
        }

        // El porcentaje suma todas las monedas (como el análisis con IA)
        $grupos = array_values($grupos);
        usort($grupos, fn($a, $b) => array_sum($b['totales']) <=> array_sum($a['totales']));

        foreach ($grupos as &$g) {
            $g['porcentaje'] = $totalCentimos > 0 ? round(array_sum($g['totales']) * 100 / $totalCentimos, 1) : 0;
            $g['totales'] = $this->aUnidades($g['totales']);
        }
        unset($g);

        return $grupos;
    }

    /**
     * Saldo de cada cuenta al acabar el mes y cuánto cambió durante el mes.
     * Se calcula hacia atrás desde el saldo actual, descontando los movimientos
     * posteriores. Incluye los "mover dinero", que sí cambian el saldo.
     * Las cuentas creadas después del mes no aparecen.
     */
    private function cuentas($idUsuario, $fin)
    {
        $inicio = date('Y-m-d H:i:s', strtotime($fin . ' -1 month'));

        $filas = $this->db->fetchAll(
            "SELECT c.id, c.nombre, c.color, COALESCE(c.moneda, 'EUR') AS moneda, c.balance,
                    COALESCE(SUM(CASE WHEN m.fecha_movimiento >= :fin1
                        THEN IF(m.tipo = 'ingreso', m.cantidad, -m.cantidad) END), 0) AS despues,
                    COALESCE(SUM(CASE WHEN m.fecha_movimiento >= :inicio AND m.fecha_movimiento < :fin2
                        THEN IF(m.tipo = 'ingreso', m.cantidad, -m.cantidad) END), 0) AS durante
             FROM cuentas c
             LEFT JOIN movimientos m ON m.id_cuenta = c.id
             WHERE c.id_usuario = :u AND c.created_at < :fin3
             GROUP BY c.id, c.nombre, c.color, moneda, c.balance
             ORDER BY c.nombre",
            ['u' => $idUsuario, 'inicio' => $inicio, 'fin1' => $fin, 'fin2' => $fin, 'fin3' => $fin]
        );

        return array_map(fn($f) => [
            'id' => (int) $f['id'],
            'nombre' => $f['nombre'],
            'color' => $f['color'],
            'moneda' => $f['moneda'],
            'saldo_final' => ($this->centimos($f['balance']) - $this->centimos($f['despues'])) / 100,
            'variacion' => $this->centimos($f['durante']) / 100,
        ], $filas);
    }

    /**
     * Usuarios que quieren el resumen por correo
     */
    public function usuariosConCorreo()
    {
        return $this->db->fetchAll(
            "SELECT id, nombre_usuario, correo_electronico FROM usuarios WHERE resumen_mensual = 1"
        );
    }

    public function setCorreoActivo($idUsuario, $activo)
    {
        $this->db->update('usuarios', ['resumen_mensual' => $activo ? 1 : 0], 'id = :id', ['id' => $idUsuario]);
    }

    public function correoActivo($idUsuario)
    {
        return (bool) $this->db->fetchColumn("SELECT resumen_mensual FROM usuarios WHERE id = :id", ['id' => $idUsuario]);
    }

    /**
     * Asunto y cuerpo HTML del correo con el resumen
     */
    public static function correo($resumen, $nombreUsuario)
    {
        $e = fn($t) => htmlspecialchars((string) $t, ENT_QUOTES, 'UTF-8');
        $dinero = function ($totales) {
            if (empty($totales)) {
                return formatMoney(0);
            }
            $partes = [];
            foreach ($totales as $moneda => $cantidad) {
                $partes[] = formatMoney($cantidad, $moneda);
            }
            return implode(' + ', $partes);
        };
        $act = $resumen['actual'];
        $ant = $resumen['anterior'];
        $mes = $resumen['mes_nombre'];

        $comparar = function ($clave) use ($act, $ant) {
            $a = array_sum($act[$clave]);
            $b = array_sum($ant[$clave]);
            if ($b == 0) {
                return '';
            }
            $pct = round(($a - $b) * 100 / abs($b));
            $signo = $pct > 0 ? '+' : '';
            return " <span style='color:#6b7280;font-size:12px'>({$signo}{$pct}% respecto al mes anterior)</span>";
        };

        $html = "<div style='font-family:Arial,sans-serif;max-width:600px;color:#111827'>";
        $html .= "<h2 style='margin-bottom:4px'>Tu resumen de {$e($mes)}</h2>";
        $html .= "<p>Hola {$e($nombreUsuario)}, esto es lo que pasó con tu dinero en {$e($mes)}.</p>";

        $html .= "<table style='width:100%;border-collapse:collapse;margin:16px 0'>";
        $html .= "<tr><td style='padding:6px 0'>Ingresos</td><td style='text-align:right;color:#16a34a'><strong>{$dinero($act['ingresos'])}</strong>{$comparar('ingresos')}</td></tr>";
        $html .= "<tr><td style='padding:6px 0'>Gastos</td><td style='text-align:right;color:#dc2626'><strong>{$dinero($act['gastos'])}</strong>{$comparar('gastos')}</td></tr>";
        $html .= "<tr style='border-top:1px solid #e5e7eb'><td style='padding:6px 0'>Ahorro</td><td style='text-align:right'><strong>{$dinero($act['neto'])}</strong></td></tr>";
        $html .= "</table>";

        foreach (['ingresos_por_categoria' => 'Ingresos por categoría', 'gastos_por_categoria' => 'Gastos por categoría'] as $clave => $titulo) {
            if (empty($resumen[$clave])) {
                continue;
            }
            $html .= "<h3>{$titulo}</h3><table style='width:100%;border-collapse:collapse'>";
            foreach ($resumen[$clave] as $cat) {
                $html .= "<tr><td style='padding:4px 0'>{$e($cat['nombre'])}</td>"
                    . "<td style='text-align:right'>{$dinero($cat['totales'])}</td>"
                    . "<td style='text-align:right;color:#6b7280;width:60px'>{$cat['porcentaje']}%</td></tr>";
            }
            $html .= "</table>";
        }

        if (!empty($resumen['cuentas'])) {
            $html .= "<h3>Saldo de tus cuentas a final de mes</h3><table style='width:100%;border-collapse:collapse'>";
            foreach ($resumen['cuentas'] as $c) {
                $var = $c['variacion'];
                $color = $var > 0 ? '#16a34a' : ($var < 0 ? '#dc2626' : '#6b7280');
                $signo = $var > 0 ? '+' : '';
                $html .= "<tr><td style='padding:4px 0'>{$e($c['nombre'])}</td>"
                    . "<td style='text-align:right'>" . formatMoney($c['saldo_final'], $c['moneda']) . "</td>"
                    . "<td style='text-align:right;color:{$color};width:110px'>{$signo}" . formatMoney($var, $c['moneda']) . "</td></tr>";
            }
            $html .= "</table>";
        }

        $html .= "<p style='margin-top:24px'><a href='" . $e(BASE_URL) . "/summary'>Ver el resumen en la aplicación</a></p>";
        $html .= "<p style='color:#6b7280;font-size:12px'>Recibes este correo porque activaste el resumen mensual. "
            . "Puedes desactivarlo en la página Resumen de la aplicación.</p></div>";

        return ["Tu resumen de {$mes}", $html];
    }

    private function centimos($cantidad)
    {
        return (int) round(((float) $cantidad) * 100);
    }

    private function aUnidades($totales)
    {
        return array_map(fn($c) => round($c / 100, 2), $totales);
    }
}
