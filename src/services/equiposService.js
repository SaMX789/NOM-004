import { supabase } from './supabaseClient';
import { comprimirImagen } from '../utils/imageCompressor';

/**
 * Registro y análisis de equipos (Supabase Storage + tablas `equipos`, `equipos_imagenes`, `analisis_equipos` + API Drive + webhook n8n).
 *
 * Reglas de optimización y tokens:
 *  - Los grupos escaneados desde Google Drive se previsualizan y reacomodan en local (sin subir nada a Supabase todavía).
 *  - Recién al confirmar ("Analizar con IA"), las fotos del grupo se optimizan (≤ 500 KB) y se suben a Supabase Storage.
 *  - A n8n (OpenAI) se envía SIEMPRE 1 sola imagen por equipo:
 *      • Si el grupo tiene una foto con `placa: true`, se envía SOLO la foto de la placa + `nombre_ref` en `datos_usuario.nombre` (~3 tokens).
 *      • Si no tiene placa, se envía SOLO la primera foto principal (`placa: false, es_alternativa: false`) + `nombre_ref`.
 */

const BUCKET = 'equipos-fotos';
const WEBHOOK_ANALISIS_PRE = import.meta.env.VITE_N8N_WEBHOOK_ANALISIS_PRE;
const DRIVE_API_URL = (import.meta.env.VITE_DRIVE_API_URL || 'http://localhost:3000').replace(/\/+$/, '');
const TIMEOUT_IA_MS = 120_000;
const META_STORAGE_KEY = 'asci_equipos_meta_v1';
const DRIVE_CACHE_KEY = 'asci_drive_lote_v1';

export const FASES = {
  SUBIENDO: 'subiendo',
  ANALIZANDO: 'analizando',
  GUARDANDO: 'guardando',
  ESCANEANDO_DRIVE: 'escaneando_drive'
};

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

// Proyecto/estudio activo que guarda Datos Empresariales al presionar "Continuar / Entrar".
// Si se proporciona `expectedUserId` y el proyecto guardado pertenece a otra cuenta, se descarta.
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

// Persistencia ligera de metadatos opcionales de referencia (Identificación y Área) por equipo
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
    // Ignorar errores de almacenamiento local
  }
};

export const eliminarMetaOpcional = (equipoId) => {
  if (!equipoId) return;
  try {
    const mapa = leerMapaMeta();
    delete mapa[equipoId];
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(mapa));
  } catch {
    // Ignorar errores de almacenamiento local
  }
};

/* ------------------------------------------------------------------ */
/* Caché local del lote de Drive (para revisar/reacomodar antes de BD) */
/* ------------------------------------------------------------------ */

const claveScopeDrive = (userId, fkEvaluacion) => `${userId || 'anon'}_${fkEvaluacion || 'none'}`;

const leerMapaDrive = () => {
  try {
    return JSON.parse(localStorage.getItem(DRIVE_CACHE_KEY) || '{}') || {};
  } catch {
    return {};
  }
};

export const obtenerLoteDriveLocal = (userId, fkEvaluacion) => {
  if (!userId || !fkEvaluacion) return null;
  const mapa = leerMapaDrive();
  return mapa[claveScopeDrive(userId, fkEvaluacion)] || null;
};

export const guardarLoteDriveLocal = (userId, fkEvaluacion, { drivePool = [], borradoresLocales = [], folderId = null } = {}) => {
  if (!userId || !fkEvaluacion) return;
  try {
    const mapa = leerMapaDrive();
    const key = claveScopeDrive(userId, fkEvaluacion);
    mapa[key] = {
      folderId: folderId ?? mapa[key]?.folderId ?? null,
      drivePool,
      borradoresLocales,
      updatedAt: Date.now()
    };
    localStorage.setItem(DRIVE_CACHE_KEY, JSON.stringify(mapa));
  } catch {
    // Ignorar errores de cuota en localStorage
  }
};

// Recalcula `placa` y `es_alternativa` dentro de las imágenes de un grupo según lo que determinó la API / nombre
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

