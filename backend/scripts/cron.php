<?php

/**
 * Script de tareas programadas
 * Ejecutar mensualmente: 0 0 1 * * php /var/www/html/scripts/cron.php
 *
 * Además envía el resumen del mes anterior a quien lo haya activado (ver
 * Models\ResumenMensual). Cada resumen enviado se registra en el log de
 * actividad, así que repetir la ejecución no lo vuelve a mandar.
 *
 * Con --simular solo muestra lo que haría (a quién avisaría o eliminaría),
 * sin enviar correos, eliminar usuarios ni limpiar nada:
 *   docker exec gastos_backend php /var/www/html/scripts/cron.php --simular
 *
 * Avisos de inactividad: cada usuario recibe como mucho un recordatorio (1 año)
 * y una advertencia (18 meses) por periodo de inactividad. Los avisos enviados
 * se registran en el log de actividad (movimientos_pagina), que es lo que se
 * consulta para no repetirlos. Un usuario solo se elimina (2 años) si recibió
 * la advertencia hace al menos DIAS_MINIMOS_TRAS_ADVERTENCIA días; si no, se le
 * envía ahora y la eliminación se aplaza.
 */

require_once dirname(__DIR__) . '/config/config.php';

use Core\Database;
use Models\Usuario;
use Models\Sesion;
use Models\Codigo2FA;
use Models\TokenRecuperacion;
use Models\ResumenMensual;

const ACCION_RECORDATORIO = 'ha recibido un recordatorio por inactividad';
const ACCION_ADVERTENCIA = 'ha recibido una advertencia de eliminación por inactividad';
const DIAS_MINIMOS_TRAS_ADVERTENCIA = 30;

$simular = in_array('--simular', $argv ?? [], true);

echo "[" . date('Y-m-d H:i:s') . "] Iniciando tareas programadas...\n";
if ($simular) {
    echo "*** MODO SIMULACIÓN: no se enviará ni eliminará nada ***\n";
}
echo "\n";

/**
 * "3 de diciembre de 2025" (fecha del último inicio de sesión)
 */
function fechaLarga($fecha)
{
    $ts = strtotime($fecha);
    return date('j', $ts) . ' de ' . ResumenMensual::nombreMes(date('Y-m', $ts));
}

/**
 * Envía el recordatorio de inactividad (1+ año)
 */
function enviarRecordatorio($user, $diasInactivo)
{
    $e = fn($t) => htmlspecialchars((string) $t, ENT_QUOTES, 'UTF-8');
    $subject = "Te echamos de menos en Gestión de Gastos";

    $body = plantillaCorreo([
        'titulo' => 'Hace tiempo que no te vemos',
        'preencabezado' => "Tu cuenta lleva {$diasInactivo} días sin usarse, pero sigue activa y con todos tus datos.",
        'contenido' => "<p style='margin:0 0 12px'>Hola <strong>{$e($user['nombre_usuario'])}</strong>,</p>"
            . "<p style='margin:0 0 12px'>Tu último inicio de sesión fue el <strong>{$e(fechaLarga($user['ultimo_logueo']))}</strong>, "
            . "hace {$diasInactivo} días. Tu cuenta sigue activa y tus cuentas, movimientos y presupuestos están tal y como los dejaste.</p>"
            . "<p style='margin:0'>Cuando quieras retomarlo, solo tienes que iniciar sesión.</p>",
        'aviso' => [
            'tipo' => 'info',
            'texto' => "Para mantener el servicio ordenado, las cuentas que pasan <strong>2 años</strong> sin iniciar sesión "
                . "se eliminan automáticamente, siempre con un aviso previo.",
        ],
        'boton' => ['texto' => 'Iniciar sesión', 'url' => BASE_URL . '/login'],
        'pie' => 'Recibes este correo porque tienes una cuenta en Gestión de Gastos y llevas más de un año sin usarla.',
    ]);

    return sendEmail($user['correo_electronico'], $subject, $body);
}

/**
 * Envía la advertencia de eliminación (1.5+ años)
 */
