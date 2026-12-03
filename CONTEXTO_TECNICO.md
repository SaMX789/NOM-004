# Documentación Técnica — ASCI-NOM-004

Documento de referencia del proyecto **ASCI-NOM-004**, aplicación web para el levantamiento fotográfico, evaluación de riesgos de maquinaria y generación de programas de seguridad conforme a la **NOM-004-STPS-1999**.

---

## 1. Stack tecnológico y comandos

- **Frontend:** React 19 (`^19.2.8`), React Router DOM 7 (`^7.18.4`), Vite 8 (`^8.3.0`), Tailwind CSS 4 (`^4.3.3`).
- **Compresión y almacenamiento cliente:** `browser-image-compression` (`^2.0.2`), `localforage` (`^1.10.0`).
- **Backend as a Service:** Supabase (`@supabase/supabase-js ^2.117.2`) para Auth (Google OAuth), PostgreSQL y Storage.
- **Servicios externos:**
  - **API Google Drive (VPS):** escaneo de carpetas de Drive y proxy autenticado para descarga de imágenes.
  - **n8n:** webhooks para análisis visual/normativo con IA y generación server-side del documento Word (`.doc`).
- **Calidad de código y despliegue:** ESLint 10 (`eslint-plugin-react-hooks`, `babel-plugin-react-compiler`), `Dockerfile` y `docker-compose.yml`.

### Scripts disponibles (`package.json`)

| Comando | Descripción |
| :--- | :--- |
| `npm run dev` | Inicia el servidor de desarrollo Vite y abre el navegador (`vite --open`). |
| `npm run start` | Inicia Vite sin abrir el navegador. |
| `npm run build` | Genera el bundle de producción en `dist/`. |
| `npm run preview` | Previsualiza localmente el build de producción. |
| `npm run lint` | Ejecuta ESLint sobre todo el proyecto (`eslint .`). |

---

## 2. Variables de entorno (`.env`)

| Variable | Uso | Módulo que la consume |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | URL del proyecto Supabase. | `src/services/supabaseClient.js` |
| `VITE_SUPABASE_ANON_KEY` | Llave pública `anon` de Supabase. | `src/services/supabaseClient.js` |
| `VITE_DRIVE_API_URL` | URL base de la API de Google Drive en el VPS. | `src/services/equiposService.js` |
| `VITE_DRIVE_API_TOKEN` | Token Bearer para autenticar peticiones contra el VPS. | `src/services/equiposService.js` |
| `VITE_N8N_WEBHOOK_ANALISIS_PRE` | Webhook de n8n para análisis visual + matriz NOM-004 (`nombre`, `descripcion`, `riesgos`, `matriz`). | `src/services/equiposService.js` |
| `VITE_N8N_GENERATE_DOC_URL` | Webhook de n8n que consulta Supabase y genera el documento `.doc`. | `src/services/n8nService.js` |
| `VITE_N8N_WEBHOOK_SECRET` | *(Opcional)* Secreto enviado en el header `X-Webhook-Secret` hacia n8n. | `src/services/n8nService.js` |

> **Nota de compatibilidad:** `src/services/n8nService.js` mantiene soporte legado para `VITE_N8N_PRE_ANALYSIS_URL`, `VITE_N8N_DEEP_ANALYSIS_URL` y `VITE_N8N_ANALYSIS_URL`, aunque el flujo activo unificado utiliza `VITE_N8N_WEBHOOK_ANALISIS_PRE` y `VITE_N8N_GENERATE_DOC_URL`.

---

## 3. Estructura del repositorio

