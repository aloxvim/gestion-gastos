<?php

// ============================================
// AnalysisController.php
// ============================================
// IA (Google Gemini) para sugerir categorías.
//
// Gemini lee las anotaciones de los ingresos y gastos que no tienen categoría
// y propone una de las categorías de la aplicación para cada una. El usuario
// revisa las sugerencias y confirma cuáles se guardan: la IA nunca cambia nada
// por su cuenta. A Google solo se envían las anotaciones (sin importes, fechas
// ni nombres de cuentas) y la lista de categorías.

namespace Controllers;

use Core\Database;
use Core\Gemini;
use Models\Categoria;
use Models\ConfiguracionIA;
use Models\Movimiento;

class AnalysisController
{
    // Respuesta de la IA cuando ninguna categoría encaja
    private const NINGUNA = 'Ninguna';

    // Anotaciones distintas por petición: con más, la respuesta tarda y falla
    // más en la cuota gratuita. Si hay más, se envían las más repetidas y el
    // usuario puede pedir otra tanda después de aplicar.
    private const MAX_GRUPOS = 300;
    private const MAX_LONGITUD_NOTA = 200;

    // Movimientos que se pueden categorizar en una sola petición de "aplicar"
    private const MAX_APLICAR = 5000;

    private $configModel;
    private $movimientoModel;

    public function __construct()
    {
        $this->configModel = new ConfiguracionIA();
        $this->movimientoModel = new Movimiento();
    }

    /**
     * Estado de la configuración: si hay clave guardada (solo sus últimos
     * caracteres) y cuántos movimientos quedan sin categoría
     */
    public function getConfig($userId)
    {
        try {
            $clave = $this->configModel->getClave($userId);

            jsonSuccess("Configuración obtenida", [
                'config' => [
                    'clave_configurada' => $clave !== null,
                    'clave_final' => $clave !== null ? substr($clave, -4) : null,
                    'sin_categoria' => $this->movimientoModel->countSinCategoria($userId),
                ]
            ]);

        } catch (\Exception $e) {
            $this->handleError($e);
        }
    }

    /**
     * Guardar la clave API (se comprueba con Google antes de guardarla)
     */
    public function saveKey($userId)
    {
        try {
            $data = json_decode(file_get_contents('php://input'), true);
            $clave = trim($data['clave'] ?? '');

            if ($clave === '') {
                jsonError("La clave API es obligatoria", 400);
            }

            if (strlen($clave) > 255 || !preg_match('/^[A-Za-z0-9_.\-]+$/', $clave)) {
                jsonError("El formato de la clave API no es válido", 400);
            }

            (new Gemini($clave))->validarClave();

            $this->configModel->setClave($userId, $clave);

            logAction($userId, 'ha guardado su clave API de Google AI Studio');

            jsonSuccess("Clave API guardada", [
                'config' => [
                    'clave_configurada' => true,
                    'clave_final' => substr($clave, -4),
                ]
            ]);

        } catch (\Exception $e) {
            $this->handleError($e);
        }
    }

    /**
     * Eliminar la clave API
     */
    public function deleteKey($userId)
    {
        try {
            $this->configModel->deleteClave($userId);

            logAction($userId, 'ha eliminado su clave API de Google AI Studio');

            jsonSuccess("Clave API eliminada");

        } catch (\Exception $e) {
            $this->handleError($e);
        }
    }

    /**
     * POST /analysis/suggest  { fecha_desde?, fecha_hasta? }
     * Agrupa los movimientos sin categoría por tipo y anotación y pide a la IA
     * una categoría para cada grupo. No guarda nada.
     */
    public function suggest($userId)
    {
        try {
            $clave = $this->configModel->getClave($userId);
            if ($clave === null) {
                jsonError("Primero guarda tu clave API de Google AI Studio en Configuración", 400);
            }

            $data = json_decode(file_get_contents('php://input'), true) ?? [];
            $filters = [];
            foreach (['fecha_desde', 'fecha_hasta'] as $campo) {
                if (!empty($data[$campo])) {
                    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $data[$campo])) {
                        jsonError("La fecha no es válida", 400);
                    }
                    $filters[$campo] = $data[$campo];
                }
            }

