# CONTEXTO TÉCNICO — ASCI-NOM-004

Documento de referencia técnica del estado actual de **ASCI-NOM-004** (frontend React + Vite), su integración con **Supabase** (Auth, PostgreSQL y Storage), la **API de Google Drive en VPS** (Docker + Redis) y los webhooks de **n8n**.

---

## 1. Arquitectura general y servicios

| Capa | Tecnología / Ubicación | Responsabilidad |
| :--- | :--- | :--- |
| **Autenticación y sesión** | `src/context/AuthContext.jsx` | Sesión OAuth con Google vía Supabase, expone `userId` y limpia `localStorage` automáticamente al cerrar sesión o cambiar de cuenta. |
| **Base de datos y Storage** | `src/services/supabaseClient.js`, `src/services/dbService.js` | Lectura/escritura de clientes, estudios, equipos, imágenes y análisis NOM-004; almacenamiento de logotipos y fotos optimizadas en el bucket `equipos-fotos`. |
| **API Drive (VPS)** | `src/services/equiposService.js` (`VITE_DRIVE_API_URL`, Bearer `VITE_DRIVE_API_TOKEN`) | Escaneo de carpetas de Google Drive (`POST /api/evaluacion/:id/escanear`) y descarga autenticada de miniaturas/archivos (`GET /api/images/:id`). |
| **Webhooks n8n (IA y Word)** | `src/services/equiposService.js` (`VITE_N8N_WEBHOOK_ANALISIS_PRE`) y `src/services/n8nService.js` (`VITE_N8N_GENERATE_DOC_URL`) | Análisis visual con GPT-4o-mini (`nombre`, `descripcion`, `riesgos`, `matriz`) y generación del reporte consolidado en Word (`.doc`). |
| **Alertas centralizadas** | `src/constants/alertas.js` + `src/components/NotificationToast.jsx` | Catálogo único de mensajes por módulo (`comunes`, `clientes`, `analisis`, `equipos`) y toast portalizado en pantalla. |

---

## 2. Flujo real de punta a punta

### Paso 1 · Clientes y Estudios (`src/pages/Formulario.jsx` + `src/components/clientes/`)
1. Al iniciar sesión, `Formulario.jsx` consulta `clientes` filtrado por `userId` (de `useAuth()`) junto con sus relaciones `evaluaciones_norma04(*, equipos(id, llenado, analisado, aprobado))` en una sola petición.
2. El progreso de cada estudio en `TarjetaCliente.jsx` se calcula dinámicamente a partir de los booleanos de sus `equipos`:
   - `Sin equipos` → `0` registros.
   - `En borrador (N)` → equipos sin analizar.
   - `X/Y analizados` → análisis parcial.
   - `Completado` → todos con `aprobado = true`.
3. Al crear o editar un cliente (`FormularioCliente.jsx`), la vista previa del logotipo usa `URL.createObjectURL` (revocado en `useEffect`). Al guardar en Supabase, si se reemplaza o elimina el logotipo, `eliminarLogoStorage` borra el archivo previo del bucket `equipos-fotos` (`{userId}/logos/...`).
4. La creación de estudios usa `ModalNuevoEstudio.jsx` e inserta en `evaluaciones_norma04` actualizando el estado local en memoria sin recargar todo el dashboard.
5. Al entrar a un estudio (`entrarAEstudio`), se guarda `proyecto_activo` (`user_id`, `cliente_id`, `evaluacion_id`, `titulo_proyecto`, `razon_social`) y el puente de datos de empresa en `localStorage`, y se navega a `/analisis-datos`.

---

### Paso 2 · Captura individual o importación desde Google Drive (`src/pages/Analisisdatos.jsx`)

Existen **dos vías** para registrar equipos en el estudio activo (`fk_evaluacion`):

