<?php

/**
 * Funciones auxiliares globales
 */

/**
 * Sanitiza una cadena de texto
 * Elimina etiquetas HTML pero NO convierte comillas a entidades,
 * ya que React escapa automáticamente el contenido al renderizarlo
 */
function sanitize($data)
{
    return trim(strip_tags($data));
}

/**
 * Valida un correo electrónico
 */
function isValidEmail($email)
{
    return filter_var($email, FILTER_VALIDATE_EMAIL) !== false;
}

/**
 * Genera un hash seguro de contraseña usando bcrypt
 */
function hashPassword($password)
{
    return password_hash($password, PASSWORD_BCRYPT, ['cost' => BCRYPT_COST]);
}

/**
 * Verifica una contraseña contra un hash
 */
function verifyPassword($password, $hash)
{
    return password_verify($password, $hash);
}

/**
 * Genera un token seguro aleatorio
 */
function generateToken($length = 32)
{
    return bin2hex(random_bytes($length));
}

/**
 * Genera un código numérico aleatorio
 */
function generateNumericCode($length = 6)
{
    $code = '';
    for ($i = 0; $i < $length; $i++) {
        $code .= random_int(0, 9);
    }
    return $code;
}

/**
 * Obtiene la IP del cliente
 *
 * Desde el navegador las peticiones llegan a través del nginx del frontend,
 * que pone la IP real en X-Real-IP. Solo se confía en esa cabecera si la
 * petición viene de ese contenedor: el backend también está publicado (puerto
 * 8082) y cualquiera que lo llame directamente podría inventarse la cabecera.
 */
function getClientIP()
{
    static $proxyIp = null;
    if ($proxyIp === null) {
        $resuelto = gethostbyname('frontend');
        $proxyIp = $resuelto !== 'frontend' ? $resuelto : '';
    }

    $remote = $_SERVER['REMOTE_ADDR'] ?? '';
    $realIp = $_SERVER['HTTP_X_REAL_IP'] ?? '';

    if ($remote !== '' && $remote === $proxyIp && filter_var($realIp, FILTER_VALIDATE_IP)) {
        return $realIp;
    }

    return filter_var($remote, FILTER_VALIDATE_IP) ? $remote : '0.0.0.0';
}

/**
 * Límite de intentos fallidos (login, código 2FA) sin tocar la BD: cada clave
 * guarda su contador en un archivo temporal del contenedor. Si el contenedor
 * se reinicia los contadores vuelven a cero, lo que aquí es aceptable.
 */
function rateLimitFile($clave)
{
    $dir = sys_get_temp_dir() . '/gastos_intentos';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    return $dir . '/' . sha1($clave);
}

/**
 * Lee el estado de una clave: ['intentos' => n, 'hasta' => timestamp]
 */
function rateLimitRead($clave)
{
    $datos = @json_decode((string) @file_get_contents(rateLimitFile($clave)), true);
    if (!is_array($datos) || ($datos['hasta'] ?? 0) < time()) {
        return ['intentos' => 0, 'hasta' => 0];
    }
    return $datos;
}

/**
 * Segundos que quedan de bloqueo si la clave ya alcanzó $maximo fallos, o 0
 */
function tooManyAttempts($clave, $maximo)
{
    $datos = rateLimitRead($clave);
    return $datos['intentos'] >= $maximo ? max(1, $datos['hasta'] - time()) : 0;
}

/**
 * Suma un fallo a la clave; la ventana de $segundos empieza con el primer fallo.
 * Devuelve el número de fallos acumulados.
 */
function registerFailedAttempt($clave, $segundos)
{
    $datos = rateLimitRead($clave);
    if ($datos['intentos'] === 0) {
        $datos['hasta'] = time() + $segundos;
    }
    $datos['intentos']++;
    @file_put_contents(rateLimitFile($clave), json_encode($datos), LOCK_EX);
    return $datos['intentos'];
}

/**
 * Borra los fallos de una clave (tras un acierto)
 */
function clearFailedAttempts($clave)
{
    @unlink(rateLimitFile($clave));
}

/**
 * Obtiene el User Agent del cliente
 */
function getUserAgent()
{
    return $_SERVER['HTTP_USER_AGENT'] ?? 'Unknown';
}

/**
 * Devuelve una respuesta JSON
 */
