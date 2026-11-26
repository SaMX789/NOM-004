import { supabase } from './supabaseClient';
import {
  eliminarArchivos,
  eliminarMetaOpcional,
  guardarMetaOpcional,
  obtenerMetaOpcional
} from './equiposService';

/**
 * Lectura y actualización directa en Supabase (`equipos`, `equipos_imagenes`, `analisis_equipos`).
 *
 * El ciclo de vida de cada equipo se controla con las 3 columnas booleanas de `equipos`:
 *  - `llenado`: true cuando tiene `nombre_equipo` y `descripcion_equipo`.
 *  - `analisado`: true cuando ya tiene su estudio NOM-004 en `analisis_equipos` (pasa a Completados).
 *  - `aprobado`: true una vez que el equipo analizado fue impreso/exportado en el archivo Word.
 */

export const EQUIPO_STATUS = {
  BORRADOR: 'borrador',
  COMPLETADO: 'completado'
};

const SELECT_EQUIPO = '*, equipos_imagenes(*), analisis_equipos(*)';

const aError = (error, accion) => {
  console.error(`Supabase · error al ${accion}:`, error);
  return new Error(`No se pudo ${accion}: ${error.message}`, { cause: error });
};

const porFecha = (campo, direccion) => (a, b) =>
  direccion * (new Date(a[campo]).getTime() - new Date(b[campo]).getTime());

// Convierte una fila de `equipos` (con relaciones) a la forma que usa la UI
const adaptar = (fila) => {
  const imagenes = [...(fila.equipos_imagenes ?? [])].sort(porFecha('created_at', 1));
  const ultimoAnalisis = [...(fila.analisis_equipos ?? [])].sort(porFecha('created_at', -1))[0];
  const metaOpcional = obtenerMetaOpcional(fila.id);
  const estaAnalisado = Boolean(fila.analisado) || Boolean(ultimoAnalisis);
  const estaLlenado =
    Boolean(fila.llenado) ||
    Boolean((fila.nombre_equipo ?? '').trim() && (fila.descripcion_equipo ?? '').trim());

  return {
    id: fila.id,
    fk_evaluacion: fila.fk_evaluacion,
    nombre_ref: fila.nombre_ref ?? '',
    equipo: fila.nombre_equipo ?? '',
    descripcion_manual: fila.descripcion_equipo ?? '',
    identificacion: fila.folio || metaOpcional.identificacion || '',
    departamento: fila.area || metaOpcional.departamento || '',
    llenado: estaLlenado,
    analisado: estaAnalisado,
    aprobado: Boolean(fila.aprobado),
    imagenes,
    imagenes_urls: imagenes.map((img) => img.url_publica),
    status: estaAnalisado ? EQUIPO_STATUS.COMPLETADO : EQUIPO_STATUS.BORRADOR,
    riesgos: ultimoAnalisis?.analysis?.riesgos ?? null,
    matriz: ultimoAnalisis?.analysis?.matriz ?? null,
    created_at: fila.fecha_insercion
  };
};

const obtenerAdaptado = async (id) => {
  const { data, error } = await supabase.from('equipos').select(SELECT_EQUIPO).eq('id', id).single();
  if (error) throw aError(error, 'obtener el equipo');
  return adaptar(data);
};

