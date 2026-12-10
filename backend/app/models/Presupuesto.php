<?php

namespace Models;

use Core\Database;
use Exception;

/**
 * Presupuestos: cuánto quiere gastar un usuario como mucho al mes en una
 * categoría.
 *
 * - Fijo (mes = NULL): vale todos los meses desde `desde`. Cambiarle el
 *   importe en un mes posterior guarda una versión nueva desde ese mes, así
 *   los meses anteriores conservan el importe que tenían (migración 007).
 *   Las versiones de un fijo comparten categoría y moneda; en cada mes vale
 *   la de `desde` más reciente que no sea posterior a ese mes.
 * - Excepción (mes = 'AAAA-MM'): solo ese mes; sustituye al fijo de la misma
 *   categoría y moneda.
 *
 * Solo cuentan los gastos ('retirada') con esa categoría en cuentas de esa
 * moneda. Los "mover dinero" nunca cuentan (no llevan categoría). Los importes
 * se suman en céntimos, como en el resumen mensual.
 */
class Presupuesto
{
    // Límite razonable para que DECIMAL(15,2) nunca se desborde
    public const IMPORTE_MAX = 999999999.99;
    public const MAX_MOTIVO = 50;

    private $db;

    public function __construct()
    {
        $this->db = Database::getInstance();
    }

    /**
     * Presupuestos del usuario con el nombre de la categoría: las excepciones y,
     * de cada fijo, solo su versión más reciente. Con $todasLasVersiones (para
     * la copia de seguridad) devuelve también las versiones anteriores.
     */
    public function listar($idUsuario, $todasLasVersiones = false)
    {
        $filas = $this->db->fetchAll(
            "SELECT p.id, p.id_categoria, cat.nombre AS categoria, p.moneda, p.importe, p.mes, p.desde, p.motivo
             FROM presupuestos p
             INNER JOIN categorias cat ON cat.id = p.id_categoria
             WHERE p.id_usuario = :u
             ORDER BY p.mes IS NOT NULL, p.mes DESC, cat.nombre, p.moneda, p.desde",
            ['u' => $idUsuario]
        );

        if (!$todasLasVersiones) {
            // Fijos: quedarse con la versión de `desde` más reciente de cada serie
            $ultima = [];
            foreach ($filas as $i => $f) {
                if ($f['mes'] !== null) {
                    continue;
                }
                $clave = $f['id_categoria'] . '|' . $f['moneda'];
                if (!isset($ultima[$clave]) || (string) $f['desde'] > (string) $filas[$ultima[$clave]]['desde']) {
                    $ultima[$clave] = $i;
                }
            }
            $filas = array_values(array_filter(
                $filas,
                fn($f, $i) => $f['mes'] !== null || in_array($i, $ultima, true),
                ARRAY_FILTER_USE_BOTH
            ));
        }

        return array_map(fn($f) => $this->formatear($f), $filas);
    }

    /**
     * Cómo va cada presupuesto en el mes (AAAA-MM): el que aplica (excepción si
     * la hay, si no el fijo), lo gastado y el porcentaje. Ordenado de más a
     * menos consumido.
     */
    public function estado($idUsuario, $mes)
    {
        if (!ResumenMensual::esMesValido($mes)) {
            throw new Exception("El mes no es válido (formato AAAA-MM)");
        }

        $filas = $this->db->fetchAll(
            "SELECT p.id, p.id_categoria, cat.nombre AS categoria, p.moneda, p.importe, p.mes, p.desde, p.motivo
             FROM presupuestos p
             INNER JOIN categorias cat ON cat.id = p.id_categoria
             WHERE p.id_usuario = :u
               AND (p.mes = :mes OR (p.mes IS NULL AND (p.desde IS NULL OR p.desde <= :mes2)))",
            ['u' => $idUsuario, 'mes' => $mes, 'mes2' => $mes]
        );

        // Una por categoría y moneda: la excepción del mes gana al fijo, y entre
        // las versiones de un fijo, la de `desde` más reciente
        $aplican = [];
        foreach ($filas as $f) {
            $clave = $f['id_categoria'] . '|' . $f['moneda'];
            $actual = $aplican[$clave] ?? null;
            if ($actual === null
                || ($f['mes'] !== null && $actual['mes'] === null)
                || ($f['mes'] === null && $actual['mes'] === null && (string) $f['desde'] > (string) $actual['desde'])) {
                $aplican[$clave] = $f;
            }
        }

        if (empty($aplican)) {
            return [];
        }

        $gastado = $this->gastadoPorCategoria($idUsuario, $mes);

        $estado = [];
        foreach ($aplican as $clave => $f) {
            $limite = $this->centimos($f['importe']);
            $usado = $gastado[$clave]['total'] ?? 0;
            $estado[] = [
                'id' => (int) $f['id'],
                'id_categoria' => (int) $f['id_categoria'],
                'categoria' => $f['categoria'],
                'moneda' => $f['moneda'],
                'es_excepcion' => $f['mes'] !== null,
                'motivo' => $f['motivo'],
                'importe' => round($limite / 100, 2),
                'gastado' => round($usado / 100, 2),
                'restante' => round(($limite - $usado) / 100, 2),
                'porcentaje' => $limite > 0 ? round($usado * 100 / $limite, 1) : 0,
                'num_movimientos' => $gastado[$clave]['num'] ?? 0,
            ];
        }

        usort($estado, fn($a, $b) => [$b['porcentaje'], $a['categoria']] <=> [$a['porcentaje'], $b['categoria']]);

        return $estado;
    }