function jsonResponse($data, $statusCode = 200)
{
    // Limpiar cualquier output previo (warnings, notices, etc.) que pueda haber ensuciado el buffer
    if (ob_get_length()) {
        ob_clean();
    }
    http_response_code($statusCode);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

/**
 * Devuelve un error JSON
 */
function jsonError($message, $statusCode = 400, $errors = [])
{
    jsonResponse([
        'success' => false,
        'message' => $message,
        'errors' => $errors
    ], $statusCode);
}

/**
 * Devuelve éxito JSON
 */
function jsonSuccess($message, $data = [], $statusCode = 200)
{
    jsonResponse([
        'success' => true,
        'message' => $message,
        'data' => $data
    ], $statusCode);
}

/**
 * Valida que un archivo sea del tipo permitido
 */
function isValidFileType($mimeType, $extension)
{
    return in_array($mimeType, ALLOWED_FILE_TYPES) &&
        in_array(strtolower($extension), ALLOWED_FILE_EXTENSIONS);
}

/**
 * Valida el tamaño del archivo
 */
function isValidFileSize($size)
{
    return $size <= MAX_FILE_SIZE;
}

/**
 * Convierte un valor de php.ini como "256M" a bytes
 */
function iniSizeToBytes($value)
{
    $value = trim($value);
    $number = (int) $value;
    switch (strtoupper(substr($value, -1))) {
        case 'G':
            return $number * 1024 * 1024 * 1024;
        case 'M':
            return $number * 1024 * 1024;
        case 'K':
            return $number * 1024;
        default:
            return $number;
    }
}

/**
 * Tamaño máximo de subida en MB (el menor entre upload_max_filesize y post_max_size)
 */
function getMaxUploadMB()
{
    $bytes = min(
        iniSizeToBytes(ini_get('upload_max_filesize')),
        iniSizeToBytes(ini_get('post_max_size'))
    );
    return (int) floor($bytes / 1024 / 1024);
}

/**
 * Comprueba la subida de un archivo de importación y devuelve un mensaje
 * de error legible, o null si el archivo llegó bien.
 */
function getUploadError($field = 'file')
{
    // Si la petición supera post_max_size, PHP descarta $_FILES por completo
    if (!isset($_FILES[$field])) {
        $contentLength = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
        if ($contentLength > iniSizeToBytes(ini_get('post_max_size'))) {
            return "El archivo es demasiado grande (máximo " . getMaxUploadMB() . " MB)";
        }
        return "No se ha recibido ningún archivo";
    }

    switch ($_FILES[$field]['error']) {
        case UPLOAD_ERR_OK:
            return null;
        case UPLOAD_ERR_INI_SIZE:
        case UPLOAD_ERR_FORM_SIZE:
            return "El archivo es demasiado grande (máximo " . getMaxUploadMB() . " MB)";
        case UPLOAD_ERR_PARTIAL:
            return "El archivo se subió de forma incompleta, inténtalo de nuevo";
        case UPLOAD_ERR_NO_FILE:
            return "No se ha recibido ningún archivo";
        default:
            return "Error al subir el archivo";
    }
}

/**
 * Extensión que corresponde a un tipo MIME permitido para adjuntos, o null.
 *
 * La extensión con la que se guarda un archivo sale SIEMPRE de aquí, a partir
 * del tipo detectado en su contenido, y nunca del nombre que manda el usuario:
 * un "foto.php" con cabecera de imagen pasa la comprobación del tipo, y si se
 * guardara como .php Apache lo ejecutaría al pedirlo por /uploads.
 */
function extensionForMime($mimeType)
{
    $extensiones = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/gif' => 'gif',
        'image/webp' => 'webp',
        'application/pdf' => 'pdf',
    ];
    return $extensiones[$mimeType] ?? null;
}

/**
 * Tipo MIME real de un archivo según su contenido (no según su nombre)
 */
function detectMimeType($path)
{
    $finfo = finfo_open(FILEINFO_MIME_TYPE);
    $mimeType = finfo_file($finfo, $path);
    finfo_close($finfo);
    return $mimeType;
}

/**
 * Genera un nombre de archivo único con la extensión del tipo MIME indicado
 */
function generateUniqueFilename($mimeType)
{
    return uniqid('file_', true) . '.' . extensionForMime($mimeType);
}

/**
 * Formatea una cantidad de dinero
 */
function formatMoney($amount, $currency = 'EUR')
{
    return number_format($amount, 2, ',', '.') . ' ' . $currency;
}

