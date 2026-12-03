import { supabase } from './supabaseClient';
import { comprimirImagen } from '../utils/imageCompressor';

/**
 * Servicios de conexión con Supabase Storage, API Drive en VPS (Docker + Redis) y Webhook n8n.
 *
 * Flujo con la API del VPS (`VITE_DRIVE_API_URL` + Bearer `VITE_DRIVE_API_TOKEN`):
 *  1) `escanearCarpetaDrive`: llama a `POST /api/evaluacion/:id/escanear` con el Bearer Token.
 *     La API escanea Drive, agrupa las imágenes y registra los grupos e imágenes directamente en Supabase.
 *  2) `obtenerUrlVisualizacionDrive`: pide la imagen a `GET /api/images/:id` con el Bearer Token
 *     y genera un ObjectURL en memoria para mostrarla en `<img>` sin guardar nada en localStorage.
 *  3) Al analizar con IA: optimiza (≤ 500 KB) y sube las fotos del grupo a Supabase Storage,
 *     y envía a n8n SIEMPRE 1 sola imagen (`placa: true` si existe, o la principal) + `nombre_ref`.
 */

const BUCKET = 'equipos-fotos';
const WEBHOOK_ANALISIS_PRE = import.meta.env.VITE_N8N_WEBHOOK_ANALISIS_PRE;
const DRIVE_API_URL = (import.meta.env.VITE_DRIVE_API_URL).replace(/\/+$/, '');
const DRIVE_API_TOKEN = (
  import.meta.env.VITE_DRIVE_API_TOKEN 
).trim();
const TIMEOUT_IA_MS = 120_000;
const META_STORAGE_KEY = 'asci_equipos_meta_v1';

export const FASES = {
  SUBIENDO: 'subiendo',
  ANALIZANDO: 'analizando',
  GUARDANDO: 'guardando',
  ESCANEANDO_DRIVE: 'escaneando_drive'
};

// Caché en memoria RAM (no localStorage) de blobs descargados desde `GET /api/images/:id`
const cacheBlobsDrive = new Map();

const headersApiDrive = (extra = {}) => ({
  ...(DRIVE_API_TOKEN ? { Authorization: `Bearer ${DRIVE_API_TOKEN}` } : {}),
  ...extra
});

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

export const obtenerProyectoActivo = (expectedUserId = null) => {
  try {
    const proyecto = JSON.parse(localStorage.getItem('proyecto_activo') || 'null');
    if (!proyecto?.evaluacion_id) return null;
    if (expectedUserId && (!proyecto.user_id || proyecto.user_id !== expectedUserId)) {
      localStorage.removeItem('proyecto_activo');
      return null;
    }
    return proyecto;
  } catch {
    return null;
  }
};

const leerMapaMeta = () => {
  try {
    return JSON.parse(localStorage.getItem(META_STORAGE_KEY) || '{}') || {};
  } catch {
    return {};
  }
};

export const obtenerMetaOpcional = (equipoId) => {
  if (!equipoId) return { identificacion: '', departamento: '' };
  const mapa = leerMapaMeta();
  const item = mapa[equipoId] || {};
  return {
    identificacion: item.identificacion || '',
    departamento: item.departamento || ''
  };
};

export const guardarMetaOpcional = (equipoId, { identificacion = '', departamento = '' } = {}) => {
  if (!equipoId) return;
  try {
    const mapa = leerMapaMeta();
    mapa[equipoId] = {
      identificacion: String(identificacion ?? '').trim(),
      departamento: String(departamento ?? '').trim()
    };
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(mapa));
  } catch {
    // Ignorar
  }
};

export const eliminarMetaOpcional = (equipoId) => {
  if (!equipoId) return;
  try {
    const mapa = leerMapaMeta();
    delete mapa[equipoId];
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(mapa));
  } catch {
    // Ignorar
  }
};

export const mensajeError = (error) => {
  if (!error) return 'Ocurrió un error inesperado.';
  if (error.code === '23503') return 'El estudio seleccionado ya no existe. Vuelve a Datos Empresariales y entra de nuevo.';
  if (error.code === '42501') return 'No tienes permisos para guardar este equipo (revisa las políticas RLS).';
  if (error.code === '23502') return 'Falta un dato obligatorio para guardar el equipo.';
  if (/failed to fetch|networkerror/i.test(error.message ?? '')) {
    return 'No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.';
  }
  return error.message || 'Ocurrió un error inesperado.';
};

const aTexto = (valor) => (typeof valor === 'string' ? valor.trim() : '');