#### Vía A · Registro 1×1 con IA (`registrarConIA`)
1. El usuario carga **1 o 2 fotografías** (vista del equipo y/o placa).
2. En el navegador, `src/utils/imageCompressor.js` (`browser-image-compression`) las comprime a `≤ 500 KB`, máx. `1280 px` y formato `image/jpeg`.
3. `subirImagenes` las sube a Supabase Storage bajo `{userId}/equipos/{timestamp}_{uuid8}.jpg` (con rollback automático si falla un paso posterior).
4. React envía las URLs públicas y `{ nombre, descripcion }` opcionales al webhook **`VITE_N8N_WEBHOOK_ANALISIS_PRE`** (`analizarConIA`, timeout 120 s).
5. n8n devuelve en una sola respuesta `{ nombre, descripcion, riesgos, matriz }`, y React persiste directamente en:
   - `equipos` (`llenado: true`, `analisado: true`, `aprobado: false`)
   - `equipos_imagenes` (`origen: 'supabase'`)
   - `analisis_equipos` (`analysis: { riesgos, matriz }`)
   El equipo queda listo en **Completados**.

#### Vía B · Importación masiva desde Google Drive (`escanearCarpetaDrive`)
1. El usuario pega la URL o ID de una carpeta de Google Drive.
2. React llama a la API del VPS: `POST ${VITE_DRIVE_API_URL}/api/evaluacion/:id/escanear` con `Authorization: Bearer ...` y `{ url }`.
3. La API escanea la carpeta, agrupa automáticamente las imágenes por nombre de equipo, detecta sufijos de placa (`_placa`) y crea en Supabase los grupos en borrador (`equipos` con `analisado: false`) e `equipos_imagenes` con `origen: 'drive'` y `file_id` (sin subir todavía los archivos a Supabase Storage).
4. Al terminar el escaneo, React redirige a `/mis-equipos`.

---

### Paso 3 · Organización, edición y análisis de borradores (`src/pages/MisEquipos.jsx` + `src/components/mis-equipos/`)
1. **Carga rápida con skeletons y progreso:**
   - Apenas responde `dbService.obtenerPorEvaluacion(fkEvaluacion)`, se muestran las tarjetas en **Grupos en borrador** y **Completados** (con `TarjetaGrupoBorradorSkeleton` mientras llega Supabase).
   - El panel izquierdo `PanelImagenesDrive.jsx` deduplica el lote por `claveUnicaImagen` (`file_id` de Drive con prioridad sobre `id` de fila) para no mostrar imágenes repetidas en ese estudio.
   - Las miniaturas de Drive pendientes (`origen: 'drive'`) muestran un skeleton individual y se descargan en paralelo (concurrencia `4`) desde `GET ${VITE_DRIVE_API_URL}/api/images/:id` con `Bearer` token, cacheándose en RAM (`cacheBlobsDrive`) y apareciendo progresivamente conforme llegan.
2. **Organización visual:**
   - Drag & Drop de imágenes entre la bandeja izquierda y las 2 ranuras de cada grupo (`TarjetaGrupoBorrador.jsx`), con auto-scroll suave cerca de los bordes superior/inferior de la ventana.
   - Creación de grupos vacíos al inicio de la lista (`+`), edición de ficha y matriz NOM-004 en `BarraLateralDeslizable.jsx`, visor ampliado (`VisorImagenAmpliada.jsx`) y confirmación de borrado con `ModalConfirmarEliminacion.jsx`.
3. **Análisis 1×1 o en cola secuencial (`procesarUnEquipoProfundo`):**
   - `asegurarImagenesEnSupabaseStorage`: si las imágenes del grupo aún son de Drive sin `url_publica` en Storage, las descarga desde el VPS, las comprime a `≤ 500 KB`, las sube a `equipos-fotos` y actualiza `equipos_imagenes.url_publica`.
   - `elegirImagenUnicaParaIA`: selecciona **1 sola imagen** por grupo (priorizando `placa: true`) para optimizar tokens y la envía a `analizarConIA` (`VITE_N8N_WEBHOOK_ANALISIS_PRE`).
   - Guarda `nombre_equipo`, `descripcion_equipo`, `folio`, `area`, marca `llenado = true`, `analisado = true` e inserta en `analisis_equipos`. El grupo pasa automáticamente a **Completados**.

---

