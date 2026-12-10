-- Base de datos: Gestión de Gastos
-- Versión corregida con todas las mejoras de seguridad

-- El cliente mysql que ejecuta este fichero usa latin1 por defecto: sin esto
-- los textos con tilde (p. ej. las categorías) se guardarían mal codificados
SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS gastos_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE gastos_db;

-- Tabla de Etiquetas (debe crearse primero por las FK)
CREATE TABLE IF NOT EXISTS etiquetas (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Insertar etiquetas por defecto
INSERT INTO etiquetas (nombre) VALUES 
    ('Efectivo'),
    ('Paysafecard'),
    ('Paypal'),
    ('Santander'),
    ('BBVA'),
    ('CaixaBank'),
    ('Caja 6000'),
    ('ING'),
    ('Otro');

-- Tabla de Categorías de movimientos (las gestiona el propietario; cualquiera
-- sirve para ingresos y gastos). Ver database/migrations/003_categorias.sql
CREATE TABLE IF NOT EXISTS categorias (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO categorias (nombre) VALUES
    ('Alimentación'),
    ('Restaurantes'),
    ('Transporte'),
    ('Hogar'),
    ('Suministros'),
    ('Salud'),
    ('Ocio'),
    ('Ropa'),
    ('Suscripciones'),
    ('Tecnología'),
    ('Educación'),
    ('Nómina'),
    ('Ventas'),
    ('Devoluciones'),
    ('Intereses'),
    ('Regalos'),
    ('Otros');

-- Tabla de Usuarios
CREATE TABLE IF NOT EXISTS usuarios (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre_usuario VARCHAR(50) NOT NULL UNIQUE,
    correo_electronico VARCHAR(200) NOT NULL UNIQUE,
    contrasena VARCHAR(255) NOT NULL, -- Almacenará hash bcrypt
    foto_perfil VARCHAR(255) DEFAULT NULL,
    autenticacion_2fa BOOLEAN DEFAULT FALSE,
    -- Recibir el resumen del mes anterior por correo el día 1 (migración 004)
    resumen_mensual BOOLEAN NOT NULL DEFAULT FALSE,
    rol ENUM('propietario', 'administrador', 'usuario', 'solicita') DEFAULT 'usuario',
    ultimo_logueo TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_nombre_usuario (nombre_usuario),
    INDEX idx_correo (correo_electronico),
    INDEX idx_rol (rol),
    INDEX idx_ultimo_logueo (ultimo_logueo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabla de códigos 2FA temporales
CREATE TABLE IF NOT EXISTS codigos_2fa (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    codigo VARCHAR(6) NOT NULL,
    expira_en TIMESTAMP NOT NULL,
    usado BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (id_usuario) REFERENCES usuarios(id) ON DELETE CASCADE,
    INDEX idx_usuario_codigo (id_usuario, codigo),
    INDEX idx_expiracion (expira_en)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabla de tokens de recuperación de contraseña
CREATE TABLE IF NOT EXISTS tokens_recuperacion (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    token VARCHAR(64) NOT NULL UNIQUE,
    expira_en TIMESTAMP NOT NULL,
    usado BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (id_usuario) REFERENCES usuarios(id) ON DELETE CASCADE,
    INDEX idx_token (token),
    INDEX idx_expiracion (expira_en)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabla de Cuentas
CREATE TABLE IF NOT EXISTS cuentas (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tipo ENUM('efectivo', 'bancaria') NOT NULL,
    nombre VARCHAR(100) NOT NULL,
    descripcion VARCHAR(500) DEFAULT NULL,
    balance DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    moneda VARCHAR(3) DEFAULT 'EUR',
    id_etiqueta INT DEFAULT NULL,
    color VARCHAR(7) DEFAULT '#808080', -- Color en formato hexadecimal
    meta DECIMAL(15, 2) DEFAULT NULL,
    id_usuario INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (id_usuario) REFERENCES usuarios(id) ON DELETE CASCADE,
    FOREIGN KEY (id_etiqueta) REFERENCES etiquetas(id) ON DELETE SET NULL,
    INDEX idx_usuario (id_usuario),
    INDEX idx_etiqueta (id_etiqueta),
    INDEX idx_tipo (tipo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabla de Movimientos
CREATE TABLE IF NOT EXISTS movimientos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tipo ENUM('ingreso') NOT NULL,
    id_cuenta INT NOT NULL,
    cantidad DECIMAL(15, 2) NOT NULL,
    notas VARCHAR(1000) DEFAULT NULL,
    -- Una categoría por ingreso/gasto (opcional). Los "mover dinero" no llevan.
    id_categoria INT DEFAULT NULL,
    adjunto VARCHAR(255) DEFAULT NULL, -- Ruta del archivo adjunto
    -- "Mover dinero": la retirada en origen y el ingreso en destino comparten este valor.
    -- NULL en ingresos y gastos normales. Ver database/migrations/001_mover_dinero.sql
    id_transferencia CHAR(32) DEFAULT NULL,
    fecha_movimiento TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (id_cuenta) REFERENCES cuentas(id) ON DELETE CASCADE,
    -- RESTRICT: no se puede borrar una categoría en uso (se fusiona antes con otra)
    CONSTRAINT fk_movimientos_categoria FOREIGN KEY (id_categoria) REFERENCES categorias(id) ON DELETE RESTRICT,
    INDEX idx_cuenta (id_cuenta),
    INDEX idx_categoria (id_categoria),
    INDEX idx_tipo (tipo),
    INDEX idx_fecha (fecha_movimiento),
    INDEX idx_cantidad (cantidad),
    INDEX idx_transferencia (id_transferencia)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabla de Movimientos de página (auditoría)
-- id_usuario permite NULL y usa ON DELETE SET NULL para conservar el historial
-- aunque el usuario sea eliminado (requisito: el historial no se puede borrar ni modificar)
CREATE TABLE IF NOT EXISTS movimientos_pagina (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT DEFAULT NULL,
    nombre_usuario VARCHAR(50) NOT NULL, -- nombre guardado en el momento del hecho, sobrevive al borrado del usuario
    accion TEXT NOT NULL, -- "ha hecho" - descripción de la acción
    fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    ip VARCHAR(45) DEFAULT NULL, -- Soporte para IPv4 e IPv6
    FOREIGN KEY (id_usuario) REFERENCES usuarios(id) ON DELETE SET NULL,
    INDEX idx_usuario (id_usuario),
    INDEX idx_fecha (fecha)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabla de sesiones activas
CREATE TABLE IF NOT EXISTS sesiones (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    token VARCHAR(64) NOT NULL UNIQUE,
    ip VARCHAR(45) DEFAULT NULL,
    user_agent TEXT DEFAULT NULL,
    expira_en TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (id_usuario) REFERENCES usuarios(id) ON DELETE CASCADE,
    INDEX idx_token (token),
    INDEX idx_usuario (id_usuario),
    INDEX idx_expiracion (expira_en)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabla para tokens API del bot de Telegram
CREATE TABLE IF NOT EXISTS tokens_api (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    token VARCHAR(64) NOT NULL UNIQUE,
    nombre VARCHAR(100) DEFAULT 'Bot Telegram',
    activo BOOLEAN DEFAULT TRUE,
    ultimo_uso TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (id_usuario) REFERENCES usuarios(id) ON DELETE CASCADE,
    INDEX idx_token (token),
    INDEX idx_usuario (id_usuario)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Clave API de Google AI Studio para el análisis con IA (una por usuario).
-- Tabla aparte para que los "SELECT * FROM usuarios" nunca devuelvan la clave.
-- Ver database/migrations/002_analisis_ia.sql
CREATE TABLE IF NOT EXISTS configuracion_ia (
    id_usuario INT PRIMARY KEY,
    clave_api_gemini VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (id_usuario) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Presupuestos: gasto máximo al mes por categoría. mes NULL = todos los meses;
-- 'AAAA-MM' = excepción solo para ese mes. Ver database/migrations/005_presupuestos.sql
CREATE TABLE IF NOT EXISTS presupuestos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    id_categoria INT NOT NULL,
    moneda VARCHAR(3) NOT NULL DEFAULT 'EUR',
    importe DECIMAL(15, 2) NOT NULL,
    mes CHAR(7) DEFAULT NULL,
    -- Solo en los fijos: mes desde el que vale esta versión (cambiar el importe
    -- crea una versión nueva). Ver migrations/007_presupuesto_desde.sql
    desde CHAR(7) DEFAULT NULL,
    -- Texto opcional que explica una excepción ("Navidad"). Ver migrations/006_motivo_presupuesto.sql
    motivo VARCHAR(50) DEFAULT NULL,
    mes_clave CHAR(13) AS (COALESCE(mes, CONCAT('desde-', COALESCE(desde, '')))) STORED,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (id_usuario) REFERENCES usuarios(id) ON DELETE CASCADE,
    FOREIGN KEY (id_categoria) REFERENCES categorias(id) ON DELETE CASCADE,
    UNIQUE KEY uq_presupuesto (id_usuario, id_categoria, moneda, mes_clave),
    INDEX idx_usuario_mes (id_usuario, mes)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Trigger para actualizar balance de cuenta al insertar movimiento
DELIMITER //
CREATE TRIGGER actualizar_balance_insertar
AFTER INSERT ON movimientos
FOR EACH ROW
BEGIN
    IF NEW.tipo = 'ingreso' THEN
        UPDATE cuentas 
        SET balance = balance + NEW.cantidad 
        WHERE id = NEW.id_cuenta;
    ELSE
        UPDATE cuentas 
        SET balance = balance - NEW.cantidad 
        WHERE id = NEW.id_cuenta;
    END IF;
END//

-- Trigger para actualizar balance al modificar movimiento
CREATE TRIGGER actualizar_balance_modificar
AFTER UPDATE ON movimientos
FOR EACH ROW
BEGIN
    -- Revertir el movimiento anterior
    IF OLD.tipo = 'ingreso' THEN
        UPDATE cuentas 
        SET balance = balance - OLD.cantidad 
        WHERE id = OLD.id_cuenta;
    ELSE
        UPDATE cuentas 
        SET balance = balance + OLD.cantidad 
        WHERE id = OLD.id_cuenta;
    END IF;
    
    -- Aplicar el nuevo movimiento
    IF NEW.tipo = 'ingreso' THEN
        UPDATE cuentas 
        SET balance = balance + NEW.cantidad 
        WHERE id = NEW.id_cuenta;
    ELSE
        UPDATE cuentas 
        SET balance = balance - NEW.cantidad 
        WHERE id = NEW.id_cuenta;
    END IF;
END//

-- Trigger para actualizar balance al eliminar movimiento
CREATE TRIGGER actualizar_balance_eliminar
AFTER DELETE ON movimientos
FOR EACH ROW
BEGIN
    IF OLD.tipo = 'ingreso' THEN
        UPDATE cuentas 
        SET balance = balance - OLD.cantidad 
        WHERE id = OLD.id_cuenta;
    ELSE
        UPDATE cuentas 
        SET balance = balance + OLD.cantidad 
        WHERE id = OLD.id_cuenta;
    END IF;
END//

DELIMITER ;

-- Vista para obtener el balance total de un usuario
CREATE OR REPLACE VIEW vista_balance_total_usuarios AS
SELECT 
    u.id as id_usuario,
    u.nombre_usuario,
    COALESCE(SUM(c.balance), 0) as balance_total,
    COUNT(c.id) as total_cuentas
FROM usuarios u
LEFT JOIN cuentas c ON u.id = c.id_usuario
GROUP BY u.id, u.nombre_usuario;

-- Vista para verificar si etiquetas están en uso
CREATE OR REPLACE VIEW vista_etiquetas_en_uso AS
SELECT 
    e.id,
    e.nombre,
    COUNT(c.id) as cuentas_usando
FROM etiquetas e
LEFT JOIN cuentas c ON e.id = c.id_etiqueta
GROUP BY e.id, e.nombre;