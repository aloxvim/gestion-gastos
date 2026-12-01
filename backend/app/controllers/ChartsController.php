<?php

// ============================================
// ChartsController.php
// ============================================
// Datos para las gráficas de evolución (página Informes → Gráficas)

namespace Controllers;

use Models\Evolucion;

class ChartsController
{
    /**
     * GET /charts?meses=6|12|24 (por defecto 12)
     */
    public function get($userId)
    {
        try {
            $meses = (int) ($_GET['meses'] ?? 12);
            if (!in_array($meses, Evolucion::MESES_PERMITIDOS, true)) {
                jsonError("El periodo debe ser de 6, 12 o 24 meses", 400);
            }

            jsonSuccess("Datos de las gráficas", ['graficas' => (new Evolucion())->generar($userId, $meses)]);
        } catch (\Exception $e) {
            jsonError($e->getMessage(), 400);
        }
    }
}
