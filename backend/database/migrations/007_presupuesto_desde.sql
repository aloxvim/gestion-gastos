-- ============================================
-- Migración 007: Desde qué mes vale cada presupuesto fijo
-- ============================================
-- Un presupuesto "de todos los meses" vale desde el mes en que se crea, no
-- hacia atrás. Al cambiarle el importe se guarda una versión nueva desde ese
-- mes, así los meses anteriores conservan el importe que tenían entonces.
--
-- Esta migración AÑADE la columna `desde` y la rellena con el mes en que se
-- creó cada presupuesto fijo (las excepciones de un solo mes no la usan).
-- No borra ni modifica importes. También amplía la columna calculada de la
-- clave única para que admita varias versiones del mismo presupuesto.
--
-- Aplicar en una instalación existente (hacer antes una copia de seguridad).
-- La contraseña de gastos_user está en .env (DB_APP_PASSWORD):
--   DB_PASS="$(grep '^DB_APP_PASSWORD=' .env | cut -d= -f2-)"
--   docker exec -e MYSQL_PWD="$DB_PASS" gastos_db mysqldump -ugastos_user --no-tablespaces gastos_db > backup_antes_presupuesto_desde.sql
--   docker exec -i -e MYSQL_PWD="$DB_PASS" gastos_db mysql -ugastos_user gastos_db < backend/database/migrations/007_presupuesto_desde.sql
--
-- Aplicarla ANTES de desplegar el código nuevo: el código nuevo lee `desde`.
--
-- Si ya está aplicada, MySQL responde "Duplicate column name 'desde'" en el
-- primer paso y no cambia nada.
--
-- Revertir (los presupuestos vuelven a valer para todos los meses; si alguno
-- tiene varias versiones, antes hay que dejar solo la más reciente):
--   ALTER TABLE presupuestos DROP INDEX uq_presupuesto,
--       MODIFY mes_clave CHAR(7) AS (COALESCE(mes, '')) STORED,
--       ADD UNIQUE KEY uq_presupuesto (id_usuario, id_categoria, moneda, mes_clave),
--       DROP COLUMN desde;
-- ============================================

SET NAMES utf8mb4;

ALTER TABLE presupuestos
    ADD COLUMN desde CHAR(7) NULL DEFAULT NULL AFTER mes;

-- Los fijos que ya existen valen desde el mes en que se crearon
UPDATE presupuestos
SET desde = DATE_FORMAT(created_at, '%Y-%m')
WHERE mes IS NULL AND desde IS NULL;

-- La clave única distingue ahora cada versión de un fijo por su `desde`
ALTER TABLE presupuestos
    DROP INDEX uq_presupuesto,
    MODIFY mes_clave CHAR(13) AS (COALESCE(mes, CONCAT('desde-', COALESCE(desde, '')))) STORED,
    ADD UNIQUE KEY uq_presupuesto (id_usuario, id_categoria, moneda, mes_clave);