// Recalcula `placa` y `es_alternativa` dentro de las imágenes de un grupo
export const clasificarImagenesDeGrupo = (imagenes = []) => {
  let contadorNoPlaca = 0;
  return imagenes.map((img) => {
    const nombreStr = String(img?.nombre || img?.nombre_archivo || img?.name || '');
    const esPlaca = Boolean(img?.placa) || /_placa/i.test(nombreStr);
    if (!esPlaca) contadorNoPlaca++;
    const esAlternativa = !esPlaca && contadorNoPlaca > 1;
    return {
      ...img,
      placa: esPlaca,
      es_alternativa: esAlternativa
    };
  });
};

// Regla de ahorro de tokens: elige SIEMPRE 1 sola imagen para enviar a n8n (prioridad a `placa: true`)
export const elegirImagenUnicaParaIA = (imagenes = []) => {
  if (!Array.isArray(imagenes) || imagenes.length === 0) return null;
  const clasificadas = clasificarImagenesDeGrupo(imagenes);
  const imgPlaca = clasificadas.find((img) => img.placa === true);
  return imgPlaca || clasificadas[0];
};

export const extraerNombreRefDeArchivo = (nombreArchivo = '') =>
  String(nombreArchivo)
    .trim()
    .toLowerCase()
    .replace(/(\d+(_placa)?)?\.(jpg|jpeg|png|gif|webp|svg)$/i, '')
    .replace(/_placa/gi, '')
    .replace(/\.(jpg|jpeg|png|gif|webp|svg)$/i, '')
    .replace(/[\s_-]+/g, ' ')
    .trim();

// Determina si una URL ya es una URL pública de Supabase Storage (accesible directamente por n8n y <img>)
export const esUrlPublicaSupabase = (url = '') =>
  typeof url === 'string' && url.includes('.supabase.co/storage/');

/* ------------------------------------------------------------------ */
/* API Drive en VPS (`POST /api/evaluacion/:id/escanear` y `/api/images/:id`) */
/* ------------------------------------------------------------------ */

/**
 * Envía el enlace de la carpeta de Google Drive al endpoint del VPS:
 * `POST /api/evaluacion/:id/escanear` con `Authorization: Bearer ...`.
 * La API registra los grupos e imágenes directamente en Supabase.
 */
export const escanearCarpetaDrive = async ({ url, fkEvaluacion }) => {
  if (!fkEvaluacion) throw new Error('Selecciona primero un estudio en Datos Empresariales.');

  let respuesta;
  try {
    respuesta = await fetch(`${DRIVE_API_URL}/api/evaluacion/${fkEvaluacion}/escanear`, {
      method: 'POST',
      headers: headersApiDrive({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ url: String(url || '').trim() })
    });
  } catch (error) {
    throw new Error(
      `No se pudo conectar con la API en ${DRIVE_API_URL}. Verifica tu conexión o que el contenedor Docker esté activo.`,
      { cause: error }
    );
  }

  if (respuesta.status === 401 || respuesta.status === 403) {
    const texto = await respuesta.text().catch(() => '');
    throw new Error(
      texto.includes('NO EXISTE')
        ? `El estudio #${fkEvaluacion} no existe en la base de datos de la API. Entra de nuevo al estudio desde Datos Empresariales.`
        : 'Token de autorización rechazado por la API de Drive (verifica VITE_DRIVE_API_TOKEN).'
    );
  }

  let data;
  try {
    data = await respuesta.json();
  } catch (error) {
    throw new Error('La API de Drive devolvió una respuesta no válida.', { cause: error });
  }

  if (!respuesta.ok || !data?.status) {
    throw new Error(data?.mensaje || data?.error || `Error al escanear Drive (${respuesta.status}).`);
  }

  const totalGrupos = data?.escaneo?.nescaneos ?? data?.total_grupos ?? 0;
  const nuevosRegistrados = data?.escaneo?.nescaneosregistrados ?? totalGrupos;

  return {
    totalGrupos,
    nuevosRegistrados,
    mensaje: data?.mensaje || 'Revisión exitosa'
  };
};

/**
 * Descarga una imagen de Drive a través del endpoint de la API (`GET /api/images/:id`)
 * enviando el Bearer Token, y devuelve `{ blob, objectUrl }` para mostrarla en el frontend.
 */