```text
ASCI-NOM-004/
├── CONTEXTO_TECNICO.md          # Esta documentación técnica
├── package.json
├── vite.config.js
├── eslint.config.js
├── Dockerfile / docker-compose.yml
├── docs/                        # Carpeta local ignorada en git (esquema SQL y exports JSON de n8n)
└── src/
    ├── main.jsx
    ├── App.jsx                  # Enrutador principal y layout (Navbar + Routes + Footer)
    ├── index.css
    ├── context/
    │   └── AuthContext.jsx      # Sesión Google OAuth vía Supabase, userId y limpieza de localStorage
    ├── constants/
    │   └── alertas.js           # Catálogo centralizado de mensajes para NotificationToast
    ├── utils/
    │   └── imageCompressor.js   # Compresión en navegador (≤ 500 KB, máx. 1280 px, JPEG)
    ├── services/
    │   ├── supabaseClient.js    # Instancia de Supabase (persistSession, autoRefreshToken)
    │   ├── dbService.js         # CRUD de clientes, evaluaciones, equipos, imágenes, análisis y __DRIVE_POOL__
    │   ├── equiposService.js    # Integración con API Drive (VPS), caché RAM de blobs, subida a Storage y webhook IA
    │   └── n8nService.js        # Cliente HTTP para webhooks de n8n (generación de Word y utilidades)
    ├── pages/
    │   ├── Landing.jsx          # Página de inicio pública (/)
    │   ├── About004.jsx         # Información sobre la NOM-004 (/sobre-nom004)
    │   ├── Formulario.jsx       # Orquestador de clientes y estudios (/formulario)
    │   ├── Analisisdatos.jsx    # Captura 1×1 con IA e importación masiva desde Drive (/analisis-datos)
    │   └── MisEquipos.jsx       # Orquestador de borradores, cola IA y exportación Word (/mis-equipos)
    └── components/
        ├── Navbar.jsx
        ├── Footer.jsx
        ├── ProtectedRoute.jsx   # Guardia de rutas autenticadas
        ├── NotificationToast.jsx
        ├── clientes/            # Módulos del dashboard de clientes y estudios
        │   ├── DashboardClientes.jsx
        │   ├── FormularioCliente.jsx
        │   ├── ModalNuevoEstudio.jsx
        │   ├── TarjetaCliente.jsx
        │   └── clientesHelpers.js
        └── mis-equipos/         # Módulos de organización, análisis y exportación
            ├── EncabezadoMisEquipos.jsx
            ├── BarraProgresoCola.jsx
            ├── EstadosMisEquipos.jsx
            ├── ZonaGruposBorrador.jsx
            ├── TarjetaGrupoBorrador.jsx
            ├── PanelImagenesDrive.jsx
            ├── ListaEquiposCompletados.jsx
            ├── BarraLateralDeslizable.jsx
            ├── ModalConfirmarEliminacion.jsx
            ├── VisorImagenAmpliada.jsx
            ├── PieNavegacionMisEquipos.jsx
            ├── Icono.jsx
            ├── equiposHelpers.js
            └── hooks/
                ├── useAtajosPanel.js                # Cierre con Escape y bloqueo de scroll
                ├── useCargaEquipos.js               # Carga inicial, deduplicación y descarga concurrente de Drive
                ├── useSincronizarImagenesStorage.js # Reemplaza blob: por URL Storage y libera RAM
                ├── useArrastrarImagenes.js          # Drag & Drop, auto-scroll, mover y devolver a bandeja
                ├── useEdicionGrupos.js              # Alta (+), edición local, guardado y borrado de grupos
                ├── useColaAnalisis.js               # Cola secuencial 1×1 con subida a Storage e IA
                └── useExportarWord.js               # Migración preventiva de URLs y descarga del .doc
```

---

## 4. Rutas y autenticación

Definidas en `src/App.jsx`:

| Ruta | Acceso | Página | Propósito |
| :--- | :--- | :--- | :--- |
| `/` | Pública | `Landing.jsx` | Presentación del sistema. |
| `/sobre-nom004` | Pública | `About004.jsx` | Marco normativo NOM-004-STPS-1999. |
| `/formulario` | Protegida (`ProtectedRoute`) | `Formulario.jsx` | Gestión de clientes (centros de trabajo) y estudios. |
| `/analisis-datos` | Protegida (`ProtectedRoute`) | `Analisisdatos.jsx` | Registro individual 1×1 o escaneo de carpeta Google Drive. |
| `/mis-equipos` | Protegida (`ProtectedRoute`) | `MisEquipos.jsx` | Organización de borradores, análisis IA en cola y exportación a Word. |

