<?php

namespace Models;

use Core\Database;

/**
 * Datos de las gráficas de evolución de un usuario, mes a mes:
 * ingresos, gastos, ahorro, saldo total a final de mes y gastos por categoría.
 *
 * Todo va por moneda (casi siempre solo EUR) y se suma en céntimos. Los
 * "mover dinero" no cuentan como ingreso ni gasto, pero sí en el saldo.
 */
class Evolucion
{
    public const MESES_PERMITIDOS = [6, 12, 24];

    // Categorías con nombre propio en la gráfica; el resto se agrupa en "Otras"
    private const MAX_CATEGORIAS = 5;

    private $db;

    public function __construct()
    {
        $this->db = Database::getInstance();
    }

    /**
     * $meses: cuántos meses mostrar, terminando en el actual (incluido)
     */
    public function generar($idUsuario, $meses)
    {
        $listaMeses = [];
        for ($i = $meses - 1; $i >= 0; $i--) {
            $listaMeses[] = date('Y-m', strtotime(date('Y-m-01') . " -{$i} month"));
        }
        $indice = array_flip($listaMeses);
        $inicio = $listaMeses[0] . '-01 00:00:00';

        $monedas = array_column($this->db->fetchAll(
            "SELECT DISTINCT COALESCE(moneda, 'EUR') AS moneda FROM cuentas WHERE id_usuario = :u ORDER BY moneda",
            ['u' => $idUsuario]
        ), 'moneda');

        $vacio = array_fill(0, $meses, 0);
        $datos = [];
        foreach ($monedas as $moneda) {
            // existe[i]: si ya había alguna cuenta en esa moneda ese mes (si no, el saldo va vacío)
            $datos[$moneda] = ['ingresos' => $vacio, 'gastos' => $vacio, 'saldo' => $vacio, 'existe' => array_fill(0, $meses, false), 'categorias' => []];
        }

        // Ingresos y gastos por mes
        $filas = $this->db->fetchAll(
            "SELECT DATE_FORMAT(m.fecha_movimiento, '%Y-%m') AS mes, m.tipo,
                    COALESCE(c.moneda, 'EUR') AS moneda, SUM(m.cantidad) AS total
             FROM movimientos m
             INNER JOIN cuentas c ON c.id = m.id_cuenta
             WHERE c.id_usuario = :u AND m.id_transferencia IS NULL AND m.fecha_movimiento >= :inicio
             GROUP BY mes, m.tipo, moneda",
            ['u' => $idUsuario, 'inicio' => $inicio]
        );
        foreach ($filas as $f) {
            if (!isset($indice[$f['mes']], $datos[$f['moneda']])) {
                continue; // meses futuros
            }
            $clave = $f['tipo'] === 'ingreso' ? 'ingresos' : 'gastos';
            $datos[$f['moneda']][$clave][$indice[$f['mes']]] += $this->centimos($f['total']);
        }

        // Saldo total a final de cada mes: saldo actual menos lo que pasó después.
        // Solo cuentan las cuentas que ya existían ese mes.
        $cuentas = $this->db->fetchAll(
            "SELECT id, COALESCE(moneda, 'EUR') AS moneda, balance, created_at FROM cuentas WHERE id_usuario = :u",
            ['u' => $idUsuario]
        );
        $netoPorCuentaMes = [];
        foreach ($this->db->fetchAll(
            "SELECT m.id_cuenta, DATE_FORMAT(m.fecha_movimiento, '%Y-%m') AS mes,
                    SUM(IF(m.tipo = 'ingreso', m.cantidad, -m.cantidad)) AS neto
             FROM movimientos m
             INNER JOIN cuentas c ON c.id = m.id_cuenta
             WHERE c.id_usuario = :u AND m.fecha_movimiento >= :inicio
             GROUP BY m.id_cuenta, mes",
            ['u' => $idUsuario, 'inicio' => $inicio]
        ) as $f) {
            $netoPorCuentaMes[$f['id_cuenta']][$f['mes']] = $this->centimos($f['neto']);
        }

        foreach ($cuentas as $cuenta) {
            $saldo = $this->centimos($cuenta['balance']);
            $netos = $netoPorCuentaMes[$cuenta['id']] ?? [];
            // Lo posterior al último mes mostrado (fechas futuras)
            foreach ($netos as $mes => $neto) {
                if ($mes > end($listaMeses)) {
                    $saldo -= $neto;
                }
            }
            // Del mes más reciente al más antiguo: el saldo de fin de mes, y
            // luego se descuenta lo de ese mes para obtener el del anterior
            $creadaMes = substr($cuenta['created_at'], 0, 7);
            for ($i = $meses - 1; $i >= 0; $i--) {
                $mes = $listaMeses[$i];
                if ($creadaMes <= $mes) {
                    $datos[$cuenta['moneda']]['saldo'][$i] += $saldo;
                    $datos[$cuenta['moneda']]['existe'][$i] = true;
                }
                $saldo -= $netos[$mes] ?? 0;
            }
        }

        // Gastos por categoría: las MAX_CATEGORIAS con más gasto en todo el
        // historial del usuario (así no cambian de color al cambiar el periodo),
        // el resto en "Otras" y los que no tienen, en "Sin categoría"
        $principales = array_map('intval', array_column($this->db->fetchAll(
            "SELECT m.id_categoria
             FROM movimientos m
             INNER JOIN cuentas c ON c.id = m.id_cuenta
             WHERE c.id_usuario = :u AND m.tipo = 'retirada' AND m.id_transferencia IS NULL
               AND m.id_categoria IS NOT NULL
             GROUP BY m.id_categoria
             ORDER BY SUM(m.cantidad) DESC
             LIMIT " . self::MAX_CATEGORIAS,
            ['u' => $idUsuario]
        ), 'id_categoria'));

        $nombres = [];
        foreach ($this->db->fetchAll("SELECT id, nombre FROM categorias") as $cat) {
            $nombres[(int) $cat['id']] = $cat['nombre'];
        }

        $series = [];
        // posicion: puesto en el historial (0-4), fija el color de la categoría
        // aunque otras no tengan gastos en el periodo y no se devuelvan
        foreach ($principales as $posicion => $id) {
            $series["c{$id}"] = ['clave' => "c{$id}", 'nombre' => $nombres[$id] ?? 'Categoría', 'tipo' => 'categoria', 'posicion' => $posicion];
        }
        $series['otras'] = ['clave' => 'otras', 'nombre' => 'Otras', 'tipo' => 'otras'];
        $series['sin'] = ['clave' => 'sin', 'nombre' => ResumenMensual::SIN_CATEGORIA, 'tipo' => 'sin'];

        foreach ($datos as $moneda => $_) {
            foreach ($series as $clave => $s) {
                $datos[$moneda]['categorias'][$clave] = $s + ['valores' => $vacio];
            }
        }

        foreach ($this->db->fetchAll(
            "SELECT DATE_FORMAT(m.fecha_movimiento, '%Y-%m') AS mes, m.id_categoria,
                    COALESCE(c.moneda, 'EUR') AS moneda, SUM(m.cantidad) AS total
             FROM movimientos m
             INNER JOIN cuentas c ON c.id = m.id_cuenta
             WHERE c.id_usuario = :u AND m.tipo = 'retirada' AND m.id_transferencia IS NULL
               AND m.fecha_movimiento >= :inicio
             GROUP BY mes, m.id_categoria, moneda",
            ['u' => $idUsuario, 'inicio' => $inicio]
        ) as $f) {
            if (!isset($indice[$f['mes']], $datos[$f['moneda']])) {
                continue;
            }
            $clave = $f['id_categoria'] === null
                ? 'sin'
                : (in_array((int) $f['id_categoria'], $principales, true) ? "c{$f['id_categoria']}" : 'otras');
            $datos[$f['moneda']]['categorias'][$clave]['valores'][$indice[$f['mes']]] += $this->centimos($f['total']);
        }

        // A unidades, y fuera las series de categorías sin ningún gasto en el periodo
        $resultado = [];
        foreach ($datos as $moneda => $d) {
            $aUnidades = fn($lista) => array_map(fn($c) => round($c / 100, 2), $lista);
            $ahorro = array_map(fn($i, $g) => $i - $g, $d['ingresos'], $d['gastos']);
            $resultado[$moneda] = [
                'ingresos' => $aUnidades($d['ingresos']),
                'gastos' => $aUnidades($d['gastos']),
                'ahorro' => $aUnidades($ahorro),
                // null en los meses en que aún no existía ninguna cuenta
                'saldo' => array_map(fn($v, $existe) => $existe ? $v : null, $aUnidades($d['saldo']), $d['existe']),
                'categorias' => array_values(array_map(
                    fn($s) => ['valores' => $aUnidades($s['valores'])] + $s,
                    array_filter($d['categorias'], fn($s) => array_sum($s['valores']) > 0)
                )),
            ];
        }

        return [
            'meses' => $listaMeses,
            'monedas' => $monedas,
            'datos' => $resultado,
        ];
    }

    private function centimos($cantidad)
    {
        return (int) round(((float) $cantidad) * 100);
    }
}