function enviarAdvertencia($user, $diasInactivo, $diasRestantes)
{
    $e = fn($t) => htmlspecialchars((string) $t, ENT_QUOTES, 'UTF-8');
    // Nunca se elimina antes de DIAS_MINIMOS_TRAS_ADVERTENCIA días desde este aviso
    $dias = max($diasRestantes, DIAS_MINIMOS_TRAS_ADVERTENCIA);
    $subject = "Aviso: tu cuenta de Gestión de Gastos se eliminará en {$dias} días";

    $body = plantillaCorreo([
        'titulo' => "Tu cuenta se eliminará en {$dias} días por inactividad",
        'preencabezado' => "Inicia sesión en los próximos {$dias} días si quieres conservar tu cuenta y tus datos.",
        'contenido' => "<p style='margin:0 0 12px'>Hola <strong>{$e($user['nombre_usuario'])}</strong>,</p>"
            . "<p style='margin:0'>Tu último inicio de sesión fue el <strong>{$e(fechaLarga($user['ultimo_logueo']))}</strong>, "
            . "hace {$diasInactivo} días.</p>",
        'aviso' => [
            'tipo' => 'peligro',
            'texto' => "Si no inicias sesión en los próximos <strong>{$dias} días</strong>, tu cuenta se eliminará "
                . "automáticamente junto con <strong>todos sus datos</strong>: cuentas, movimientos, adjuntos y presupuestos. "
                . "No se podrá recuperar.",
        ],
        'boton' => ['texto' => 'Conservar mi cuenta', 'url' => BASE_URL . '/login'],
        'pie' => 'Para conservarla basta con iniciar sesión una vez; no tienes que hacer nada más. '
            . 'Si ya no la necesitas, puedes ignorar este correo.',
    ]);

    return sendEmail($user['correo_electronico'], $subject, $body);
}

// ============================================
// 1. Gestión de usuarios inactivos
// ============================================

echo "Verificando usuarios inactivos...\n";

$usuarioModel = new Usuario();
$inactiveUsers = $usuarioModel->getInactiveUsers();
$avisosEnviados = 0;
$usuariosEliminados = 0;

foreach ($inactiveUsers as $user) {
    $ultimoLogueo = $user['ultimo_logueo'];
    $diasInactivo = (int) floor((time() - strtotime($ultimoLogueo)) / 86400);
    $diasRestantes = (int) ceil((strtotime($ultimoLogueo . ' +2 years') - time()) / 86400);
    $etiqueta = "{$user['nombre_usuario']} <{$user['correo_electronico']}> ({$diasInactivo} días inactivo)";

    // Avisos ya enviados en este periodo de inactividad (posteriores al último logueo)
    $fechaRecordatorio = $usuarioModel->getInactivityNoticeSince($user['id'], ACCION_RECORDATORIO, $ultimoLogueo);
    $fechaAdvertencia = $usuarioModel->getInactivityNoticeSince($user['id'], ACCION_ADVERTENCIA, $ultimoLogueo);

    $accion = $user['status'];

    // Nunca eliminar sin una advertencia previa con margen suficiente
    if ($accion === 'delete') {
        $diasDesdeAdvertencia = $fechaAdvertencia
            ? (int) floor((time() - strtotime($fechaAdvertencia)) / 86400)
            : null;

        if ($diasDesdeAdvertencia === null || $diasDesdeAdvertencia < DIAS_MINIMOS_TRAS_ADVERTENCIA) {
            if ($fechaAdvertencia) {
                echo "Aplazando eliminación de {$etiqueta}: advertido hace {$diasDesdeAdvertencia} días\n";
                continue;
            }
            echo "Eliminación de {$etiqueta} aplazada: nunca fue advertido\n";
            $accion = 'warning';
        }
    }

    switch ($accion) {
        case 'delete':
            echo "Eliminando usuario inactivo: {$etiqueta}\n";
            if ($simular) {
                echo "  (simulación) se eliminaría\n";
                break;
            }

            try {
                $usuarioModel->delete($user['id']);
                // El usuario ya no existe: registrar con id NULL y el nombre fijado
                Database::getInstance()->insert('movimientos_pagina', [
                    'id_usuario' => null,
                    'nombre_usuario' => $user['nombre_usuario'],
                    'accion' => 'ha sido eliminado por inactividad',
                    'ip' => null,
                    'fecha' => date('Y-m-d H:i:s')
                ]);
                $usuariosEliminados++;
                echo "  ✓ Usuario eliminado\n";
            } catch (Exception $e) {
                echo "  ✗ Error al eliminar: {$e->getMessage()}\n";
            }
            break;

        case 'warning':
            if ($fechaAdvertencia) {
                echo "Advertencia ya enviada a {$etiqueta} el {$fechaAdvertencia}, se omite\n";
                break;
            }

            echo "Enviando advertencia a: {$etiqueta}\n";
            if ($simular) {
                echo "  (simulación) se enviaría\n";
                break;
            }

            if (enviarAdvertencia($user, $diasInactivo, $diasRestantes)) {
                logAction($user['id'], ACCION_ADVERTENCIA);
                $avisosEnviados++;
                echo "  ✓ Correo enviado\n";
            } else {
                echo "  ✗ Error al enviar correo (se reintentará en la próxima ejecución)\n";
            }
            break;

        case 'reminder':
            if ($fechaRecordatorio) {
                echo "Recordatorio ya enviado a {$etiqueta} el {$fechaRecordatorio}, se omite\n";
                break;
            }

            echo "Enviando recordatorio a: {$etiqueta}\n";
            if ($simular) {
                echo "  (simulación) se enviaría\n";
                break;
            }

            if (enviarRecordatorio($user, $diasInactivo)) {
                logAction($user['id'], ACCION_RECORDATORIO);
                $avisosEnviados++;
                echo "  ✓ Correo enviado\n";
            } else {
                echo "  ✗ Error al enviar correo (se reintentará en la próxima ejecución)\n";
            }
            break;
    }
}