- `AuthContext.jsx` gestiona la sesión con Google OAuth a través de Supabase (`persistSession: true`, `autoRefreshToken: true`, `detectSessionInUrl: true`), expone `userId` y limpia las claves de `localStorage` asociadas al estudio activo cuando el usuario cierra sesión o cambia de cuenta.

---

## 5. Flujo funcional de punta a punta

### Paso 1 · Clientes y Estudios (`/formulario`)
1. `Formulario.jsx` obtiene los clientes del usuario autenticado (`userId`) junto con sus estudios y un resumen liviano de sus equipos (`evaluaciones_norma04(*, equipos(id, nombre_ref, llenado, analisado, aprobado))`) en una sola consulta.
2. El progreso de cada estudio (`TarjetaCliente.jsx` + `clientesHelpers.js`) se deriva dinámicamente ignorando el contenedor interno `__DRIVE_POOL__`:
   - `Sin equipos`: `0` equipos reales.
   - `En borrador (N)`: equipos sin analizar.
   - `X/Y analizados`: avance parcial.
   - `Completado`: todos los equipos con `aprobado = true`.
3. En `FormularioCliente.jsx`, la vista previa del logotipo utiliza `URL.createObjectURL` (revocado al cambiar o desmontar). Si se reemplaza o elimina un logotipo existente, `eliminarLogoStorage` borra el archivo previo del bucket `equipos-fotos`.
4. `ModalNuevoEstudio.jsx` crea registros en `evaluaciones_norma04` y actualiza el estado local en memoria sin recargar todo el dashboard.
5. Al entrar a un estudio, se guarda `proyecto_activo` (`user_id`, `cliente_id`, `evaluacion_id`, `titulo_proyecto`, `razon_social`) y los datos generales de la empresa en `localStorage`, y se navega a `/analisis-datos`.

---

### Paso 2 · Captura individual o importación desde Drive (`/analisis-datos`)

#### Vía A · Registro individual 1×1 con IA (`registrarConIA`)
1. El usuario sube **1 o 2 fotografías** (vista general del equipo y/o placa de datos).
2. `imageCompressor.js` comprime cada imagen en el navegador a `≤ 500 KB`, máx. `1280 px` y formato `image/jpeg`.
3. `subirImagenes` las almacena en Supabase Storage bajo `equipos-fotos/{userId}/equipos/{timestamp}_{uuid8}.jpg` (con rollback si un paso posterior falla).
4. React envía las URLs públicas y `{ nombre, descripcion }` opcionales a **`VITE_N8N_WEBHOOK_ANALISIS_PRE`** (`analizarConIA`, timeout 120 s).
5. n8n devuelve `{ nombre, descripcion, riesgos, matriz }`. React inserta en:
   - `equipos` (`llenado: true`, `analisado: true`, `aprobado: false`)
   - `equipos_imagenes` (`origen: 'supabase'`)
   - `analisis_equipos` (`analysis: { riesgos, matriz }`)
   El equipo queda listo en **Completados**.

#### Vía B · Importación masiva desde Google Drive (`escanearCarpetaDrive`)
1. El usuario ingresa la URL o ID de una carpeta de Google Drive.
2. React invoca `POST ${VITE_DRIVE_API_URL}/api/evaluacion/:id/escanear` con `Authorization: Bearer ${VITE_DRIVE_API_TOKEN}` y `{ url }`.
3. La API del VPS escanea la carpeta, agrupa automáticamente las fotografías por nombre base, detecta placas (`_placa`), registra la sincronización en `historial_sincronizaciones` / `archivos_sincronizacion` y crea en Supabase los borradores (`equipos` con `analisado: false`) e `equipos_imagenes` (`origen: 'drive'`, `file_id`), **sin subir aún archivos a Supabase Storage**.
4. Al concluir, React redirige a `/mis-equipos`.

---

### Paso 3 · Organización, edición y análisis de borradores (`/mis-equipos`)

`MisEquipos.jsx` actúa como orquestador ligero que conecta 7 hooks especializados en `src/components/mis-equipos/hooks/`:

