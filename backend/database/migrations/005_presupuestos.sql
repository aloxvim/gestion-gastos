-- ============================================
-- Migración 005: Presupuestos por categoría
-- ============================================
-- Cada usuario puede fijar cuánto quiere gastar como mucho al mes en una
-- categoría. Un presupuesto con mes = NULL vale para todos los meses (el
-- "fijo"); uno con mes = 'AAAA-MM' es una excepción solo para ese mes y,
-- en ese mes, sustituye al fijo de la misma categoría y moneda.
--
-- Esta migración solo AÑADE una tabla nueva: no modifica ni borra datos.
--
-- Aplicar en una instalación existente (hacer antes una copia de seguridad).
-- La contraseña de gastos_user está en .env (DB_APP_PASSWORD):
--   DB_PASS="$(grep '^DB_APP_PASSWORD=' .env | cut -d= -f2-)"
--   docker exec -e MYSQL_PWD="$DB_PASS" gastos_db mysqldump -ugastos_user --no-tablespaces gastos_db > backup_antes_presupuestos.sql
--   docker exec -i -e MYSQL_PWD="$DB_PASS" gastos_db mysql -ugastos_user gastos_db < backend/database/migrations/005_presupuestos.sql
--
-- Se puede aplicar antes o después de desplegar el código nuevo: sin la tabla,
-- la página de presupuestos avisa de que falta esta migración y el resto de
-- la aplicación funciona igual. Si ya está aplicada, no cambia nada
-- (CREATE TABLE IF NOT EXISTS).
--
-- Revertir (se pierden los presupuestos, nada más):
--   DROP TABLE presupuestos;
-- ============================================

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS presupuestos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    id_categoria INT NOT NULL,
    -- Solo cuentan los gastos de cuentas en esta moneda
    moneda VARCHAR(3) NOT NULL DEFAULT 'EUR',
    importe DECIMAL(15, 2) NOT NULL,
    -- NULL = todos los meses; 'AAAA-MM' = solo ese mes
    mes CHAR(7) DEFAULT NULL,
    -- Para la clave única: MySQL no considera iguales dos NULL
    mes_clave CHAR(7) AS (COALESCE(mes, '')) STORED,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (id_usuario) REFERENCES usuarios(id) ON DELETE CASCADE,
    -- Una categoría solo se borra si no tiene movimientos; sus presupuestos se van con ella
    FOREIGN KEY (id_categoria) REFERENCES categorias(id) ON DELETE CASCADE,
    UNIQUE KEY uq_presupuesto (id_usuario, id_categoria, moneda, mes_clave),
    INDEX idx_usuario_mes (id_usuario, mes)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
