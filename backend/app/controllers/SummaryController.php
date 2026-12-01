<?php

// ============================================
// SummaryController.php
// ============================================
// Resumen mensual: consultarlo (web y bot), activar el envío por correo el
// día 1 (lo hace scripts/cron.php) y enviarse una prueba.

namespace Controllers;

use Core\Database;
use Models\ResumenMensual;
use Models\Usuario;

class SummaryController
{
    // Correos de prueba por usuario y hora (para no usarlo como envío masivo)
    private const MAX_PRUEBAS_HORA = 3;

    private $resumenModel;

    public function __construct()
    {
        $this->resumenModel = new ResumenMensual();
    }

    /**
     * GET /summary?mes=AAAA-MM (por defecto, el mes anterior)
     */
    public function get($userId)
    {
        try {
            $mes = $this->leerMes($_GET['mes'] ?? null);

            $resumen = $this->resumenModel->generar($userId, $mes);
            $resumen['correo_activo'] = $this->resumenModel->correoActivo($userId);

            jsonSuccess("Resumen obtenido", ['resumen' => $resumen]);
        } catch (\Exception $e) {
            $this->handleError($e);
        }
    }

    /**
     * PUT /summary/email  { "activo": true|false }
     */
    public function setEmail($userId)
    {
        try {
            $data = json_decode(file_get_contents('php://input'), true) ?? [];

            if (!isset($data['activo'])) {
                jsonError("Indica si quieres activarlo o desactivarlo", 400);
            }

            $activo = (bool) $data['activo'];
            $this->resumenModel->setCorreoActivo($userId, $activo);

            logAction($userId, $activo
                ? 'ha activado el resumen mensual por correo'
                : 'ha desactivado el resumen mensual por correo');

            jsonSuccess($activo ? "Recibirás el resumen el día 1 de cada mes" : "Ya no recibirás el resumen por correo", [
                'correo_activo' => $activo,
            ]);
        } catch (\Exception $e) {
            $this->handleError($e);
        }
    }

    /**
     * POST /summary/email/test  { "mes": "AAAA-MM" }: envía ahora ese resumen al correo del usuario
     */
    public function sendTest($userId)
    {
        try {
            $clave = "resumen_prueba_{$userId}";
            $espera = tooManyAttempts($clave, self::MAX_PRUEBAS_HORA);
            if ($espera > 0) {
                jsonError("Has enviado demasiadas pruebas. Inténtalo de nuevo en " . ceil($espera / 60) . " minutos", 429);
            }

            $data = json_decode(file_get_contents('php://input'), true) ?? [];
            $mes = $this->leerMes($data['mes'] ?? null);

            $usuario = (new Usuario())->findById($userId);
            $resumen = $this->resumenModel->generar($userId, $mes);
            [$asunto, $cuerpo] = ResumenMensual::correo($resumen, $usuario['nombre_usuario']);

            registerFailedAttempt($clave, 3600);

            if (!sendEmail($usuario['correo_electronico'], $asunto, $cuerpo)) {
                jsonError("No se pudo enviar el correo. Revisa la configuración SMTP del servidor", 500);
            }

            logAction($userId, "se ha enviado una prueba del resumen de {$mes}");

            jsonSuccess("Resumen enviado a tu correo");
        } catch (\Exception $e) {
            $this->handleError($e);
        }
    }

    private function leerMes($mes)
    {
        if ($mes === null || $mes === '') {
            return ResumenMensual::mesAnterior();
        }
        if (!ResumenMensual::esMesValido($mes)) {
            jsonError("El mes no es válido (formato AAAA-MM)", 400);
        }
        return $mes;
    }

    /**
     * Si falta la columna resumen_mensual, avisa de que hay que aplicar la migración
     */
    private function handleError(\Exception $e)
    {
        try {
            Database::getInstance()->getConnection()->query("SELECT resumen_mensual FROM usuarios LIMIT 1");
        } catch (\PDOException $pe) {
            jsonError("Falta actualizar la base de datos: aplica la migración 004_resumen_mensual.sql", 500);
        }

        jsonError($e->getMessage(), 400);
    }
}