### Paso 4 · Exportación a Word (`.doc`) (`src/services/n8nService.js` → `generarDocumentoWord`)
1. Para todos los equipos en **Completados**, React convierte las URLs de evidencia fotográfica y el logotipo del cliente a Base64 en el navegador (`urlToBase64Navegador`).
2. Envía el payload consolidado (datos empresariales + arreglo `equipos`) al webhook **`VITE_N8N_GENERATE_DOC_URL`**, que responde con el binario `.doc` (`Programa_Seguridad_Maquinaria_NOM004.doc`).
3. Tras descargar el archivo, React ejecuta `dbService.marcarAprobados(ids)` para marcar `aprobado = true` en `equipos`.

---

## 3. Contratos con Webhooks n8n (documentados en `docs/`)

- **`docs/Webhook.txt` → Pre-análisis y Estudio NOM-004 (`VITE_N8N_WEBHOOK_ANALISIS_PRE`):**
  - **Entrada (`POST` JSON):** `{ "imagenes": ["https://.../equipos-fotos/..."], "datos_usuario": { "nombre": "...", "descripcion": "..." } }`
  - **Salida JSON:** `{ "nombre": "...", "descripcion": "...", "riesgos": { "a1": { "presente": true, "observacion": "..." }, ... "c2": { ... } }, "matriz": [{ "riesgo": "a1", "tipo_daño": "...", "gravedad": 4, "probabilidad": 2, "valor": 8, "nivel": "Apreciable" }] }`
  - **Persistencia:** n8n es *stateless*; React recibe el JSON y guarda en `equipos`, `equipos_imagenes` y `analisis_equipos`.

- **`docs/AnalisisIApre.txt` → Generador de Documento Word (`VITE_N8N_GENERATE_DOC_URL`):**
  - *(Nota: el archivo conserva el nombre `AnalisisIApre.txt`, pero su contenido exportado de n8n corresponde al generador de `Norma004.doc`.)*
  - **Entrada (`POST` JSON):** datos generales del centro de trabajo (`empresa`, `direccion`, `rfc`, `actividad`, `total_trabajadores`, `horarios`, `especialista`, `registro_stps`, `logo`) y arreglo `equipos` con `imagenes_base64`, `riesgos` (`a1`–`c2`) y `matriz`.
  - **Salida:** archivo binario `application/msword` (`Norma004.doc`).

---

## 4. Esquema actual de Base de Datos (Supabase)

Referencia DDL completa: `docs/nom_004.txt` (esquema `public`, PKs `SERIAL / INTEGER` salvo `user_id` que es `UUID`).

1. **`clientes`**: datos del centro de trabajo (`id`, `user_id`, `logo_url`, `razon_social`, `domicilio`, `rfc` `UNIQUE`, `rama_industrial`, `num_trabajadores`, `turnos_horarios`, `elaborado_por`, `especialista_ing`, `registro_stps`, `created_at`, `updated_at`).
2. **`evaluaciones_norma04`**: estudios por cliente (`id`, `fk_cliente`, `titulo_proyecto`, `fecha_creacion`). El avance se deriva de `equipos`.
3. **`equipos`**: grupos/equipos por estudio (`id`, `fk_evaluacion`, `nombre_equipo`, `nombre_ref`, `descripcion_equipo`, `folio`, `area`, `llenado`, `analisado`, `aprobado`, `fecha_insercion`).
   - *Compatibilidad local:* `equiposService.js` mantiene también `asci_equipos_meta_v1` en `localStorage` como respaldo secundario de `identificacion` (`folio`) y `departamento` (`area`).
4. **`equipos_imagenes`**: fotografías asociadas (`id`, `fk_equipo`, `nombre_archivo`, `url_publica`, `file_id`, `placa`, `es_alternativa`, `origen` `ENUM('drive','supabase')`, `created_at`).
5. **`analisis_equipos`**: evaluación NOM-004 (`id`, `fk_equipo`, `analysis` `JSONB` con `{ riesgos, matriz }`, `created_at`).
6. **`historial_sincronizaciones` y `archivos_sincronizacion`**: bitácora de escaneos y lotes procesados desde Google Drive.