    /**
     * Qué parte del mes ha pasado (0-100). Solo tiene sentido en el mes en
     * curso: para meses pasados es 100 y para futuros 0.
     */
    public static function progresoMes($mes)
    {
        $actual = date('Y-m');
        if ($mes < $actual) {
            return 100;
        }
        if ($mes > $actual) {
            return 0;
        }
        return round((int) date('j') * 100 / (int) date('t'), 1);
    }

    /**
     * Monedas de las cuentas del usuario (EUR si aún no tiene ninguna)
     */
    public function monedasUsuario($idUsuario)
    {
        $filas = $this->db->fetchAll(
            "SELECT DISTINCT COALESCE(moneda, 'EUR') AS moneda FROM cuentas WHERE id_usuario = :u ORDER BY moneda",
            ['u' => $idUsuario]
        );
        $monedas = array_column($filas, 'moneda');
        return $monedas ?: ['EUR'];
    }

    /**
     * Crea un presupuesto. Un fijo nuevo vale desde el mes actual. Al importar
     * una copia ($importando) se respeta su `desde` (o ninguno, en copias
     * anteriores a la migración 007) y se admiten varias versiones de un fijo.
     */
    public function crear($idUsuario, $data, $importando = false)
    {
        $idCategoria = (int) ($data['id_categoria'] ?? 0);
        $categoria = (new Categoria())->findById($idCategoria);
        if (!$categoria) {
            throw new Exception("Elige una categoría");
        }

        $moneda = strtoupper(trim((string) ($data['moneda'] ?? 'EUR')));
        if (!in_array($moneda, $this->monedasUsuario($idUsuario), true)) {
            throw new Exception("No tienes ninguna cuenta en esa moneda");
        }

        $mes = $data['mes'] ?? null;
        if ($mes === '') {
            $mes = null;
        }
        if ($mes !== null && !ResumenMensual::esMesValido($mes)) {
            throw new Exception("El mes no es válido (formato AAAA-MM)");
        }

        $importe = $this->validarImporte($data['importe'] ?? null);
        // El motivo solo tiene sentido en un presupuesto de un mes concreto
        $motivo = $mes !== null ? $this->validarMotivo($data['motivo'] ?? null) : null;

        $desde = null;
        if ($mes === null) {
            $desde = $importando ? ($data['desde'] ?? null) : date('Y-m');
            if ($desde !== null && !ResumenMensual::esMesValido($desde)) {
                throw new Exception("El mes de inicio no es válido (formato AAAA-MM)");
            }
        }

        if ($mes === null && !$importando) {
            // Desde la web, un solo fijo por categoría y moneda (con sus versiones)
            $existe = $this->ultimaVersionFijo($idUsuario, $idCategoria, $moneda);
        } else {
            $existe = $this->db->fetchOne(
                "SELECT id FROM presupuestos
                 WHERE id_usuario = :u AND id_categoria = :c AND moneda = :m AND mes_clave = :clave",
                ['u' => $idUsuario, 'c' => $idCategoria, 'm' => $moneda,
                 'clave' => $mes ?? ('desde-' . ($desde ?? ''))]
            );
        }
        if ($existe) {
            throw new Exception($mes === null
                ? "Ya tienes un presupuesto fijo para «{$categoria['nombre']}». Edítalo para cambiar el importe"
                : "Ya tienes un presupuesto para «{$categoria['nombre']}» en " . ResumenMensual::nombreMes($mes) . ". Edítalo para cambiar el importe");
        }

        $id = $this->db->insert('presupuestos', [
            'id_usuario' => $idUsuario,
            'id_categoria' => $idCategoria,
            'moneda' => $moneda,
            'importe' => $importe,
            'mes' => $mes,
            'desde' => $desde,
            'motivo' => $motivo,
        ]);

        return $this->buscar($idUsuario, $id);
    }

