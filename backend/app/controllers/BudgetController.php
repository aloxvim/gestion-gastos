<?php

// ============================================
// BudgetController.php
// ============================================
// Presupuestos por categoría: consultarlos con lo gastado en un mes, crearlos,
// cambiar el importe y borrarlos. Cada usuario solo ve y toca los suyos.

namespace Controllers;

use Core\Database;
use Models\Presupuesto;
use Models\ResumenMensual;

class BudgetController
{
    private $presupuestoModel;

    public function __construct()
    {
        $this->presupuestoModel = new Presupuesto();
    }

    /**
     * GET /budgets?mes=AAAA-MM (por defecto, el mes actual)
     * Devuelve cómo va cada presupuesto ese mes y la lista de todos los presupuestos
     */
    public function get($userId)
    {
        try {
            $mes = $_GET['mes'] ?? '';
            if ($mes === '') {
                $mes = date('Y-m');
            } elseif (!ResumenMensual::esMesValido($mes)) {
                jsonError("El mes no es válido (formato AAAA-MM)", 400);
            }

            jsonSuccess("Presupuestos obtenidos", [
                'mes' => $mes,
                'mes_nombre' => ResumenMensual::nombreMes($mes),
                'progreso_mes' => Presupuesto::progresoMes($mes),
                'estado' => $this->presupuestoModel->estado($userId, $mes),
                'presupuestos' => $this->presupuestoModel->listar($userId),
                'monedas' => $this->presupuestoModel->monedasUsuario($userId),
            ]);
        } catch (\Exception $e) {
            $this->handleError($e);
        }
    }

    /**
     * POST /budgets  { id_categoria, importe, moneda, mes (AAAA-MM o null = todos los meses), motivo (opcional, solo con mes) }
     */
    public function create($userId)
    {
        try {
            $data = json_decode(file_get_contents('php://input'), true) ?? [];
            $presupuesto = $this->presupuestoModel->crear($userId, $data);

            logAction($userId, "ha creado un presupuesto para «{$presupuesto['categoria']}» "
                . ($presupuesto['mes'] ? "en {$presupuesto['mes']}" : "(todos los meses)"));

            jsonSuccess("Presupuesto creado", ['presupuesto' => $presupuesto]);
        } catch (\Exception $e) {
            $this->handleError($e);
        }
    }

    /**
     * PUT /budgets/:id  { importe, motivo (solo en los de un mes) }
     */
    public function update($userId, $id)
    {
        try {
            $data = json_decode(file_get_contents('php://input'), true) ?? [];
            $presupuesto = $this->presupuestoModel->actualizar($userId, (int) $id, $data);

            logAction($userId, "ha cambiado el presupuesto de «{$presupuesto['categoria']}»");

            jsonSuccess("Presupuesto actualizado", ['presupuesto' => $presupuesto]);
        } catch (\Exception $e) {
            $this->handleError($e);
        }
    }

    /**
     * DELETE /budgets/:id
     */
    public function delete($userId, $id)
    {
        try {
            $presupuesto = $this->presupuestoModel->eliminar($userId, (int) $id);

            logAction($userId, "ha eliminado el presupuesto de «{$presupuesto['categoria']}»");

            jsonSuccess("Presupuesto eliminado");
        } catch (\Exception $e) {
            $this->handleError($e);
        }
    }

    /**
     * Si falta la tabla o la columna motivo, avisa de qué migración aplicar
     */
    private function handleError(\Exception $e)
    {
        $db = Database::getInstance();
        if (!$db->tableExists('presupuestos')) {
            jsonError("Falta actualizar la base de datos: aplica la migración 005_presupuestos.sql", 500);
        }
        try {
            $db->getConnection()->query("SELECT motivo FROM presupuestos LIMIT 1");
        } catch (\PDOException $pe) {
            jsonError("Falta actualizar la base de datos: aplica la migración 006_motivo_presupuesto.sql", 500);
        }

        jsonError($e->getMessage(), 400);
    }
}