/**
 * Formatea una fecha
 */
function formatDate($date, $format = 'Y-m-d H:i:s')
{
    if (empty($date))
        return '';

    try {
        // Si la fecha ya está en formato correcto de la BD
        $datetime = new DateTime($date);
        // Asegurar que se interpreta en la zona horaria configurada
        $datetime->setTimezone(new DateTimeZone('Europe/Madrid'));

        return $datetime->format($format);
    } catch (Exception $e) {
        return $date; // Devolver original si hay error
    }
}

/**
 * Valida una contraseña
 */
function validatePassword($password)
{
    $errors = [];

    if (strlen($password) < PASSWORD_MIN_LENGTH) {
        $errors[] = "La contraseña debe tener al menos " . PASSWORD_MIN_LENGTH . " caracteres";
    }

    if (!preg_match('/[A-Z]/', $password)) {
        $errors[] = "La contraseña debe contener al menos una letra mayúscula";
    }

    if (!preg_match('/[a-z]/', $password)) {
        $errors[] = "La contraseña debe contener al menos una letra minúscula";
    }

    if (!preg_match('/[0-9]/', $password)) {
        $errors[] = "La contraseña debe contener al menos un número";
    }

    return $errors;
}

/**
 * Registra una acción en el historial de movimientos de página
 */
function logAction($idUsuario, $accion)
{
    try {
        $db = \Core\Database::getInstance();
        $ip = getClientIP();
        $fecha = date('Y-m-d H:i:s'); // Usar la zona horaria de PHP (Europe/Madrid)

        // Obtener el nombre de usuario actual para dejarlo fijado en el log
        $usuario = $db->fetchOne("SELECT nombre_usuario FROM usuarios WHERE id = :id", ['id' => $idUsuario]);
        $nombreUsuario = $usuario['nombre_usuario'] ?? 'Usuario desconocido';

        $db->insert('movimientos_pagina', [
            'id_usuario' => $idUsuario,
            'nombre_usuario' => $nombreUsuario,
            'accion' => $accion,
            'ip' => $ip,
            'fecha' => $fecha
        ]);
        return true;
    } catch (Exception $e) {
        error_log("Error en logAction: " . $e->getMessage());
        return false;
    }
}

/**
 * Envía un email usando SMTP
 */
/**
 * Diseño común de los correos, con los colores de la web (primario #5568d3,
 * secundario #9333ea). Solo tablas y estilos en línea: es lo único que
 * respetan Gmail, Outlook y el resto de clientes de correo.
 *
 * $opciones:
 *   titulo      Título grande (texto plano; se escapa aquí)
 *   preencabezado  Texto que muestran algunos clientes junto al asunto (opcional)
 *   contenido   HTML del cuerpo (quien llama escapa los datos que inserta)
 *   aviso       ['tipo' => 'info'|'peligro', 'texto' => HTML] recuadro destacado (opcional)
 *   boton       ['texto' => ..., 'url' => ...] (opcional)
 *   pie         Texto pequeño final, en HTML (opcional)
 */