    /**
     * Solo se cambian el importe y, en los de un mes, el motivo. Para otra
     * categoría, moneda o mes se borra y se crea otro.
     *
     * En un fijo, si su versión vigente empezó antes de este mes, el importe
     * nuevo se guarda como versión nueva desde este mes: los meses anteriores
     * conservan el que tenían.
     */
    public function actualizar($idUsuario, $id, $data)
    {
        $presupuesto = $this->buscar($idUsuario, $id);
        if (!$presupuesto) {
            throw new Exception("Presupuesto no encontrado");
        }

        if ($presupuesto['mes'] === null) {
            $importe = $this->validarImporte($data['importe'] ?? null);
            $vigente = $this->ultimaVersionFijo($idUsuario, $presupuesto['id_categoria'], $presupuesto['moneda']);
            $mesActual = date('Y-m');

            if ((float) $vigente['importe'] === (float) $importe) {
                return $this->buscar($idUsuario, $vigente['id']);
            }
            if ($vigente['desde'] !== null && $vigente['desde'] >= $mesActual) {
                $this->db->update('presupuestos', ['importe' => $importe], 'id = :id AND id_usuario = :u',
                    ['id' => $vigente['id'], 'u' => $idUsuario]);
                return $this->buscar($idUsuario, $vigente['id']);
            }

            $nuevaId = $this->db->insert('presupuestos', [
                'id_usuario' => $idUsuario,
                'id_categoria' => $presupuesto['id_categoria'],
                'moneda' => $presupuesto['moneda'],
                'importe' => $importe,
                'mes' => null,
                'desde' => $mesActual,
            ]);
            return $this->buscar($idUsuario, $nuevaId);
        }

        $cambios = ['importe' => $this->validarImporte($data['importe'] ?? null)];
        if ($presupuesto['mes'] !== null && array_key_exists('motivo', $data)) {
            $cambios['motivo'] = $this->validarMotivo($data['motivo']);
        }

        $this->db->update(
            'presupuestos',
            $cambios,
            'id = :id AND id_usuario = :u',
            ['id' => $id, 'u' => $idUsuario]
        );

        return $this->buscar($idUsuario, $id);
    }

    public function eliminar($idUsuario, $id)
    {
        $presupuesto = $this->buscar($idUsuario, $id);
        if (!$presupuesto) {
            throw new Exception("Presupuesto no encontrado");
        }

        if ($presupuesto['mes'] === null) {
            // Un fijo se borra entero: todas sus versiones
            $this->db->delete(
                'presupuestos',
                'id_usuario = :u AND id_categoria = :c AND moneda = :m AND mes IS NULL',
                ['u' => $idUsuario, 'c' => $presupuesto['id_categoria'], 'm' => $presupuesto['moneda']]
            );
        } else {
            $this->db->delete('presupuestos', 'id = :id AND id_usuario = :u', ['id' => $id, 'u' => $idUsuario]);
        }

        return $presupuesto;
    }

    /**
     * Versión más reciente (por `desde`) del fijo de esa categoría y moneda, o null
     */
    private function ultimaVersionFijo($idUsuario, $idCategoria, $moneda)
    {
        return $this->db->fetchOne(
            "SELECT id, importe, desde FROM presupuestos
             WHERE id_usuario = :u AND id_categoria = :c AND moneda = :m AND mes IS NULL
             ORDER BY desde IS NULL, desde DESC
             LIMIT 1",
            ['u' => $idUsuario, 'c' => $idCategoria, 'm' => $moneda]
        ) ?: null;
    }

