<?php

namespace Controllers;

use Models\Usuario;
use Models\Sesion;
use Models\Codigo2FA;
use Models\TokenRecuperacion;

class AuthController
{
    // Fallos de contraseña permitidos por usuario e IP antes de bloquear un rato
    private const MAX_FALLOS_LOGIN = 10;
    private const BLOQUEO_LOGIN = 900; // 15 minutos
    // Enlaces de recuperación de contraseña por correo y hora
    private const MAX_SOLICITUDES_RESET = 3;
    private const VENTANA_SOLICITUDES_RESET = 3600;
    // Fallos permitidos por cada código 2FA; al llegar se anula el código
    private const MAX_FALLOS_2FA = 5;

    private $usuarioModel;
    private $sesionModel;
    private $codigo2FAModel;
    private $tokenRecuperacionModel;

    public function __construct()
    {
        $this->usuarioModel = new Usuario();
        $this->sesionModel = new Sesion();
        $this->codigo2FAModel = new Codigo2FA();
        $this->tokenRecuperacionModel = new TokenRecuperacion();
    }

    /**
     * Registro de nuevo usuario
     */
    public function register()
    {
        try {
            $data = json_decode(file_get_contents('php://input'), true);

            // Validaciones
            if (empty($data['nombre_usuario']) || empty($data['correo_electronico']) || empty($data['contrasena'])) {
                jsonError("Todos los campos son obligatorios", 400);
            }

            // Validar formato de correo
            if (!isValidEmail($data['correo_electronico'])) {
                jsonError("El correo electrónico no es válido", 400);
            }

            // Validar contraseña
            $passwordErrors = validatePassword($data['contrasena']);
            if (!empty($passwordErrors)) {
                jsonError("La contraseña no cumple los requisitos", 400, $passwordErrors);
            }

            // Validar longitud de campos
            if (strlen($data['nombre_usuario']) > 50) {
                jsonError("El nombre de usuario no puede tener más de 50 caracteres", 400);
            }

            if (strlen($data['correo_electronico']) > 200) {
                jsonError("El correo electrónico no puede tener más de 200 caracteres", 400);
            }

            // Crear usuario
            $userId = $this->usuarioModel->create([
                'nombre_usuario' => sanitize($data['nombre_usuario']),
                'correo_electronico' => sanitize($data['correo_electronico']),
                'contrasena' => $data['contrasena'],
                'rol' => 'usuario'
            ]);

            // Crear sesión automáticamente
            $token = $this->sesionModel->create($userId);

            // Actualizar último logueo
            $this->usuarioModel->updateLastLogin($userId);

            // Obtener datos del usuario
            $user = $this->usuarioModel->findById($userId);

            // Registrar acción
            logAction($userId, 'se ha registrado en la aplicación');

            jsonSuccess("Usuario registrado exitosamente", [
                'token' => $token,
                'user' => [
                    'id' => $user['id'],
                    'nombre_usuario' => $user['nombre_usuario'],
                    'correo_electronico' => $user['correo_electronico'],
                    'rol' => $user['rol'],
                    'foto_perfil' => $user['foto_perfil']
                ]
            ], 201);

        } catch (\Exception $e) {
            jsonError($e->getMessage(), 400);
        }
    }