1. **Carga progresiva y caché en RAM (`useCargaEquipos.js`):**
   - Consulta `dbService.obtenerPorEvaluacion(fkEvaluacion)`. Separa los equipos visibles en **Grupos en borrador** (`!analisado`) y **Completados** (`analisado`), ocultando el contenedor interno `__DRIVE_POOL__`.
   - Muestra las tarjetas de inmediato (con `GruposBorradorSkeleton` mientras responde Supabase).
   - La bandeja izquierda (`PanelImagenesDrive.jsx`) agrupa las fotos de Drive disponibles y las deduplica por `claveUnicaImagen` (priorizando `file_id` > `db_id` > `id`).
   - Las miniaturas con `origen: 'drive'` sin URL pública en Storage se descargan en segundo plano con un pool de **4 workers concurrentes** (`GET ${VITE_DRIVE_API_URL}/api/images/:id`), cacheando `blob:` URLs en `cacheBlobsDrive` (`equiposService.js`) y liberándolas al salir de la página (`limpiarCacheBlobsDrive`).
2. **Drag & Drop y persistencia (`useArrastrarImagenes.js`):**
   - Permite arrastrar fotos desde `PanelImagenesDrive` hacia las 2 ranuras de cualquier grupo borrador (`TarjetaGrupoBorrador.jsx`), o mover fotos entre grupos, con auto-scroll suave a menos de `120 px` del borde superior/inferior del viewport.
   - Al soltar una foto en un grupo, `dbService.moverImagenAGrupo` actualiza `fk_equipo` (o inserta la fila en `equipos_imagenes` si aún no existía para grupos creados manualmente con `+`).
   - Al quitar una foto de un grupo con `✕`, `dbService.devolverImagenABandejaDrive` la reasigna al contenedor `__DRIVE_POOL__` en base de datos, evitando que siga ligada al grupo o aparezca por error en el Word.
3. **Alta, edición y eliminación (`useEdicionGrupos.js`):**
   - El botón `+` crea un grupo vacío al inicio de la lista (`dbService.crearEquipoVacio`).
   - Al eliminar un grupo borrador (`ModalConfirmarEliminacion.jsx`), sus fotos aún en Drive se devuelven a `__DRIVE_POOL__` para que no se pierdan; las fotos ya subidas a Supabase Storage se eliminan del bucket.
   - `BarraLateralDeslizable.jsx` permite editar ficha técnica, folio, área, evaluación de riesgos (`a1`–`c2`) y matriz NOM-004 en cualquier momento.
4. **Cola secuencial de análisis 1×1 (`useColaAnalisis.js` + `useSincronizarImagenesStorage.js`):**
   - Se puede analizar un solo grupo o ejecutar la cola completa (`Analizar todo`).
   - `asegurarImagenesEnSupabaseStorage`: para cada grupo procesado, descarga las fotos que aún estén en Drive, las comprime a `≤ 500 KB`, las sube a `equipos-fotos/{userId}/equipos/...` y actualiza (o inserta) su `url_publica` y `origen = 'supabase'` en `equipos_imagenes`.
   - `useSincronizarImagenesStorage`: sustituye las `blob:` URLs en el estado de React por las URLs públicas de Supabase Storage y llama a `liberarImagenDeCacheDrive` (`URL.revokeObjectURL`) para liberar memoria RAM durante lotes grandes.
   - `elegirImagenUnicaParaIA`: selecciona **1 sola fotografía** por grupo (priorizando `placa: true`) para ahorrar tokens y la envía a `analizarConIA` (`VITE_N8N_WEBHOOK_ANALISIS_PRE`).
   - Guarda `nombre_equipo`, `descripcion_equipo`, `folio`, `area`, marca `llenado = true` y `analisado = true`, inserta en `analisis_equipos` y traslada el equipo a **Completados**.

---

### Paso 4 · Exportación a Word `.doc` (`useExportarWord.js` + `n8nService.js`)

1. Al pulsar **Exportar a Word**, `useExportarWord` revisa si algún equipo completado conserva imágenes heredadas sin `url_publica` en Supabase Storage; de ser así, las migra automáticamente antes de generar el documento.
2. Envía un payload ligero a **`VITE_N8N_GENERATE_DOC_URL`** (`generarDocumentoWord`):
   ```json
   {
     "evaluacion_id": 10,
     "user_id": "uuid-del-usuario"
   }
   ```
   *(El navegador ya no convierte fotografías a Base64 ni construye payloads pesados, permitiendo exportar estudios con cientos de equipos sin saturar memoria.)*