echo "Usuarios inactivos revisados: " . count($inactiveUsers) . "\n\n";

// ============================================
// 1b. Resumen mensual por correo (del mes anterior)
// ============================================
// Solo a quien lo activó. El envío se registra en el log de actividad, que es
// lo que se consulta para no mandarlo dos veces si el cron se repite. A quien
// no tuvo ingresos ni gastos ese mes no se le envía.

$mesResumen = ResumenMensual::mesAnterior();
$accionResumen = "ha recibido el resumen mensual de {$mesResumen}";
echo "Enviando resúmenes de {$mesResumen}...\n";

$resumenModel = new ResumenMensual();
$resumenesEnviados = 0;

try {
    $destinatarios = $resumenModel->usuariosConCorreo();
} catch (Exception $e) {
    // Sin la migración 004 aplicada no existe la columna resumen_mensual
    echo "  ✗ No se pudo consultar quién quiere el resumen: {$e->getMessage()}\n";
    $destinatarios = [];
}

foreach ($destinatarios as $user) {
    $etiqueta = "{$user['nombre_usuario']} <{$user['correo_electronico']}>";

    $yaEnviado = Database::getInstance()->fetchColumn(
        "SELECT COUNT(*) FROM movimientos_pagina WHERE id_usuario = :id AND accion = :accion",
        ['id' => $user['id'], 'accion' => $accionResumen]
    );
    if ($yaEnviado) {
        echo "Resumen ya enviado a {$etiqueta}, se omite\n";
        continue;
    }

    try {
        $resumen = $resumenModel->generar($user['id'], $mesResumen);
    } catch (Exception $e) {
        echo "  ✗ Error al preparar el resumen de {$etiqueta}: {$e->getMessage()}\n";
        continue;
    }

    if ($resumen['num_movimientos'] === 0) {
        echo "Sin ingresos ni gastos en {$mesResumen}: no se envía a {$etiqueta}\n";
        continue;
    }

    echo "Enviando resumen a: {$etiqueta}\n";
    if ($simular) {
        echo "  (simulación) se enviaría\n";
        continue;
    }

    [$asunto, $cuerpo] = ResumenMensual::correo($resumen, $user['nombre_usuario']);
    if (sendEmail($user['correo_electronico'], $asunto, $cuerpo)) {
        logAction($user['id'], $accionResumen);
        $resumenesEnviados++;
        echo "  ✓ Correo enviado\n";
    } else {
        echo "  ✗ Error al enviar correo\n";
    }
}

echo "Resúmenes enviados: {$resumenesEnviados}\n\n";

if ($simular) {
    echo "[" . date('Y-m-d H:i:s') . "] Simulación terminada (no se ha limpiado nada)\n";
    exit(0);
}

// ============================================
// 2. Limpiar sesiones expiradas
// ============================================

echo "Limpiando sesiones expiradas...\n";

$sesionModel = new Sesion();
$deletedSessions = $sesionModel->deleteExpired();

echo "Sesiones eliminadas: {$deletedSessions}\n\n";

// ============================================
// 3. Limpiar códigos 2FA expirados
// ============================================

echo "Limpiando códigos 2FA expirados...\n";

$codigo2FAModel = new Codigo2FA();
$deleted2FA = $codigo2FAModel->deleteExpired();

echo "Códigos 2FA eliminados: {$deleted2FA}\n\n";

// ============================================
// 4. Limpiar tokens de recuperación expirados
// ============================================

echo "Limpiando tokens de recuperación expirados...\n";

$tokenRecuperacionModel = new TokenRecuperacion();
$deletedTokens = $tokenRecuperacionModel->deleteExpired();

echo "Tokens eliminados: {$deletedTokens}\n\n";

// ============================================
// Resumen final
// ============================================

echo "[" . date('Y-m-d H:i:s') . "] Tareas completadas exitosamente\n";
echo "================================================\n";
echo "Resumen:\n";
echo "  - Usuarios inactivos revisados: " . count($inactiveUsers) . "\n";
echo "  - Avisos enviados: {$avisosEnviados}\n";
echo "  - Usuarios eliminados: {$usuariosEliminados}\n";
echo "  - Resúmenes mensuales enviados: {$resumenesEnviados}\n";
echo "  - Sesiones limpiadas: {$deletedSessions}\n";
echo "  - Códigos 2FA limpiados: {$deleted2FA}\n";
echo "  - Tokens limpiados: {$deletedTokens}\n";
echo "================================================\n";