export const dbService = {
  /** Lista los equipos de una evaluación (estudio), del más antiguo al más reciente. */
  async obtenerPorEvaluacion(fkEvaluacion) {
    if (!fkEvaluacion) throw new Error('No hay un estudio activo seleccionado.');

    const { data, error } = await supabase
      .from('equipos')
      .select(SELECT_EQUIPO)
      .eq('fk_evaluacion', fkEvaluacion)
      .order('fecha_insercion', { ascending: true });
    if (error) throw aError(error, 'obtener los equipos');

    return (data ?? []).map(adaptar);
  },

  /** Crea un nuevo grupo vacío directamente en la tabla `equipos` de Supabase. */
  async crearGrupoVacio(fkEvaluacion, nombreRef = 'Nuevo grupo') {
    if (!fkEvaluacion) throw new Error('No hay un estudio activo seleccionado.');

    const { data, error } = await supabase
      .from('equipos')
      .insert({
        fk_evaluacion: fkEvaluacion,
        nombre_ref: nombreRef,
        llenado: false,
        analisado: false,
        aprobado: false
      })
      .select('id')
      .single();
    if (error) throw aError(error, 'crear el grupo vacío');

    return obtenerAdaptado(data.id);
  },

  /** Reasigna una imagen (`equipos_imagenes.id`) a otro grupo (`fk_equipo`) en Supabase. */
  async moverImagenAGrupo(imagenDbId, nuevoFkEquipo, { placa = false, es_alternativa = false } = {}) {
    if (!imagenDbId || !nuevoFkEquipo) return;

    const { error } = await supabase
      .from('equipos_imagenes')
      .update({
        fk_equipo: nuevoFkEquipo,
        placa: Boolean(placa),
        es_alternativa: Boolean(es_alternativa)
      })
      .eq('id', imagenDbId);
    if (error) throw aError(error, 'mover la imagen de grupo');
  },

  /**
   * Guarda la edición manual de nombre, descripción, folio (identificación) y área,
   * actualizando `llenado` en Supabase.
   */
  async guardarBorrador(equipoLocal) {
    const nombreLimpio = (equipoLocal.equipo ?? '').trim();
    const descLimpia = (equipoLocal.descripcion_manual ?? '').trim();
    const folioLimpio = (equipoLocal.identificacion ?? '').trim();
    const areaLimpia = (equipoLocal.departamento ?? '').trim();
    const tieneDatos = Boolean(nombreLimpio && descLimpia);

    const { error } = await supabase
      .from('equipos')
      .update({
        nombre_equipo: nombreLimpio,
        descripcion_equipo: descLimpia,
        folio: folioLimpio,
        area: areaLimpia,
        llenado: tieneDatos
      })
      .eq('id', equipoLocal.id);
    if (error) throw aError(error, 'actualizar el equipo');

    guardarMetaOpcional(equipoLocal.id, {
      identificacion: folioLimpio,
      departamento: areaLimpia
    });

    return obtenerAdaptado(equipoLocal.id);
  },

  /** Guarda el análisis en `analisis_equipos` y marca `llenado: true, analisado: true` en `equipos`. */
  async marcarCompletado(id, { riesgos, matriz }) {
    const { error: errorBorrado } = await supabase.from('analisis_equipos').delete().eq('fk_equipo', id);
    if (errorBorrado) throw aError(errorBorrado, 'reemplazar el análisis anterior');

    const { error } = await supabase
      .from('analisis_equipos')
      .insert({ fk_equipo: id, analysis: { riesgos, matriz } });
    if (error) throw aError(error, 'guardar el análisis del equipo');

    const { error: errorUpdateEquipo } = await supabase
      .from('equipos')
      .update({ llenado: true, analisado: true })
      .eq('id', id);
    if (errorUpdateEquipo) throw aError(errorUpdateEquipo, 'marcar el equipo como analizado');

    return obtenerAdaptado(id);
  },

  /** Marca `aprobado: true` en `equipos` una vez que los equipos analizados se exportaron a Word. */
  async marcarAprobados(idsEquipos = []) {
    const ids = idsEquipos.filter(Boolean);
    if (ids.length === 0) return;

    const { error } = await supabase
      .from('equipos')
      .update({ aprobado: true })
      .in('id', ids);
    if (error) throw aError(error, 'marcar los equipos como aprobados');
  },

  /** Descarta el análisis para que el equipo vuelva a ser un borrador editable (`analisado: false, aprobado: false`). */
  async reabrirComoBorrador(id) {
    const { error } = await supabase.from('analisis_equipos').delete().eq('fk_equipo', id);
    if (error) throw aError(error, 'reabrir el equipo como borrador');

    await supabase
      .from('equipos')
      .update({ analisado: false, aprobado: false })
      .eq('id', id);

    return obtenerAdaptado(id);
  },

  /** Elimina el equipo (CASCADE borra imágenes y análisis) y sus archivos del bucket. */
  async eliminarEquipo(id) {
    const { data: imagenes } = await supabase.from('equipos_imagenes').select('file_id, origen').eq('fk_equipo', id);

    const { data: borrados, error } = await supabase.from('equipos').delete().eq('id', id).select('id');
    if (error) throw aError(error, 'eliminar el equipo');
    if (!borrados || borrados.length === 0) {
      throw new Error('No se pudo eliminar el equipo (no existe o no tienes permisos).');
    }

    eliminarMetaOpcional(id);
    const rutasSupabase = (imagenes ?? [])
      .filter((img) => img.origen === 'supabase')
      .map((img) => img.file_id);
    await eliminarArchivos(rutasSupabase);
  }
};