3. n8n consulta directamente a Supabase, descarga las fotografías en servidor y devuelve el binario `application/msword`.
4. React descarga el archivo como `Programa_Seguridad_Maquinaria_NOM004.doc` y ejecuta `dbService.marcarAprobados(ids)` para marcar `aprobado = true` en los equipos exportados.

---

## 6. Integración con servicios externos (VPS y n8n)

### API Google Drive (VPS)
- `POST ${VITE_DRIVE_API_URL}/api/evaluacion/:id/escanear` — body `{ "url": "..." }`, header `Authorization: Bearer ${VITE_DRIVE_API_TOKEN}`.
- `GET ${VITE_DRIVE_API_URL}/api/images/:id` — devuelve el binario de la imagen (identificador `id` de `equipos_imagenes` o `file_id` de Drive) con header `Authorization: Bearer ...`.

### Webhooks de n8n (exports de referencia local en `docs/`)

1. **Análisis IA NOM-004 (`docs/Webhook.txt` → `VITE_N8N_WEBHOOK_ANALISIS_PRE`):**
   - **Entrada (`POST` JSON):**
     ```json
     {
       "imagenes": ["https://<proyecto>.supabase.co/storage/v1/object/public/equipos-fotos/..."],
       "datos_usuario": { "nombre": "...", "descripcion": "..." }
     }
     ```
   - **Salida JSON:** `{ "nombre", "descripcion", "riesgos": { "a1": { "presente", "observacion" }, ..., "c2": { ... } }, "matriz": [{ "riesgo", "tipo_daño", "gravedad", "probabilidad", "valor", "nivel" }] }`.
   - **Estado:** *stateless*; React persiste el resultado en Supabase.

2. **Generador de Documento Word (`docs/Word.txt` → `VITE_N8N_GENERATE_DOC_URL`):**
   - **Flujo en n8n:** `Webhook2` → `Consultar Evaluacion Supabase` (nodo **Postgres**) → `Code in HTML1` → `Convert to File1` → `Respond to Webhook4`.
   - **Entrada (`POST` JSON):** `{ "evaluacion_id": <number>, "user_id": "<uuid opcional>" }`.
   - **Consulta Postgres:** obtiene datos del cliente (`clientes`), evaluación (`evaluaciones_norma04`), equipos completados (`analisado = true` y `nombre_ref <> '__DRIVE_POOL__'`), sus imágenes (`equipos_imagenes`) y el último registro de `analisis_equipos`.
   - **Configuración recomendada del nodo Postgres en n8n (Supabase):**
     - Conexión mediante **Session Pooler** (puerto `5432`, IPv4 compatible).
     - SSL habilitado con **Ignore SSL Issues (Insecure)** activado (evita `self-signed certificate in certificate chain` con el pooler de Supabase).
     - **Maximum Number of Connections:** `10`.
   - **Procesamiento de imágenes (`Code in HTML1`):** descarga URLs únicas en lotes concurrentes de `10`, valida cabecera `Content-Type: image/*`, incluye respaldo `lh3.googleusercontent.com/d/<ID>=w1200` para links heredados de `drive.google.com/file/d/<ID>` e incrusta las imágenes en Base64 dentro del documento `Norma004.doc`.

---

## 7. Base de datos (Supabase PostgreSQL) y Storage

Referencia DDL completa local: `docs/nom_004.txt` (esquema `public`, PKs `integer` con secuencia salvo `clientes.user_id` que es `uuid`).

### Tablas principales

