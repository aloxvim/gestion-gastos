-- ============================================
-- Migración 004: Resumen mensual por correo
-- ============================================
-- Cada usuario puede pedir que el día 1 de cada mes se le envíe por correo
-- el resumen del mes anterior (lo envía scripts/cron.php). Por defecto está
-- desactivado.
--
-- Esta migración solo AÑADE una columna con valor por defecto: no modifica
-- ni borra datos, y nadie recibe correos hasta que lo active.
--
-- Aplicar en una instalación existente (hacer antes una copia de seguridad).
-- La contraseña de gastos_user está en .env (DB_APP_PASSWORD):
--   DB_PASS="$(grep '^DB_APP_PASSWORD=' .env | cut -d= -f2-)"
--   docker exec -e MYSQL_PWD="$DB_PASS" gastos_db mysqldump -ugastos_user --no-tablespaces gastos_db > backup_antes_resumen.sql
--   docker exec -i -e MYSQL_PWD="$DB_PASS" gastos_db mysql -ugastos_user gastos_db < backend/database/migrations/004_resumen_mensual.sql
--
-- Aplicarla ANTES de desplegar el código nuevo.
--
-- Si ya está aplicada, MySQL responde "Duplicate column name 'resumen_mensual'"
-- y no cambia nada.
--
-- Revertir (se pierde la preferencia de cada usuario, nada más):
--   ALTER TABLE usuarios DROP COLUMN resumen_mensual;
-- ============================================

SET NAMES utf8mb4;

ALTER TABLE usuarios
    ADD COLUMN resumen_mensual BOOLEAN NOT NULL DEFAULT FALSE AFTER autenticacion_2fa;