    /**
     * Inicio de sesión
     */
    public function login()
    {
        try {
            $data = json_decode(file_get_contents('php://input'), true);

            if (empty($data['nombre_usuario']) || empty($data['contrasena'])) {
                jsonError("Usuario o contraseña incorrectos", 401);
            }

            // Límite de intentos por usuario e IP, contra ataques de fuerza bruta
            $claveIntentos = 'login:' . getClientIP() . ':' . mb_strtolower(trim($data['nombre_usuario']));
            $espera = tooManyAttempts($claveIntentos, self::MAX_FALLOS_LOGIN);
            if ($espera) {
                jsonError("Demasiados intentos fallidos. Inténtalo de nuevo en " . ceil($espera / 60) . " minutos", 429);
            }

            // Verificar credenciales
            $user = $this->usuarioModel->verifyCredentials(
                $data['nombre_usuario'],
                $data['contrasena']
            );

            if (!$user) {
                registerFailedAttempt($claveIntentos, self::BLOQUEO_LOGIN);
                jsonError("Usuario o contraseña incorrectos", 401);
            }

            clearFailedAttempts($claveIntentos);

            // Verificar si tiene 2FA activado
            if ($user['autenticacion_2fa']) {
                // Generar código 2FA (sustituye al anterior, con sus intentos a cero)
                $codigo = $this->codigo2FAModel->generate($user['id']);
                clearFailedAttempts('2fa:' . $user['id']);

                // Enviar correo con el código
                $subject = "Tu código de verificación de Gestión de Gastos";
                $minutos = (int) round(TFA_CODE_EXPIRY / 60);
                $body = plantillaCorreo([
                    'titulo' => 'Código de verificación',
                    'preencabezado' => "Usa el código de este correo para terminar de iniciar sesión. Caduca en {$minutos} minutos.",
                    'contenido' => "<p style='margin:0 0 20px'>Usa este código para terminar de iniciar sesión:</p>"
                        . "<p style='margin:0;text-align:center'><span style='display:inline-block;padding:14px 24px;"
                        . "background:#f5f7ff;border:1px solid #c7d2fe;border-radius:10px;font-family:\"Courier New\",monospace;"
                        . "font-size:32px;font-weight:bold;letter-spacing:8px;color:#3730a3'>"
                        . htmlspecialchars((string) $codigo, ENT_QUOTES, 'UTF-8') . "</span></p>"
                        . "<p style='margin:20px 0 0;text-align:center;color:#6b7280;font-size:13px'>Caduca en {$minutos} minutos.</p>",
                    'aviso' => [
                        'tipo' => 'info',
                        'texto' => 'Si no has intentado iniciar sesión, ignora este correo y cambia tu contraseña: '
                            . 'alguien podría conocerla.',
                    ],
                    'pie' => 'Nunca te pediremos este código por teléfono ni por correo.',
                ]);

                sendEmail($user['correo_electronico'], $subject, $body);

                jsonSuccess("Se ha enviado un código de verificación a tu correo", [
                    'requires_2fa' => true,
                    'user_id' => $user['id']
                ]);
            } else {
                // Crear sesión directamente
                $token = $this->sesionModel->create($user['id']);

                // Actualizar último logueo
                $this->usuarioModel->updateLastLogin($user['id']);

                // Registrar acción
                logAction($user['id'], 'ha iniciado sesión');

                jsonSuccess("Inicio de sesión exitoso", [
                    'token' => $token,
                    'user' => [
                        'id' => $user['id'],
                        'nombre_usuario' => $user['nombre_usuario'],
                        'correo_electronico' => $user['correo_electronico'],
                        'rol' => $user['rol'],
                        'foto_perfil' => $user['foto_perfil'],
                        'autenticacion_2fa' => (int)$user['autenticacion_2fa']
                    ]
                ]);
            }

        } catch (\Exception $e) {
            jsonError($e->getMessage(), 400);
        }
    }