export const obtenerImagenDesdeApiDrive = async (imagenDbId, fileId = null) => {
  if (!imagenDbId && !fileId) return null;
  const cacheKeyId = imagenDbId ? `id:${imagenDbId}` : null;
  const cacheKeyFile = fileId ? `file:${fileId}` : null;

  if (cacheKeyFile && cacheBlobsDrive.has(cacheKeyFile)) {
    return cacheBlobsDrive.get(cacheKeyFile);
  }
  if (cacheKeyId && cacheBlobsDrive.has(cacheKeyId)) {
    return cacheBlobsDrive.get(cacheKeyId);
  }
  if (!imagenDbId) return null;

  const res = await fetch(`${DRIVE_API_URL}/api/images/${imagenDbId}`, {
    headers: headersApiDrive()
  });

  if (!res.ok) {
    throw new Error(`No se pudo obtener la imagen #${imagenDbId} desde la API (${res.status}).`);
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const entry = { blob, objectUrl, fileId, dbId: imagenDbId };
  if (cacheKeyId) cacheBlobsDrive.set(cacheKeyId, entry);
  if (cacheKeyFile) cacheBlobsDrive.set(cacheKeyFile, entry);
  return entry;
};

/**
 * Libera de la RAM (y revoca su `blob:` URL) una imagen de Drive una vez que ya fue subida a Supabase Storage.
 */
export const liberarImagenDeCacheDrive = (imagenDbId, fileId = null) => {
  const keysToCheck = [
    imagenDbId ? `id:${imagenDbId}` : null,
    fileId ? `file:${fileId}` : null
  ].filter(Boolean);

  const entradas = new Set();
  keysToCheck.forEach((k) => {
    const entry = cacheBlobsDrive.get(k);
    if (entry) entradas.add(entry);
  });

  if (entradas.size === 0) return;

  for (const [key, entry] of cacheBlobsDrive.entries()) {
    if (entradas.has(entry)) {
      cacheBlobsDrive.delete(key);
    }
  }

  entradas.forEach((entry) => {
    if (entry?.objectUrl) {
      URL.revokeObjectURL(entry.objectUrl);
    }
  });
};

/**
 * Libera todas las miniaturas `blob:` de Drive almacenadas en RAM (por ejemplo al salir de MisEquipos).
 */
export const limpiarCacheBlobsDrive = () => {
  const vistas = new Set();
  for (const entry of cacheBlobsDrive.values()) {
    if (entry?.objectUrl && !vistas.has(entry.objectUrl)) {
      vistas.add(entry.objectUrl);
      URL.revokeObjectURL(entry.objectUrl);
    }
  }
  cacheBlobsDrive.clear();
};

/**
 * Garantiza que todas las imágenes de un grupo de Drive estén optimizadas (≤ 500 KB)
 * y subidas a Supabase Storage antes de mandar la elegida a n8n y al generador de Word.
 */
export const asegurarImagenesEnSupabaseStorage = async (
  imagenesDetalle = [],
  userId,
  fkEquipo = null
) => {
  if (!userId) throw new Error('Tu sesión no es válida. Vuelve a iniciar sesión.');

  const clasificadas = clasificarImagenesDeGrupo(imagenesDetalle);
  const resultado = [];

  for (const img of clasificadas) {
    const urlActual = img.url_publica || img.url || '';

    // Si ya está en Supabase Storage, conservarla tal cual
    if (esUrlPublicaSupabase(urlActual)) {
      resultado.push({
        ...img,
        url: urlActual,
        url_publica: urlActual
      });
      continue;
    }

    // Descargar los bytes desde `GET /api/images/:id` con el Bearer Token
    const idEnTabla = img.db_id || img.id;
    const descargada = await obtenerImagenDesdeApiDrive(idEnTabla, img.file_id);
    if (!descargada?.blob) {
      throw new Error(`No se pudo descargar la imagen "${img.nombre || idEnTabla}" desde la API de Drive.`);
    }

    const archivoCrudo = new File(
      [descargada.blob],
      img.nombre || img.nombre_archivo || `drive_${idEnTabla}.jpg`,
      { type: descargada.blob.type || 'image/jpeg' }
    );
    const comprimido = await comprimirImagen(archivoCrudo);
    const [subida] = await subirImagenes([comprimido], userId);

    // Actualizar la fila existente en `equipos_imagenes` (o insertarla si faltaba en BD)
    let idPersistido = typeof idEnTabla === 'number' ? idEnTabla : null;
    if (idPersistido) {
      const { data: actualizadas } = await supabase
        .from('equipos_imagenes')
        .update({
          ...(typeof fkEquipo === 'number' ? { fk_equipo: fkEquipo } : {}),
          url_publica: subida.url_publica,
          placa: Boolean(img.placa),
          es_alternativa: Boolean(img.es_alternativa)
        })
        .eq('id', idPersistido)
        .select('id');
      if (!actualizadas || actualizadas.length === 0) {
        idPersistido = null;
      }
    }

    if (!idPersistido && typeof fkEquipo === 'number') {
      const { data: insertada } = await supabase
        .from('equipos_imagenes')
        .insert({
          fk_equipo: fkEquipo,
          nombre_archivo: img.nombre || img.nombre_archivo || subida.nombre_archivo,
          url_publica: subida.url_publica,
          file_id: img.file_id || subida.path,
          placa: Boolean(img.placa),
          es_alternativa: Boolean(img.es_alternativa),
          origen: 'supabase'
        })
        .select('id')
        .single();
      if (insertada?.id) idPersistido = insertada.id;
    }

    resultado.push({
      ...img,
      ...(idPersistido ? { id: idPersistido, db_id: idPersistido } : {}),
      url: subida.url_publica,
      url_publica: subida.url_publica
    });
  }

  return resultado;
};

/* ------------------------------------------------------------------ */
/* Supabase Storage                                                    */
/* ------------------------------------------------------------------ */

export const eliminarArchivos = async (rutas) => {
  const lista = (rutas ?? []).filter((r) => typeof r === 'string' && r.includes('/equipos/'));
  if (lista.length === 0) return;
  try {
    const { error } = await supabase.storage.from(BUCKET).remove(lista);
    if (error) console.warn('No se pudieron eliminar archivos huérfanos del bucket:', error);
  } catch (error) {
    console.warn('No se pudieron eliminar archivos huérfanos del bucket:', error);
  }
};

export const subirImagenes = async (archivos, userId) => {
  if (!userId) throw new Error('Tu sesión no es válida. Vuelve a iniciar sesión.');

  const subidas = [];
  try {
    for (const archivo of archivos) {
      const nombreArchivo = `${Date.now()}_${crypto.randomUUID().slice(0, 8)}.jpg`;
      const path = `${userId}/equipos/${nombreArchivo}`;

      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(path, archivo, { contentType: 'image/jpeg', upsert: false });
      if (error) throw error;

      subidas.push({
        path,
        nombre_archivo: nombreArchivo,
        url_publica: supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
      });
    }
    return subidas;
  } catch (error) {
    await eliminarArchivos(subidas.map((s) => s.path));
    throw new Error(`No se pudieron subir las imágenes: ${mensajeError(error)}`, { cause: error });
  }
};

/* ------------------------------------------------------------------ */
/* Webhook n8n · Análisis con IA                                       */
/* ------------------------------------------------------------------ */

export const analizarConIA = async ({ imagenes, datos_usuario }) => {
  if (!WEBHOOK_ANALISIS_PRE) {
    throw new Error('No está configurada la variable VITE_N8N_WEBHOOK_ANALISIS_PRE en el archivo .env.');
  }

  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), TIMEOUT_IA_MS);

  let respuesta;
  try {
    respuesta = await fetch(WEBHOOK_ANALISIS_PRE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imagenes,
        datos_usuario: {
          nombre: aTexto(datos_usuario?.nombre),
          descripcion: aTexto(datos_usuario?.descripcion)
        }
      }),
      signal: controlador.signal
    });
  } catch (error) {
    console.error('Error al contactar el webhook de análisis IA:', error);
    throw new Error(
      error.name === 'AbortError'
        ? 'La IA tardó demasiado en responder. Inténtalo de nuevo.'
        : 'No se pudo conectar con el servidor de IA (error de red o SSL).',
      { cause: error }
    );
  } finally {
    clearTimeout(temporizador);
  }

  if (!respuesta.ok) {
    console.error('El webhook de análisis IA respondió con estado HTTP', respuesta.status);
    throw new Error(`El servidor de IA respondió con un error (${respuesta.status}).`);
  }

  let datos;
  try {
    datos = await respuesta.json();
  } catch (error) {
    throw new Error('La respuesta de la IA no es un JSON válido.', { cause: error });
  }

  let resultado = Array.isArray(datos) ? datos[0] : datos;
  const rawOpenAi = resultado?.output?.[0]?.content?.[0]?.text;
  if (rawOpenAi !== undefined) {
    resultado =
      typeof rawOpenAi === 'string'
        ? JSON.parse(rawOpenAi.replace(/```json|```/gi, '').trim())
        : rawOpenAi;
  }

  if (resultado?.error) {
    throw new Error(resultado.error);
  }

  const nombre = aTexto(resultado?.nombre);
  const descripcion = aTexto(resultado?.descripcion);

  if (!nombre || !descripcion) {
    throw new Error('La IA respondió sin nombre o sin descripción del equipo.');
  }

  const riesgos =
    resultado?.riesgos && typeof resultado.riesgos === 'object' ? resultado.riesgos : {};
  const matriz = Array.isArray(resultado?.matriz) ? resultado.matriz : [];

  return { nombre, descripcion, riesgos, matriz };
};

