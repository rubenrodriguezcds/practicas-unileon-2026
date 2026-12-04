# Tests de punta a punta con Selenium — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Una carpeta `e2e/` con tests de Selenium que recorren login, proyectos, documentos, usuarios y roles en la app real, más el cambio previo para que `ALTCHA_ENABLED=false` valga también en la web.

**Architecture:** Tests en Python con pytest en el PC del desarrollador, usando su Chrome (visible o headless) contra la app de Docker en `http://localhost`. `conftest.py` concentra el navegador, el login, las esperas, las capturas de fallo y la limpieza por la API de todo lo que empiece por `e2e-`.

**Tech Stack:** Python 3.12, selenium 4.27.1, pytest, httpx 0.28.1; FastAPI y React (cambio del captcha).

**Spec:** `docs/superpowers/specs/2026-12-01-tests-e2e-selenium-design.md`

**Rama:** `feature/selenium-ids` (ya tiene los `id` de la interfaz).

## Global Constraints

- Elementos siempre por `id`; esperas con `WebDriverWait`, nunca `time.sleep`.
- Todo lo que crea un test lleva el prefijo `e2e-` y un sello de tiempo.
- Secretos solo en `.env`: la contraseña sale de `E2E_PASSWORD` o, si no está, de `APP_ADMIN_PASSWORD` del `.env` de la raíz.
- Variables: `E2E_URL` (defecto `http://localhost`), `E2E_USUARIO` (defecto `admin`), `E2E_PASSWORD`, `E2E_HEADLESS=1`.
- `e2e/` no entra en `cd api && pytest -q`: necesita la app real (excepción consciente, ver spec).
- UTF-8 con LF; cabecera en cada fichero; comentarios del porqué; Conventional Commits en español.
- Commits solo con OK del usuario.

## Review Focus

1. **App sin levantar**: los tests deben parar al inicio con «La app no responde en E2E_URL», no con 20 timeouts de Selenium → comprobación de `/api/health` en una fixture de sesión (Task 3).
2. **Captcha activo**: parar con «Pon ALTCHA_ENABLED=false en el .env y reinicia la web» → comprobación de `/api/captcha/estado` en la misma fixture (Task 3).
3. **Un test falla a mitad**: lo que creó (proyectos, usuarios, roles `e2e-…`) se borra igual → limpieza en el teardown de sesión, no al final de cada test (Task 3).
4. **Contraseña ausente**: sin `E2E_PASSWORD` ni `APP_ADMIN_PASSWORD` en `.env`, mensaje claro, no un 401 críptico (Task 3).
5. **Avisos nativos** (`window.confirm` en Usuarios y Roles): el test los acepta con `driver.switch_to.alert`, si no se queda bloqueado (Task 6).

---

### Task 1: La API dice si el captcha está activo

**Files:**
- Modify: `api/app/routers/captcha.py` (ruta nueva y contrato en la cabecera)
- Test: `api/tests/test_auth.py` (donde ya se prueba el captcha) o uno nuevo `api/tests/test_captcha.py` si allí no encaja

**Interfaces:**
- Produces: `GET /api/captcha/estado` → `200 {"activo": bool}` (lee `settings.altcha_enabled`), sin sesión, con `Cache-Control: no-store`.

- [ ] **Step 1:** Tests `test_estado_captcha_activo` (`make_settings()` → `{"activo": True}`) y `test_estado_captcha_desactivado` (`make_settings(altcha_enabled=False)` → `{"activo": False}`), ambos sin login.
- [ ] **Step 2:** `cd api && pytest -q -k estado_captcha` → FAIL (404).
- [ ] **Step 3:** Implementar la ruta en `routers/captcha.py`.
- [ ] **Step 4:** `pytest -q` → suite entera en verde.
- [ ] **Step 5:** Commit: `feat(api): ruta que dice si el captcha está activo`.

### Task 2: Login y Reseteo sin captcha cuando está desactivado

**Files:**
- Modify: `frontend/src/api/client.ts`, `frontend/src/pages/Login.tsx`, `frontend/src/pages/ResetPassword.tsx`
- Test: `frontend/src/pages/pages.test.tsx`

**Interfaces:**
- Consumes: `GET /api/captcha/estado` (Task 1).
- Produces: `captchaActivo(): Promise<boolean>` en `client.ts`; si la petición falla devuelve `true` (lo seguro).

- [ ] **Step 1:** Tests: con `captchaActivo` → `false`, Login no pinta el widget (`#captcha` ausente) y «Entrar» se activa solo con usuario y contraseña; con `true`, se comporta como ahora (widget y botón esperando). Lo mismo para Reseteo con «Enviar contraseña nueva».
- [ ] **Step 2:** `cd frontend && npm test` → FAIL.
- [ ] **Step 3:** Implementar. Mientras no se sabe la respuesta, se trata como activo (el botón espera); cuando no está activo, se envía `altcha: ''`.
- [ ] **Step 4:** `npm test && npm run build` → verde.
- [ ] **Step 5:** Commit: `feat(web): sin captcha en login y reseteo cuando está desactivado`.

### Task 3: Esqueleto de `e2e/`

**Files:**
- Create: `e2e/requirements.txt` (`selenium==4.27.1`, `pytest>=8.0`, `httpx==0.28.1`), `e2e/pytest.ini`, `e2e/conftest.py`, `e2e/README.md`
- Modify: `.gitignore` (`e2e/.venv/`, `e2e/capturas/`)

