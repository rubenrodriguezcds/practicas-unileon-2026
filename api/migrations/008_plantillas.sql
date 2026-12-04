-- Plantillas de validaciones (reunión del 30-11): conjuntos de validaciones que se copian a un proyecto.
--
-- Para qué: los proyectos son del mismo tipo (p. ej. de red), así que lo que tiene que aparecer en
-- su documentación se define una vez en una plantilla («Proyecto de red») y se copia al crear el
-- proyecto o después.
--
-- Qué añade:
--   - plantillas: nombre (único sin distinguir mayúsculas, como los proyectos) y descripción.
--   - plantilla_validaciones: las validaciones de cada plantilla, con el mismo `tipo` y `config` que
--     las de los proyectos (las comprueba el mismo catálogo de la API, app/validadores/).
--
-- Se COPIAN, no se enlazan: copiar inserta filas nuevas en `validaciones`. Cambiar o borrar la
-- plantilla después no toca los proyectos, y cada proyecto puede ajustar las suyas.
--
-- Borrar una plantilla borra sus validaciones (CASCADE). Idempotente (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS plantillas (
  id          SERIAL       PRIMARY KEY,
  nombre      VARCHAR(100) NOT NULL,
  descripcion TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS plantillas_nombre_unico ON plantillas (lower(nombre));

CREATE TABLE IF NOT EXISTS plantilla_validaciones (
  id           SERIAL       PRIMARY KEY,
  plantilla_id INTEGER      NOT NULL REFERENCES plantillas (id) ON DELETE CASCADE,
  nombre       VARCHAR(200) NOT NULL,
  tipo         VARCHAR(30)  NOT NULL,
  config       JSONB        NOT NULL,
  orden        INTEGER      NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS plantilla_validaciones_plantilla ON plantilla_validaciones (plantilla_id);
