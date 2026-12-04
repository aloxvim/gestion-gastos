-- ============================================
-- Migración 006: Motivo en los presupuestos de un solo mes
-- ============================================
-- Texto corto opcional para explicar una excepción (por ejemplo, "Navidad"
-- en Regalos de diciembre, o "Feria de Valencia" en Marketing). Solo lo usan
-- los presupuestos con mes; en los de todos los meses queda NULL.
--
-- Esta migración solo AÑADE una columna opcional: los presupuestos que ya
-- existen quedan igual, sin motivo.
--
-- Aplicar en una instalación existente (hacer antes una copia de seguridad).
-- La contraseña de gastos_user está en .env (DB_APP_PASSWORD):
--   DB_PASS="$(grep '^DB_APP_PASSWORD=' .env | cut -d= -f2-)"
--   docker exec -e MYSQL_PWD="$DB_PASS" gastos_db mysqldump -ugastos_user --no-tablespaces gastos_db > backup_antes_motivo.sql
--   docker exec -i -e MYSQL_PWD="$DB_PASS" gastos_db mysql -ugastos_user gastos_db < backend/database/migrations/006_motivo_presupuesto.sql
--
-- Aplicarla ANTES de desplegar el código nuevo: la página de presupuestos ya
-- lee esta columna (sin ella avisa de que falta la migración).
--
-- Si ya está aplicada, MySQL responde "Duplicate column name 'motivo'" y no
-- cambia nada.
--
-- Revertir (se pierden los motivos, nada más):
--   ALTER TABLE presupuestos DROP COLUMN motivo;
-- ============================================

SET NAMES utf8mb4;

ALTER TABLE presupuestos
    ADD COLUMN motivo VARCHAR(50) NULL DEFAULT NULL AFTER mes;