function plantillaCorreo(array $opciones)
{
    $e = fn($t) => htmlspecialchars((string) $t, ENT_QUOTES, 'UTF-8');

    $aviso = '';
    if (!empty($opciones['aviso'])) {
        $peligro = ($opciones['aviso']['tipo'] ?? 'info') === 'peligro';
        $fondo = $peligro ? '#fef2f2' : '#f5f7ff';
        $borde = $peligro ? '#dc2626' : '#5568d3';
        $color = $peligro ? '#991b1b' : '#3730a3';
        $aviso = "<table role='presentation' width='100%' cellpadding='0' cellspacing='0' style='margin:20px 0'><tr>"
            . "<td style='background:{$fondo};border-left:4px solid {$borde};border-radius:6px;padding:14px 16px;"
            . "font-size:14px;line-height:1.5;color:{$color}'>{$opciones['aviso']['texto']}</td></tr></table>";
    }

    $boton = '';
    if (!empty($opciones['boton'])) {
        $boton = "<table role='presentation' cellpadding='0' cellspacing='0' style='margin:28px auto 8px'><tr>"
            . "<td align='center' bgcolor='#5568d3' style='border-radius:8px'>"
            . "<a href='{$e($opciones['boton']['url'])}' target='_blank' style='display:inline-block;padding:13px 28px;"
            . "font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;"
            . "border-radius:8px'>{$e($opciones['boton']['texto'])}</a></td></tr></table>";
    }

    $pie = !empty($opciones['pie'])
        ? "<p style='margin:0 0 8px'>{$opciones['pie']}</p>"
        : '';
    $preencabezado = !empty($opciones['preencabezado'])
        ? "<div style='display:none;max-height:0;overflow:hidden;opacity:0'>{$e($opciones['preencabezado'])}</div>"
        : '';

    return "<!DOCTYPE html><html lang='es'><head><meta charset='UTF-8'>"
        . "<meta name='viewport' content='width=device-width,initial-scale=1'>"
        . "<meta name='color-scheme' content='light'><title>{$e($opciones['titulo'])}</title></head>"
        . "<body style='margin:0;padding:0;background:#f3f4f6'>{$preencabezado}"
        . "<table role='presentation' width='100%' cellpadding='0' cellspacing='0' style='background:#f3f4f6'><tr>"
        . "<td align='center' style='padding:32px 12px'>"
        . "<table role='presentation' width='100%' cellpadding='0' cellspacing='0' style='max-width:560px;"
        . "font-family:Arial,Helvetica,sans-serif;color:#111827'>"
        // Cabecera con el degradado del logo (color sólido para los clientes sin degradados)
        . "<tr><td bgcolor='#5568d3' style='background:#5568d3;background-image:linear-gradient(135deg,#5568d3,#9333ea);"
        . "border-radius:12px 12px 0 0;padding:22px 28px'>"
        . "<table role='presentation' cellpadding='0' cellspacing='0'><tr>"
        . "<td style='width:36px;height:36px;background:rgba(255,255,255,0.2);border-radius:8px;text-align:center;"
        . "vertical-align:middle;font-size:20px;font-weight:bold;color:#ffffff'>G</td>"
        . "<td style='padding-left:12px;font-size:18px;font-weight:bold;color:#ffffff'>Gestión de Gastos</td>"
        . "</tr></table></td></tr>"
        // Cuerpo
        . "<tr><td style='background:#ffffff;padding:32px 28px 28px;border-radius:0 0 12px 12px;"
        . "box-shadow:0 1px 3px rgba(0,0,0,0.08)'>"
        . "<h1 style='margin:0 0 16px;font-size:22px;line-height:1.3;color:#111827'>{$e($opciones['titulo'])}</h1>"
        . "<div style='font-size:15px;line-height:1.6;color:#374151'>{$opciones['contenido']}</div>"
        . $aviso . $boton
        . "</td></tr>"
        // Pie
        . "<tr><td style='padding:20px 28px;text-align:center;font-size:12px;line-height:1.5;color:#6b7280'>"
        . $pie
        . "<p style='margin:0'>Gestión de Gastos · <a href='{$e(BASE_URL)}' style='color:#5568d3;text-decoration:none'>"
        . $e(preg_replace('#^https?://#', '', BASE_URL)) . "</a></p>"
        . "</td></tr></table></td></tr></table></body></html>";
}

function sendEmail($to, $subject, $body, $isHtml = true)
{
    require_once BASE_PATH . '/vendor/phpmailer/phpmailer/src/PHPMailer.php';
    require_once BASE_PATH . '/vendor/phpmailer/phpmailer/src/SMTP.php';
    require_once BASE_PATH . '/vendor/phpmailer/phpmailer/src/Exception.php';

    $mail = new \PHPMailer\PHPMailer\PHPMailer(true);

    try {
        // Configuración del servidor
        $mail->isSMTP();
        $mail->Host = SMTP_HOST;
        $mail->SMTPAuth = true;
        $mail->Username = SMTP_USER;
        $mail->Password = SMTP_PASS;
        $mail->SMTPSecure = \PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS;
        $mail->Port = SMTP_PORT;
        $mail->CharSet = 'UTF-8';

        // Remitente y destinatario
        $mail->setFrom(SMTP_FROM, SMTP_FROM_NAME);
        $mail->addAddress($to);

        // Contenido
        $mail->isHTML($isHtml);
        $mail->Subject = $subject;
        $mail->Body = $body;

        if ($isHtml) {
            $mail->AltBody = strip_tags($body);
        }

        $mail->send();
        return true;
    } catch (Exception $e) {
        error_log("Error al enviar email a {$to}: " . $mail->ErrorInfo);
        return false;
    }
}