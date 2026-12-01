-- ============================================
-- Migración 003: Categorías de movimientos
-- ============================================
-- Cada ingreso o gasto puede tener una categoría (una sola). Las categorías
-- son comunes a todos los usuarios y solo las gestiona el propietario, como
-- las etiquetas de las cuentas. Cada una indica para qué sirve: ingresos,
-- gastos o ambos. Los "mover dinero" nunca llevan categoría.
--
-- Esta migración solo AÑADE: una tabla nueva con unas categorías de partida y
-- una columna opcional en movimientos. No modifica ni borra datos; los
-- movimientos existentes quedan sin categoría (id_categoria = NULL).
--
-- Aplicar en una instalación existente (hacer antes una copia de seguridad).
-- La contraseña de gastos_user está en .env (DB_APP_PASSWORD):
--   DB_PASS="$(grep '^DB_APP_PASSWORD=' .env | cut -d= -f2-)"
--   docker exec -e MYSQL_PWD="$DB_PASS" gastos_db mysqldump -ugastos_user --no-tablespaces gastos_db > backup_antes_categorias.sql
--   docker exec -i -e MYSQL_PWD="$DB_PASS" gastos_db mysql -ugastos_user gastos_db < backend/database/migrations/003_categorias.sql
--
-- Aplicarla ANTES de desplegar el código nuevo: el backend ya consulta la
-- tabla categorias al listar movimientos.
--
-- Si ya está aplicada, MySQL responde "Duplicate column name 'id_categoria'"
-- en el último paso y no cambia nada (la tabla y las categorías de partida
-- usan IF NOT EXISTS / INSERT IGNORE).
--
-- Revertir (se pierde la categoría de cada movimiento, nada más):
--   ALTER TABLE movimientos DROP FOREIGN KEY fk_movimientos_categoria,
--       DROP INDEX idx_categoria, DROP COLUMN id_categoria;
--   DROP TABLE categorias;
-- ============================================

-- Sin esto el cliente mysql envía el fichero como latin1 y los nombres con
-- tilde ("Alimentación") se guardan mal codificados
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS categorias (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL UNIQUE,
    -- Para qué movimientos se puede elegir: ingresos, gastos (retirada) o ambos
    tipo ENUM('ingreso', 'retirada', 'ambos') NOT NULL DEFAULT 'ambos',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO categorias (nombre, tipo) VALUES
    ('Alimentación', 'retirada'),
    ('Restaurantes', 'retirada'),
    ('Transporte', 'retirada'),
    ('Hogar', 'retirada'),
    ('Suministros', 'retirada'),
    ('Salud', 'retirada'),
    ('Ocio', 'retirada'),
    ('Ropa', 'retirada'),
    ('Suscripciones', 'retirada'),
    ('Tecnología', 'retirada'),
    ('Educación', 'retirada'),
    ('Nómina', 'ingreso'),
    ('Ventas', 'ingreso'),
    ('Devoluciones', 'ingreso'),
    ('Intereses', 'ingreso'),
    ('Regalos', 'ambos'),
    ('Otros', 'ambos');

-- RESTRICT: una categoría con movimientos no se puede borrar (hay que
-- fusionarla antes con otra desde el panel de administración)
ALTER TABLE movimientos
    ADD COLUMN id_categoria INT NULL DEFAULT NULL AFTER notas,
    ADD INDEX idx_categoria (id_categoria),
    ADD CONSTRAINT fk_movimientos_categoria
        FOREIGN KEY (id_categoria) REFERENCES categorias(id) ON DELETE RESTRICT;