// Elige SIEMPRE 1 sola imagen para enviar a n8n (prioridad absoluta a `placa: true` para ahorrar tokens)
export const elegirImagenUnicaParaIA = (imagenes = []) => {
  if (! Array.isArray(imagenes) || imagenes.length === 0) return null;
  const clasificadas = clasificarImagenesDeGrupo(imagenes);
  const imgPlaca = clasificadas.find((img) => img.placa === true);
  return imgPlaca || clasificadas[0];
};

// Extrae un nombre_ref limpio a partir del nombre de archivo si no venía de un grupo de Drive
export const extraerNombreRefDeArchivo = (nombreArchivo = '') =>
  String(nombreArchivo)
    .trim()
    .toLowerCase()
    .replace(/(\d+(_placa)?)?\.(jpg|jpeg|png|gif|webp|svg)$/i, '')
    .replace(/_placa/gi, '')
    .replace(/\.(jpg|jpeg|png|gif|webp|svg)$/i, '')
    .replace(/[\s_-]+/g, ' ')
    .trim();

/**
 * Llama a la API local (`POST /api/escanear`) para leer la carpeta de Google Drive
 * y separar las imágenes en grupos preliminares sin subir nada a Supabase todavía.
 */
export const escanearCarpetaDrive = async ({ url, fkEvaluacion, userId }) => {
  if (!fkEvaluacion) throw new Error('Selecciona primero un estudio en Datos Empresariales.');
  if (!userId) throw new Error('Tu sesión no es válida. Vuelve a iniciar sesión.');

  let respuesta;
  let baseUrlActiva = DRIVE_API_URL;
  const candidatosUrl = Array.from(
    new Set([
      DRIVE_API_URL,
      DRIVE_API_URL.replace('localhost', '127.0.0.1'),
      'http://127.0.0.1:3000',
      'http://localhost:3000'
    ])
  );

  let ultimoErrorRed = null;
  for (const base of candidatosUrl) {
    try {
      respuesta = await fetch(`${base}/api/escanear`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: String(url || '').trim(), id_evaluacion: fkEvaluacion })
      });
      baseUrlActiva = base;
      ultimoErrorRed = null;
      break;
    } catch (error) {
      ultimoErrorRed = error;
    }
  }

  if (ultimoErrorRed || !respuesta) {
    throw new Error(
      `No se pudo conectar con la API de Drive en ${DRIVE_API_URL}. Reinicia el servidor con "npm start" en api-nom004.`,
      { cause: ultimoErrorRed }
    );
  }

  let data;
  try {
    data = await respuesta.json();
  } catch (error) {
    throw new Error('La API de Drive devolvió una respuesta inválida.', { cause: error });
  }

  if (!respuesta.ok || !data?.status) {
    throw new Error(data?.mensaje || data?.detalle || `Error al escanear Drive (${respuesta.status}).`);
  }

  const imagenesPlanas = (data.imagenes || []).map((img) => ({
    id: img.id || img.file_id,
    file_id: img.file_id || img.id,
    nombre: img.nombre_archivo,
    url: img.url_stream || `${baseUrlActiva}/api/drive/imagen/${img.id || img.file_id}`,
    direccion: img.direccion,
    mimeType: img.mimeType || 'image/jpeg',
    grupo: img.grupo || '',
    placa: Boolean(img.placa),
    es_alternativa: Boolean(img.es_alternativa),
    origen: 'drive'
  }));

  const borradoresLocales = (data.grupos || []).map((g, idx) => {
    const todasDelGrupo = (g.imagenes || []).map((img) => ({
      id: img.id || img.file_id,
      file_id: img.file_id || img.id,
      nombre: img.nombre_archivo,
      url: img.url_stream || `${baseUrlActiva}/api/drive/imagen/${img.id || img.file_id}`,
      direccion: img.direccion,
      mimeType: img.mimeType || 'image/jpeg',
      grupo: g.nombre_ref || '',
      placa: Boolean(img.placa),
      es_alternativa: Boolean(img.es_alternativa),
      origen: 'drive'
    }));

    // Seleccionar máximo 2 imágenes iniciales para las 2 ranuras del grupo (priorizando 1 vista general + 1 placa si existen)
    const primeraPlaca = todasDelGrupo.find((i) => i.placa);
    const noPlacas = todasDelGrupo.filter((i) => !i.placa);
    const seleccionadas =
      primeraPlaca && noPlacas.length > 0
        ? clasificarImagenesDeGrupo([noPlacas[0], primeraPlaca])
        : clasificarImagenesDeGrupo(todasDelGrupo.slice(0, 2));

    return {
      id: `drive-grupo-${data.folder_id || 'lote'}-${idx}-${g.nombre_ref}`,
      esLocal: true,
      origenDrive: true,
      fk_evaluacion: fkEvaluacion,
      nombre_ref: g.nombre_ref || '',
      equipo: '',
      descripcion_manual: '',
      identificacion: '',
      departamento: '',
      imagenes: seleccionadas,
      imagenes_detalle: seleccionadas,
      imagenes_urls: seleccionadas.map((i) => i.url),
      status: 'borrador',
      riesgos: null,
      matriz: null
    };
  });

  guardarLoteDriveLocal(userId, fkEvaluacion, {
    folderId: data.folder_id || null,
    drivePool: imagenesPlanas,
    borradoresLocales
  });

  return {
    folderId: data.folder_id,
    totalGrupos: borradoresLocales.length,
    totalImagenes: imagenesPlanas.length,
    drivePool: imagenesPlanas,
    borradoresLocales
  };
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