    /**
     * Verificación de código 2FA
     */
    public function verify2FA()
    {
        try {
            $data = json_decode(file_get_contents('php://input'), true);

            if (empty($data['user_id']) || empty($data['codigo'])) {
                jsonError("Datos incompletos", 400);
            }

            // Validar código. Un código de 6 cifras se podría adivinar probando
            // en bucle, así que tras MAX_FALLOS_2FA fallos se anula y hay que
            // volver a iniciar sesión para recibir otro.
            $claveIntentos = '2fa:' . (int) $data['user_id'];
            if (!$this->codigo2FAModel->validate($data['user_id'], $data['codigo'])) {
                if (registerFailedAttempt($claveIntentos, TFA_CODE_EXPIRY) >= self::MAX_FALLOS_2FA) {
                    $this->codigo2FAModel->invalidate($data['user_id']);
                    clearFailedAttempts($claveIntentos);
                    jsonError("Demasiados intentos fallidos. Vuelve a iniciar sesión para recibir un código nuevo", 401);
                }
                jsonError("Código incorrecto o expirado", 401);
            }
            clearFailedAttempts($claveIntentos);

            // Obtener usuario
            $user = $this->usuarioModel->findById($data['user_id']);

            // Crear sesión
            $token = $this->sesionModel->create($user['id']);

            // Actualizar último logueo
            $this->usuarioModel->updateLastLogin($user['id']);

            // Registrar acción
            logAction($user['id'], 'ha iniciado sesión con verificación en 2 pasos');

            jsonSuccess("Verificación exitosa", [
                'token' => $token,
                'user' => [
                    'id' => $user['id'],
                    'nombre_usuario' => $user['nombre_usuario'],
                    'correo_electronico' => $user['correo_electronico'],
                    'rol' => $user['rol'],
                    'foto_perfil' => $user['foto_perfil'],
                    'autenticacion_2fa' => (int)$user['autenticacion_2fa']
                ]
            ]);

        } catch (\Exception $e) {
            jsonError($e->getMessage(), 400);
        }
    }

    /**
     * Cierre de sesión
     */
    public function logout()
    {
        try {
            $headers = getallheaders();
            $token = $headers['Authorization'] ?? '';
            $token = str_replace('Bearer ', '', $token);

            if (empty($token)) {
                jsonError("Token no proporcionado", 401);
            }

            // Validar sesión
            $session = $this->sesionModel->validate($token);

            if (!$session) {
                jsonError("Sesión inválida", 401);
            }

            // Eliminar sesión
            $this->sesionModel->delete($token);

            // Registrar acción
            logAction($session['id_usuario'], 'ha cerrado sesión');

            jsonSuccess("Sesión cerrada exitosamente");

        } catch (\Exception $e) {
            jsonError($e->getMessage(), 400);
        }
    }

    /**
     * Solicitud de recuperación de contraseña
     */
    public function requestPasswordReset()
    {
        try {
            $data = json_decode(file_get_contents('php://input'), true);

            if (empty($data['correo_electronico']) || !is_string($data['correo_electronico'])) {
                jsonError("El correo electrónico es obligatorio", 400);
            }

            // Límite por correo, exista o no la cuenta (así no revela nada):
            // evita que alguien llene de correos de recuperación el buzón de
            // otro usuario o agote la cuota del SMTP
            $claveIntentos = 'reset:' . mb_strtolower(trim($data['correo_electronico']));
            $espera = tooManyAttempts($claveIntentos, self::MAX_SOLICITUDES_RESET);
            if ($espera) {
                jsonError("Has pedido demasiados enlaces de recuperación. Inténtalo de nuevo en " . ceil($espera / 60) . " minutos", 429);
            }
            registerFailedAttempt($claveIntentos, self::VENTANA_SOLICITUDES_RESET);

            // Buscar usuario por correo
            $user = $this->usuarioModel->findByEmail($data['correo_electronico']);

            // Por seguridad, siempre responder lo mismo exista o no el usuario
            if ($user) {
                // Generar token de recuperación
                $token = $this->tokenRecuperacionModel->generate($user['id']);

                // Construir URL de recuperación
                $resetUrl = BASE_URL . "/reset-password?token=" . $token;

                // Enviar correo
                $subject = "Restablece tu contraseña de Gestión de Gastos";
                $horas = max(1, (int) round(PASSWORD_RESET_TOKEN_EXPIRY / 3600));
                $plazo = $horas === 1 ? '1 hora' : "{$horas} horas";
                $urlHtml = htmlspecialchars($resetUrl, ENT_QUOTES, 'UTF-8');
                $body = plantillaCorreo([
                    'titulo' => 'Restablece tu contraseña',
                    'preencabezado' => "Has pedido cambiar tu contraseña. El enlace caduca en {$plazo}.",
                    'contenido' => "<p style='margin:0 0 12px'>Hola <strong>" . htmlspecialchars($user['nombre_usuario'], ENT_QUOTES, 'UTF-8') . "</strong>,</p>"
                        . "<p style='margin:0'>Hemos recibido una solicitud para restablecer la contraseña de tu cuenta. "
                        . "Pulsa el botón para elegir una nueva. El enlace caduca en <strong>{$plazo}</strong> y solo se puede usar una vez.</p>",
                    'boton' => ['texto' => 'Elegir nueva contraseña', 'url' => $resetUrl],
                    'aviso' => [
                        'tipo' => 'info',
                        'texto' => 'Si no lo has pedido tú, ignora este correo: tu contraseña no cambiará.',
                    ],
                    'pie' => "Si el botón no funciona, copia este enlace en el navegador:<br>"
                        . "<a href='{$urlHtml}' style='color:#5568d3;word-break:break-all'>{$urlHtml}</a>",
                ]);

                sendEmail($user['correo_electronico'], $subject, $body);

                // Registrar acción
                logAction($user['id'], 'ha solicitado recuperación de contraseña');
            }

            jsonSuccess("Si el correo existe, recibirás un enlace de recuperación");

        } catch (\Exception $e) {
            jsonError($e->getMessage(), 400);
        }
    }

