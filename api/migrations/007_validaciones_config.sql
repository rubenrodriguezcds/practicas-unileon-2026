-- Tipos de validación dinámicos (reunión del 30-11): la configuración de cada validación pasa a JSON.
--
-- Qué cambia en `validaciones`:
--   - `config` (JSONB): los datos que pide su tipo, p. ej. {"patron": "VLAN"}, {"pregunta": "¿…?"} o
--     {"patron": "VLAN", "minimo": 3}. Qué campos tiene cada tipo lo dice el catálogo de la API
--     (app/validadores/), no la bbdd: así se añaden tipos sin tocar la tabla.
--   - Se quita el CHECK que solo dejaba 'patron' e 'ia', y `tipo` admite códigos más largos.
--   - `criterio` (el texto único de antes) se pasa a `config` y se borra. Las validaciones que ya
--     había se conservan: el patrón va a {"patron": …} y la pregunta a {"pregunta": …}.
--
-- Idempotente: se puede volver a aplicar (IF EXISTS / IF NOT EXISTS y el bloque DO comprueba si
-- `criterio` aún existe antes de copiarla).

ALTER TABLE validaciones ADD COLUMN IF NOT EXISTS config JSONB;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_name = 'validaciones' AND column_name = 'criterio') THEN
    UPDATE validaciones
    SET config = CASE tipo WHEN 'ia' THEN jsonb_build_object('pregunta', criterio)
                           ELSE jsonb_build_object('patron', criterio) END
    WHERE config IS NULL;
  END IF;
END $$;

ALTER TABLE validaciones ALTER COLUMN config SET NOT NULL;
ALTER TABLE validaciones DROP CONSTRAINT IF EXISTS validaciones_tipo_check;
ALTER TABLE validaciones ALTER COLUMN tipo TYPE VARCHAR(30);
ALTER TABLE validaciones DROP COLUMN IF EXISTS criterio;