/* ------------------------------------------------------------------ */
/* Supabase Storage                                                    */
/* ------------------------------------------------------------------ */

/**
 * Elimina archivos del bucket (best-effort: se usa en rollback y no debe ocultar el error original).
 * @param {string[]} rutas
 */
export const eliminarArchivos = async (rutas) => {
  const lista = (rutas ?? []).filter(Boolean);
  if (lista.length === 0) return;
  try {
    const { error } = await supabase.storage.from(BUCKET).remove(lista);
    if (error) console.warn('No se pudieron eliminar archivos huérfanos del bucket:', error);
  } catch (error) {
    console.warn('No se pudieron eliminar archivos huérfanos del bucket:', error);
  }
};

/**
 * Sube las imágenes (ya comprimidas) a `equipos-fotos/{userId}/equipos/...` y devuelve sus URLs públicas.
 * Si alguna falla, borra las que sí se subieron en esta llamada.
 * @param {File[]} archivos
 * @param {string} userId
 * @returns {Promise<{ path: string, nombre_archivo: string, url_publica: string }[]>}
 */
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
/* Webhook n8n · Análisis preliminar con IA                            */
/* ------------------------------------------------------------------ */

/**
 * POST al webhook con SOLO URLs públicas + el texto opcional del usuario.
 * @param {{ imagenes: string[], datos_usuario: { nombre: string, descripcion: string } }} payload
 * @returns {Promise<{ nombre: string, descripcion: string }>}
 */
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

  // n8n puede devolver el objeto directo, un arreglo [{ ... }], o la estructura cruda del nodo OpenAI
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

/**
 * Inserta el equipo, sus imágenes y su registro en `analisis_equipos`
 * para que pase directamente a 'Completados'.
 * Si falla algún paso secundario, borra el equipo (ON DELETE CASCADE limpia hijos).
 * @returns {Promise<{ id: string }>}
 */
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
      analisado: true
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

/* ------------------------------------------------------------------ */
/* Flujos de registro                                                  */
/* ------------------------------------------------------------------ */

const validarEntrada = ({ archivos, userId, fkEvaluacion }) => {
  if (!fkEvaluacion) throw new Error('No hay un estudio activo. Entra a un estudio desde Datos Empresariales.');
  if (!userId) throw new Error('Tu sesión no es válida. Vuelve a iniciar sesión.');
  if (!archivos || archivos.length < 1) throw new Error('Agrega al menos una fotografía del equipo.');
};

/**
 * Flujo A · "Analizar con IA" (1 por 1 desde Analisisdatos.jsx).
 * Sube las 1 o 2 imágenes a Supabase Storage → elige SOLO 1 imagen para enviar a n8n (la placa si existe, o la principal)
 * + el nombre/nombre_ref en `datos_usuario.nombre` → guarda directo en Completados.
 */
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

  // Clasificar placa y es_alternativa a partir del nombre original de cada archivo subido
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
    await eliminarArchivos(imagenes.map((img) => img.path)); // rollback de archivos huérfanos
    throw error.code ? new Error(mensajeError(error), { cause: error }) : error;
  }
};