    /**
     * Restablecimiento de contraseña
     */
    public function resetPassword()
    {
        try {
            $data = json_decode(file_get_contents('php://input'), true);

            if (empty($data['token']) || empty($data['nueva_contrasena'])) {
                jsonError("Datos incompletos", 400);
            }

            // Validar contraseña
            $passwordErrors = validatePassword($data['nueva_contrasena']);
            if (!empty($passwordErrors)) {
                jsonError("La contraseña no cumple los requisitos", 400, $passwordErrors);
            }

            // Validar token
            $tokenData = $this->tokenRecuperacionModel->validate($data['token']);

            if (!$tokenData) {
                jsonError("Token inválido o expirado", 401);
            }

            // Actualizar contraseña
            $this->usuarioModel->update($tokenData['id_usuario'], [
                'contrasena' => $data['nueva_contrasena']
            ]);

            // Marcar token como usado
            $this->tokenRecuperacionModel->markAsUsed($data['token']);

            // Cerrar todas las sesiones del usuario por seguridad
            $this->sesionModel->deleteAllByUser($tokenData['id_usuario']);

            // Registrar acción
            logAction($tokenData['id_usuario'], 'ha restablecido su contraseña');

            jsonSuccess("Contraseña actualizada exitosamente");

        } catch (\Exception $e) {
            jsonError($e->getMessage(), 400);
        }
    }

    /**
     * Validar sesión actual
     */
    public function validateSession()
    {
        try {
            $headers = getallheaders();
            $token = $headers['Authorization'] ?? '';
            $token = str_replace('Bearer ', '', $token);

            if (empty($token)) {
                jsonError("Token no proporcionado", 401);
            }

            // Validar sesión
            $session = $this->sesionModel->validate($token);

            if (!$session) {
                jsonError("Sesión inválida o expirada", 401);
            }

            // Renovar sesión
            $this->sesionModel->renew($token);

            jsonSuccess("Sesión válida", [
                'user' => [
                    'id' => $session['id'],
                    'nombre_usuario' => $session['nombre_usuario'],
                    'correo_electronico' => $session['correo_electronico'],
                    'rol' => $session['rol'],
                    'foto_perfil' => $session['foto_perfil'],
                    'autenticacion_2fa' => (int)$session['autenticacion_2fa']
                ]
            ]);

        } catch (\Exception $e) {
            jsonError($e->getMessage(), 401);
        }
    }
}