            $categorias = (new Categoria())->getAll();
            if (empty($categorias)) {
                jsonError("Todavía no hay categorías. El propietario puede crearlas en Administración", 400);
            }

            $movimientos = $this->movimientoModel->findSinCategoria($userId, $filters);

            // Agrupar por tipo + anotación (sin distinguir mayúsculas ni espacios)
            $grupos = [];
            $sinNota = 0;
            foreach ($movimientos as $mov) {
                $nota = trim(preg_replace('/\s+/u', ' ', (string) $mov['notas']));
                if ($nota === '') {
                    $sinNota++;
                    continue;
                }

                $claveGrupo = $mov['tipo'] . '|' . mb_strtolower($nota);
                $grupos[$claveGrupo] ??= [
                    'tipo' => $mov['tipo'],
                    'nota' => $nota,
                    'veces' => 0,
                    'totales' => [],
                    'movimiento_ids' => [],
                    'ultima_fecha' => $mov['fecha_movimiento'],
                ];
                $g = &$grupos[$claveGrupo];
                $g['veces']++;
                $moneda = $mov['moneda'] ?: 'EUR';
                $g['totales'][$moneda] = ($g['totales'][$moneda] ?? 0) + (int) round(((float) $mov['cantidad']) * 100);
                $g['movimiento_ids'][] = (int) $mov['id'];
                unset($g);
            }

            // Las más repetidas primero: con una tanda se categoriza la mayor parte
            $grupos = array_values($grupos);
            usort($grupos, fn($a, $b) => $b['veces'] <=> $a['veces'] ?: strcmp($b['ultima_fecha'], $a['ultima_fecha']));
            $pendientes = max(0, count($grupos) - self::MAX_GRUPOS);
            $grupos = array_slice($grupos, 0, self::MAX_GRUPOS);

            $sugerencias = [];
            if (!empty($grupos)) {
                $porNombre = [];
                foreach ($categorias as $cat) {
                    $porNombre[mb_strtolower($cat['nombre'])] = $cat;
                }

                $respuesta = $this->pedirSugerencias($clave, $grupos, array_column($categorias, 'nombre'));

                foreach ($respuesta['clasificacion'] ?? [] as $item) {
                    $n = (int) ($item['n'] ?? 0);
                    $nombre = mb_strtolower(trim((string) ($item['categoria'] ?? '')));
                    if (isset($grupos[$n - 1], $porNombre[$nombre])) {
                        $sugerencias[$n - 1] = $porNombre[$nombre];
                    }
                }
            }

            $resultado = [];
            foreach ($grupos as $i => $g) {
                $cat = $sugerencias[$i] ?? null;
                $resultado[] = [
                    'tipo' => $g['tipo'],
                    'nota' => $g['nota'],
                    'veces' => $g['veces'],
                    'totales' => array_map(fn($c) => round($c / 100, 2), $g['totales']),
                    'movimiento_ids' => $g['movimiento_ids'],
                    'sugerencia' => $cat ? ['id' => (int) $cat['id'], 'nombre' => $cat['nombre']] : null,
                ];
            }

            logAction($userId, 'ha pedido a la IA sugerencias de categorías');