/**
 * Flujo B · Procesar un grupo validado en "Mis Equipos" (proveniente de Drive o creado con "+").
 * 1) Descarga sus fotos desde la API local (`url_stream`), las optimiza (≤ 500 KB) y las sube a Supabase Storage.
 * 2) Envía SOLO 1 imagen a n8n (`placa: true` si existe, o la principal) + `nombre_ref` en `datos_usuario.nombre`.
 * 3) Guarda el equipo, todas sus imágenes (`placa`, `es_alternativa`, `origen: 'drive'`) y su análisis en Supabase.
 */
export const procesarGrupoLocalConIA = async ({ grupo, userId, fkEvaluacion }) => {
  if (!fkEvaluacion) throw new Error('No hay un estudio activo seleccionado.');
  if (!userId) throw new Error('Tu sesión no es válida. Vuelve a iniciar sesión.');

  const detalleOriginal = clasificarImagenesDeGrupo(grupo.imagenes_detalle || []);
  if (detalleOriginal.length === 0) {
    throw new Error('Arrastra al menos 1 imagen al grupo antes de analizar.');
  }

  // 1. Descargar desde el stream de la API local, comprimir (≤ 500 KB) y subir a Supabase Storage
  const archivosComprimidos = [];
  for (const img of detalleOriginal) {
    let res;
    try {
      res = await fetch(img.url);
    } catch (error) {
      throw new Error(
        `No se pudo descargar "${img.nombre}" desde la API de Drive. Verifica que api-nom004 esté corriendo.`,
        { cause: error }
      );
    }
    if (!res.ok) {
      throw new Error(`No se pudo obtener la imagen "${img.nombre}" (${res.status}).`);
    }
    const blob = await res.blob();
    const archivoCrudo = new File([blob], img.nombre || 'imagen_drive.jpg', {
      type: blob.type || img.mimeType || 'image/jpeg'
    });
    const optimizado = await comprimirImagen(archivoCrudo);
    archivosComprimidos.push(optimizado);
  }

  const subidas = await subirImagenes(archivosComprimidos, userId);

  const imagenesParaGuardar = detalleOriginal.map((img, idx) => ({
    ...img,
    path: subidas[idx].path,
    nombre_archivo: img.nombre || subidas[idx].nombre_archivo,
    url_publica: subidas[idx].url_publica,
    file_id: img.file_id || subidas[idx].path,
    placa: Boolean(img.placa),
    es_alternativa: Boolean(img.es_alternativa),
    origen: img.origen === 'drive' ? 'drive' : 'supabase'
  }));

  // 2. Regla de ahorro de tokens: mandar SOLO la foto con `placa: true` (o la primera si no hay placa) + `nombre_ref`
  const imagenElegidaIA = elegirImagenUnicaParaIA(imagenesParaGuardar) || imagenesParaGuardar[0];
  const nombreRefGrupo =
    aTexto(grupo.nombre_ref) ||
    extraerNombreRefDeArchivo(detalleOriginal[0]?.nombre || '');
  const nombreParaIA = aTexto(grupo.equipo) || nombreRefGrupo;

  try {
    const resultadoIA = await analizarConIA({
      imagenes: [imagenElegidaIA.url_publica],
      datos_usuario: {
        nombre: nombreParaIA,
        descripcion: aTexto(grupo.descripcion_manual)
      }
    });

    const equipoCreado = await insertarEquipo({
      fkEvaluacion,
      nombre: resultadoIA.nombre,
      nombreRef: nombreRefGrupo || imagenesParaGuardar[0].nombre_archivo,
      descripcion: resultadoIA.descripcion,
      imagenes: imagenesParaGuardar,
      riesgos: resultadoIA.riesgos,
      matriz: resultadoIA.matriz,
      identificacion: grupo.identificacion || '',
      departamento: grupo.departamento || ''
    });

    guardarMetaOpcional(equipoCreado.id, {
      identificacion: grupo.identificacion || '',
      departamento: grupo.departamento || ''
    });

    return {
      id: equipoCreado.id,
      imagenesSubidas: imagenesParaGuardar
    };
  } catch (error) {
    await eliminarArchivos(subidas.map((s) => s.path));
    throw error.code ? new Error(mensajeError(error), { cause: error }) : error;
  }
};