/* ------------------------------------------------------------------ */
/* Base de datos · `equipos` + `equipos_imagenes` + `analisis_equipos` */
/* ------------------------------------------------------------------ */

const insertarEquipo = async ({
  fkEvaluacion,
  nombre,
  nombreRef = null,
  descripcion,
  imagenes,
  riesgos,
  matriz,
  identificacion = '',
  departamento = ''
}) => {
  const imagenesClasificadas = clasificarImagenesDeGrupo(imagenes);

  const { data: equipo, error: errorEquipo } = await supabase
    .from('equipos')
    .insert({
      fk_evaluacion: fkEvaluacion,
      nombre_equipo: nombre,
      nombre_ref: nombreRef || imagenesClasificadas[0]?.nombre_archivo || null,
      descripcion_equipo: descripcion,
      folio: identificacion.trim() || null,
      area: departamento.trim() || null,
      llenado: true,
      analisado: true,
      aprobado: false
    })
    .select('id')
    .single();
  if (errorEquipo) throw errorEquipo;

  const { error: errorImagenes } = await supabase.from('equipos_imagenes').insert(
    imagenesClasificadas.map((img) => ({
      fk_equipo: equipo.id,
      nombre_archivo: img.nombre_archivo,
      url_publica: img.url_publica,
      file_id: img.file_id || img.path,
      placa: Boolean(img.placa),
      es_alternativa: Boolean(img.es_alternativa),
      origen: img.origen === 'drive' ? 'drive' : 'supabase'
    }))
  );

  if (errorImagenes) {
    await supabase.from('equipos').delete().eq('id', equipo.id);
    throw errorImagenes;
  }

  const { error: errorAnalisis } = await supabase.from('analisis_equipos').insert({
    fk_equipo: equipo.id,
    analysis: {
      riesgos: riesgos || {},
      matriz: Array.isArray(matriz) ? matriz : []
    }
  });

  if (errorAnalisis) {
    await supabase.from('equipos').delete().eq('id', equipo.id);
    throw errorAnalisis;
  }

  return equipo;
};