            jsonSuccess("Sugerencias obtenidas", [
                'sugerencias' => [
                    'grupos' => $resultado,
                    'sin_categoria' => count($movimientos),
                    'sin_nota' => $sinNota,
                    'grupos_pendientes' => $pendientes,
                ]
            ]);

        } catch (\Exception $e) {
            $this->handleError($e);
        }
    }

    /**
     * POST /analysis/apply  { asignaciones: [{ id_categoria, movimiento_ids: [..] }] }
     * Guarda las categorías que el usuario ha confirmado
     */
    public function apply($userId)
    {
        try {
            $data = json_decode(file_get_contents('php://input'), true) ?? [];
            $asignaciones = $data['asignaciones'] ?? null;

            if (!is_array($asignaciones) || empty($asignaciones)) {
                jsonError("No hay ninguna categoría que aplicar", 400);
            }

            $total = array_sum(array_map(fn($a) => is_array($a['movimiento_ids'] ?? null) ? count($a['movimiento_ids']) : 0, $asignaciones));
            if ($total > self::MAX_APLICAR) {
                jsonError("Demasiados movimientos a la vez (máximo " . self::MAX_APLICAR . ")", 400);
            }

            $categoriaModel = new Categoria();
            $pdo = Database::getInstance()->getConnection();
            $pdo->beginTransaction();
            try {
                $cambiados = 0;
                foreach ($asignaciones as $a) {
                    $idCategoria = $categoriaModel->validarParaMovimiento($a['id_categoria'] ?? null);
                    if ($idCategoria === null || !is_array($a['movimiento_ids'] ?? null)) {
                        continue;
                    }
                    $cambiados += $this->movimientoModel->asignarCategoria($userId, $idCategoria, $a['movimiento_ids']);
                }
                $pdo->commit();
            } catch (\Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }

            logAction($userId, "ha categorizado {$cambiados} movimientos con las sugerencias de la IA");

            jsonSuccess("Categorías guardadas en {$cambiados} movimientos", [
                'cambiados' => $cambiados,
                'sin_categoria' => $this->movimientoModel->countSinCategoria($userId),
            ]);

        } catch (\Exception $e) {
            $this->handleError($e);
        }
    }

    /**
     * Pide a Gemini una de las categorías existentes para cada anotación
     */
    private function pedirSugerencias($clave, $grupos, $nombresCategorias)
    {
        $ninguna = self::NINGUNA;
        $lista = implode(', ', $nombresCategorias);

        $instrucciones = <<<TXT
Ayudas a clasificar los movimientos de una aplicación personal de gastos. Recibes una
lista numerada de anotaciones que el usuario escribió en sus ingresos y gastos. Cada
línea tiene: número | tipo (GASTO o INGRESO) | anotación.

Para cada número elige UNA de estas categorías, escrita exactamente igual:
{$lista}.

- Elige la que mejor describa la anotación, teniendo en cuenta si es un gasto o un
  ingreso, aunque cualquier categoría se puede usar con los dos.
- Si ninguna encaja o la anotación no permite saber de qué se trata, responde "{$ninguna}".
  Es mejor "{$ninguna}" que una categoría dudosa: el usuario revisará la lista.
- Devuelve una entrada en "clasificacion" por cada número de la lista.
TXT;

        $lineas = [];
        foreach ($grupos as $i => $g) {
            $lineas[] = sprintf(
                '%d | %s | %s',
                $i + 1,
                $g['tipo'] === 'ingreso' ? 'INGRESO' : 'GASTO',
                mb_substr($g['nota'], 0, self::MAX_LONGITUD_NOTA)
            );
        }

        $schema = [
            'type' => 'OBJECT',
            'properties' => [
                'clasificacion' => [
                    'type' => 'ARRAY',
                    'items' => [
                        'type' => 'OBJECT',
                        'properties' => [
                            'n' => ['type' => 'INTEGER'],
                            // enum: la IA solo puede responder con categorías que existen
                            'categoria' => ['type' => 'STRING', 'enum' => array_values(array_unique(array_merge($nombresCategorias, [$ninguna])))],
                        ],
                        'required' => ['n', 'categoria'],
                    ],
                ],
            ],
            'required' => ['clasificacion'],
        ];

        return (new Gemini($clave))->generarJSON($instrucciones, implode("\n", $lineas), $schema);
    }

    /**
     * Si falta la tabla configuracion_ia, avisa de que hay que aplicar la migración
     */
    private function handleError(\Exception $e)
    {
        if (!Database::getInstance()->tableExists('configuracion_ia')) {
            jsonError("Falta actualizar la base de datos: aplica la migración 002_analisis_ia.sql", 500);
        }

        // Nunca 401: el frontend lo interpretaría como sesión caducada
        jsonError($e->getMessage(), 400);
    }
}