| Tabla | Columnas clave | Propósito |
| :--- | :--- | :--- |
| `clientes` | `id`, `user_id`, `logo_url`, `razon_social`, `domicilio`, `rfc` (`UNIQUE`), `rama_industrial`, `num_trabajadores`, `turnos_horarios`, `elaborado_por`, `especialista_ing`, `registro_stps` | Datos generales de cada empresa/centro de trabajo. |
| `evaluaciones_norma04` | `id`, `fk_cliente`, `titulo_proyecto`, `fecha_creacion` | Estudios NOM-004 pertenecientes a un cliente. |
| `equipos` | `id`, `fk_evaluacion`, `nombre_equipo`, `nombre_ref`, `descripcion_equipo`, `folio`, `area`, `llenado`, `analisado`, `aprobado`, `fecha_insercion` | Equipos/grupos de un estudio (y contenedor oculto `__DRIVE_POOL__`). |
| `equipos_imagenes` | `id`, `fk_equipo` (`NOT NULL`), `nombre_archivo`, `url_publica`, `file_id`, `placa`, `es_alternativa`, `origen` (`'drive' \| 'supabase'`), `created_at` | Evidencia fotográfica ligada a cada equipo. |
| `analisis_equipos` | `id`, `fk_equipo`, `analysis` (`JSONB` con `{ riesgos, matriz }`), `created_at` | Resultado del análisis de riesgos NOM-004. |
| `historial_sincronizaciones` | `id`, `fk_evaluacion`, `estado`, `total_archivos`, `archivos_procesados`, `detalles_error`, `fecha_finalizacion` | Bitácora de escaneos de carpetas de Google Drive. |
| `archivos_sincronizacion` | `id`, `fk_sincronizacion`, `fk_imagen`, `nombre_archivo`, `estado`, `detalles_error` | Detalle por archivo procesado en cada sincronización. |

### Supabase Storage — Bucket `equipos-fotos`

Todos los activos de usuario se almacenan en el bucket público **`equipos-fotos`** segregados por `userId`:

- **Logotipos de clientes:** `{userId}/logos/...` (reemplazados y limpiados por `eliminarLogoStorage` en `clientesHelpers.js`).
- **Fotografías de equipos:** `{userId}/equipos/{timestamp}_{uuid8}.jpg` (comprimidas en cliente antes de subir; eliminadas en `dbService.eliminarEquipo` cuando pertenecen a Storage).

---

## 8. Decisiones técnicas y consideraciones de mantenimiento

1. **Contenedor oculto `__DRIVE_POOL__` (`dbService.js`):**
   - Actualmente `equipos_imagenes.fk_equipo` es `NOT NULL` y la tabla no posee `fk_evaluacion`. Para permitir devolver fotos a la bandeja (`✕`) o borrar grupos borrador sin perder imágenes de Drive ni requerir cambios inmediatos en el backend del VPS, se usa una fila reservada en `equipos` con `nombre_ref = '__DRIVE_POOL__'` y `analisado = false`.
   - Esta fila se excluye explícitamente en la UI (`useCargaEquipos.js`), en los indicadores de progreso (`clientesHelpers.js`) y en la consulta SQL de exportación Word (`docs/Word.txt`).
   - **Evolución futura recomendada:** si en una iteración posterior se coordina el cambio con la API del VPS, puede migrarse el esquema para agregar `fk_evaluacion` a `equipos_imagenes` y permitir `fk_equipo NULL`, eliminando la necesidad de esta fila contenedora.
2. **Rendimiento de UI y memoria en estudios grandes:**
   - Se evita `backdrop-blur` anidado sobre listas repetidas de `TarjetaGrupoBorrador` (previniendo destellos/cuadros blancos en Chromium al hacer scroll) y se usa `decoding="async"` en las miniaturas.
   - Las `blob:` URLs descargadas del VPS se revocan tan pronto como las fotos se suben a Supabase Storage (`liberarImagenDeCacheDrive`) y al desmontar `/mis-equipos` (`limpiarCacheBlobsDrive`).
3. **Respaldo local de metadatos:**
   - `equiposService.js` mantiene `asci_equipos_meta_v1` en `localStorage` como respaldo secundario de `folio` (`identificacion`) y `area` (`departamento`), además de la persistencia principal en Supabase.
4. **Archivos de referencia no versionados:**
   - `.gitignore` excluye `docs/` y `*.txt` para no subir al repositorio respaldos locales de esquemas o webhooks con URLs/credenciales internas (`docs/nom_004.txt`, `docs/Webhook.txt`, `docs/Word.txt`).