    public function buscar($idUsuario, $id)
    {
        $fila = $this->db->fetchOne(
            "SELECT p.id, p.id_categoria, cat.nombre AS categoria, p.moneda, p.importe, p.mes, p.desde, p.motivo
             FROM presupuestos p
             INNER JOIN categorias cat ON cat.id = p.id_categoria
             WHERE p.id = :id AND p.id_usuario = :u",
            ['id' => $id, 'u' => $idUsuario]
        );

        return $fila ? $this->formatear($fila) : null;
    }

    /**
     * Al fusionar categorías, los presupuestos de la de origen pasan a la de
     * destino salvo que ya exista uno igual allí (ese se queda y el de origen
     * se borra con la categoría). Si la tabla aún no existe, no hace nada.
     */
    public function moverCategoria($idOrigen, $idDestino)
    {
        if (!$this->db->tableExists('presupuestos')) {
            return;
        }

        $this->db->query(
            "UPDATE IGNORE presupuestos SET id_categoria = :destino WHERE id_categoria = :origen",
            ['destino' => $idDestino, 'origen' => $idOrigen]
        );
    }

    /**
     * Gastos del mes por categoría y moneda, en céntimos: ['idCat|EUR' => ['total' => ..., 'num' => ...]]
     */
    private function gastadoPorCategoria($idUsuario, $mes)
    {
        $inicio = $mes . '-01 00:00:00';
        $fin = date('Y-m-d H:i:s', strtotime($inicio . ' +1 month'));

        $filas = $this->db->fetchAll(
            "SELECT m.id_categoria, COALESCE(c.moneda, 'EUR') AS moneda,
                    SUM(m.cantidad) AS total, COUNT(*) AS num
             FROM movimientos m
             INNER JOIN cuentas c ON c.id = m.id_cuenta
             WHERE c.id_usuario = :u
               AND m.tipo = 'retirada'
               AND m.id_transferencia IS NULL
               AND m.id_categoria IS NOT NULL
               AND m.fecha_movimiento >= :inicio AND m.fecha_movimiento < :fin
             GROUP BY m.id_categoria, moneda",
            ['u' => $idUsuario, 'inicio' => $inicio, 'fin' => $fin]
        );

        $r = [];
        foreach ($filas as $f) {
            $r[$f['id_categoria'] . '|' . $f['moneda']] = [
                'total' => $this->centimos($f['total']),
                'num' => (int) $f['num'],
            ];
        }
        return $r;
    }

    private function validarImporte($importe)
    {
        if (is_string($importe)) {
            $importe = str_replace(',', '.', trim($importe));
        }
        if (!is_numeric($importe)) {
            throw new Exception("Indica un importe válido");
        }

        $importe = round((float) $importe, 2);
        if ($importe <= 0) {
            throw new Exception("El importe debe ser mayor que cero");
        }
        if ($importe > self::IMPORTE_MAX) {
            throw new Exception("El importe es demasiado grande");
        }

        return $importe;
    }

    /**
     * Texto corto opcional ("Navidad"). Vacío = sin motivo.
     */
    private function validarMotivo($motivo)
    {
        $motivo = sanitize((string) ($motivo ?? ''));
        if ($motivo === '') {
            return null;
        }
        if (mb_strlen($motivo) > self::MAX_MOTIVO) {
            throw new Exception("El motivo no puede tener más de " . self::MAX_MOTIVO . " caracteres");
        }
        return $motivo;
    }

    private function formatear($f)
    {
        return [
            'id' => (int) $f['id'],
            'id_categoria' => (int) $f['id_categoria'],
            'categoria' => $f['categoria'],
            'moneda' => $f['moneda'],
            'importe' => (float) $f['importe'],
            'mes' => $f['mes'],
            'motivo' => $f['motivo'],
            'desde' => $f['desde'] ?? null,
            'desde_nombre' => !empty($f['desde']) ? ResumenMensual::nombreMes($f['desde']) : null,
            'mes_nombre' => $f['mes'] !== null ? ResumenMensual::nombreMes($f['mes']) : null,
        ];
    }

    private function centimos($cantidad)
    {
        return (int) round(((float) $cantidad) * 100);
    }
}