**Interfaces (en `conftest.py`, las usan las Tasks 4-6):**
- Constantes leídas una vez: `URL`, `USUARIO`, `PASSWORD`.
- `nombre_unico(base: str) -> str` → `f"e2e-{base}-{marca de tiempo}"`.
- Fixture de sesión `app` (autouse): comprueba `/api/health` y `/api/captcha/estado` (Review Focus 1, 2, 4) y, en el teardown, borra por la API (login con `altcha=""`) proyectos, usuarios y roles cuyo nombre empiece por `e2e-` (primero usuarios, luego roles, porque un rol asignado no se puede borrar).
- Fixture `driver`: Chrome (headless si `E2E_HEADLESS=1`), uno por test, ventana 1280×900, `quit()` al final.
- Hook `pytest_runtest_makereport`: si el test falla, captura en `e2e/capturas/<nombre del test>.png`.
- `esperar(driver, id: str, condicion=visible) -> WebElement` (WebDriverWait de 10 s).
- `entrar(driver)`: abre `/login`, rellena `login-usuario` y `login-password`, pulsa `login-entrar` y espera `menu-proyectos`.
- Fixture `proyecto`: crea por la API un proyecto `e2e-…` y devuelve `{"id", "nombre"}` (para tests que no prueban la creación).

- [ ] **Step 1:** Crear los ficheros y un entorno: `cd e2e && python -m venv .venv && .venv/Scripts/pip install -r requirements.txt`.
- [ ] **Step 2:** Con la app parada, `pytest -q` → para con el mensaje de Review Focus 1. Con el captcha activo → mensaje de Review Focus 2.
- [ ] **Step 3:** README: instalar, preparar la app (`ALTCHA_ENABLED=false` + `docker compose up -d --build web`), lanzar con y sin ventana, leer un fallo (capturas), escribir un test nuevo (plantilla con `entrar`, `esperar`, `nombre_unico`), Selenium IDE para grabar borradores y la opción B (Docker/CI) para más adelante.
- [ ] **Step 4:** Commit: `test(e2e): base de los tests de punta a punta con Selenium`.

### Task 4: Login

**Files:** Create `e2e/test_login.py`

- [ ] **Step 1:** `test_entrar_lleva_a_proyectos`: `entrar` → la URL acaba en `/proyectos` y `cuenta` contiene el nombre de usuario.
- [ ] **Step 2:** `test_contrasena_mala_muestra_error`: contraseña `"no-es-esta"` → `login-error` dice «Usuario o contraseña incorrectos» y seguimos en `/login`.
- [ ] **Step 3:** `test_cerrar_sesion`: `entrar` → `cuenta` → `cuenta-salir` → vuelve a `/login`; abrir `/proyectos` redirige a `/login`.
- [ ] **Step 4:** `pytest -q test_login.py` con la app levantada → 3 en verde (mirándolo con ventana una vez).
- [ ] **Step 5:** Commit: `test(e2e): login`.

### Task 5: Proyectos y documentos

**Files:** Create `e2e/test_proyectos.py`, `e2e/test_documentos.py`

- [ ] **Step 1:** `test_crear_editar_y_borrar_proyecto`: crear con `proyectos-nombre`/`proyectos-crear` → aparece en la tabla; abrir con `proyecto-abrir-<id>` (el id sale del `id` de la fila) → `proyecto-editar`, cambiar `proyecto-nombre`, `proyecto-guardar` → el `<h1>` muestra el nombre nuevo; `proyecto-volver` → `proyecto-borrar-<id>` → `confirmar-aceptar` → la fila desaparece.
- [ ] **Step 2:** `test_subir_y_borrar_documento` (fixture `proyecto`): abrir `/proyectos/<id>`; el input `subida-archivos` está oculto, así que se hace visible con `execute_script("arguments[0].hidden = false", el)` y se le manda la ruta absoluta de `prueba_docling/muestras/memoria.docx`; en `subidas` sale «Subido»; aparece la fila `documento-<id>` con «memoria.docx» y un estado del asistente (cualquiera: Pendiente, Indexando…, Listo o Error, porque depende de Ollama); `documento-borrar-<id>` → `confirmar-borrar-documento-aceptar` → la fila desaparece.
- [ ] **Step 3:** `pytest -q test_proyectos.py test_documentos.py` → verde.
- [ ] **Step 4:** Commit: `test(e2e): proyectos y documentos`.

### Task 6: Usuarios y roles

**Files:** Create `e2e/test_usuarios_roles.py`

- [ ] **Step 1:** `test_crear_rol_asignarlo_y_quitarlo`: en `/roles`, crear un rol `e2e-…` (`roles-nombre`, `roles-crear`); en `/usuarios`, crear un usuario `e2e-…` con email `e2e@example.com` (`nuevo-usuario`, `nuevo-email`, `usuarios-crear`); abrir su ficha (`usuario-abrir-<id>`), elegir el rol en `rol-nuevo` (`Select`) y `usuario-anadir-rol` → sale la fila `usuario-rol-<id>`; `usuario-quitar-rol-<id>` → desaparece.
- [ ] **Step 2:** `test_borrar_usuario_y_rol`: crear ambos; borrar el usuario con `usuario-borrar` y aceptar el `window.confirm` (`driver.switch_to.alert.accept()`); borrar el rol con `rol-borrar-<id>` y aceptar el aviso → no quedan en las tablas.
- [ ] **Step 3:** `pytest -q` (toda la carpeta) → verde; comprobar en la bbdd que no queda nada `e2e-` tras la sesión.
- [ ] **Step 4:** Commit: `test(e2e): usuarios y roles`.