const validarEntrada = ({ archivos, userId, fkEvaluacion }) => {
  if (!fkEvaluacion) throw new Error('No hay un estudio activo. Entra a un estudio desde Datos Empresariales.');
  if (!userId) throw new Error('Tu sesión no es válida. Vuelve a iniciar sesión.');
  if (!archivos || archivos.length < 1) throw new Error('Agrega al menos una fotografía del equipo.');
};

export const registrarConIA = async ({
  archivos,
  userId,
  fkEvaluacion,
  nombre = '',
  descripcion = '',
  identificacion = '',
  departamento = '',
  onFase
}) => {
  validarEntrada({ archivos, userId, fkEvaluacion });

  onFase?.(FASES.SUBIENDO);
  const subidasRaw = await subirImagenes(archivos, userId);

  const imagenes = clasificarImagenesDeGrupo(
    subidasRaw.map((s, idx) => ({
      ...s,
      nombre: archivos[idx]?.name || s.nombre_archivo
    }))
  );

  const nombreRefInferido =
    extraerNombreRefDeArchivo(archivos[0]?.name || '') ||
    extraerNombreRefDeArchivo(archivos[1]?.name || '');
  const nombreParaIA = aTexto(nombre) || nombreRefInferido;
  const imagenElegidaIA = elegirImagenUnicaParaIA(imagenes) || imagenes[0];

  try {
    onFase?.(FASES.ANALIZANDO);
    const resultadoIA = await analizarConIA({
      imagenes: [imagenElegidaIA.url_publica],
      datos_usuario: { nombre: nombreParaIA, descripcion }
    });

    onFase?.(FASES.GUARDANDO);
    const equipo = await insertarEquipo({
      fkEvaluacion,
      nombre: resultadoIA.nombre,
      nombreRef: nombreRefInferido || imagenes[0]?.nombre_archivo,
      descripcion: resultadoIA.descripcion,
      imagenes,
      riesgos: resultadoIA.riesgos,
      matriz: resultadoIA.matriz,
      identificacion,
      departamento
    });

    guardarMetaOpcional(equipo.id, { identificacion, departamento });

    return {
      id: equipo.id,
      nombre: resultadoIA.nombre,
      descripcion: resultadoIA.descripcion,
      riesgos: resultadoIA.riesgos,
      matriz: resultadoIA.matriz
    };
  } catch (error) {
    await eliminarArchivos(imagenes.map((img) => img.path));
    throw error.code ? new Error(mensajeError(error), { cause: error }) : error;
  }
};
