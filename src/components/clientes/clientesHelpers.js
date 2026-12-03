import { supabase } from '../../services/supabaseClient';

export const DATOS_CONSULTORIA =
  'AS CONSULTORIA INTEGRAL Paseo de los cafetos 2830 Fraccionamiento C.P. 45188 Tabachines Zapopan Jalisco México';

// Los logotipos se guardan en el bucket público existente, dentro de la carpeta del usuario
// (las políticas RLS del bucket exigen que el primer segmento de la ruta sea el user_id)
export const BUCKET_LOGOS = 'equipos-fotos';
export const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export const SELECT_CLIENTES =
  '*, evaluaciones_norma04(*, equipos(id, nombre_ref, llenado, analisado, aprobado))';

export const FORM_VACIO = {
  razon_social: '',
  domicilio: '',
  rfc: '',
  rama_industrial: '',
  num_trabajadores: '',
  turnos_horarios: '',
  elaborado_por: DATOS_CONSULTORIA,
  especialista_ing: '',
  registro_stps: '',
  logo_url: null
};

export const CAMPOS_FORMULARIO = [
  {
    name: 'razon_social',
    label: 'a) Nombre, denominación o razón social',
    type: 'text',
    required: true,
    span2: true,
    placeholder: 'Razón Social completa de la empresa',
    ejemplo: 'Ejemplo: VITAE LABORATORIOS S.A. DE C.V.'
  },
  {
    name: 'domicilio',
    label: 'b) Domicilio completo',
    type: 'textarea',
    rows: 2,
    required: true,
    span2: true,
    placeholder: 'Calle, Número, Colonia, Municipio/Alcaldía, C.P., Estado',
    ejemplo: 'Ejemplo: Av. Industrial No. 105, Col. Parque Industrial, C.P. 44100, Guadalajara, Jalisco.'
  },
  {
    name: 'rfc',
    label: 'c) Registro Federal de Contribuyentes (RFC)',
    type: 'text',
    required: true,
    extraClass: 'uppercase',
    placeholder: 'RFC con homoclave',
    ejemplo: 'Ejemplo: VLA920415H88'
  },
  {
    name: 'rama_industrial',
    label: 'd) Rama industrial o actividad económica',
    type: 'text',
    required: true,
    placeholder: 'Giro principal de la empresa',
    ejemplo: 'Ejemplo: Fabricación y empaque de productos farmacéuticos.'
  },
  {
    name: 'num_trabajadores',
    label: 'e) Número de trabajadores en el centro de trabajo',
    type: 'number',
    min: '0',
    step: '1',
    required: true,
    placeholder: 'Total de personal laboral',
    ejemplo: 'Ejemplo: 45'
  },
  {
    name: 'turnos_horarios',
    label: 'f) Cantidad de turnos y horarios de trabajo',
    type: 'text',
    required: true,
    placeholder: 'Especifique turnos y horas',
    ejemplo: 'Ejemplo: 2 turnos de 8 horas (Lunes a Sábado de 06:00 a 22:00 hrs)'
  },
  {
    name: 'elaborado_por',
    label: 'g) Estudios elaborado por',
    type: 'textarea',
    rows: 2,
    readOnly: true,
    span2: true,
    badge: 'No editable (Fijo)',
    ejemplo: 'Este dato corresponde a la firma consultora acreditada y no requiere modificación.'
  },
  {
    name: 'especialista_ing',
    label: 'h) Especialista Ing.',
    type: 'text',
    required: true,
    placeholder: 'Nombre del ingeniero responsable',
    ejemplo: 'Ejemplo: Ing. Carlos Mendoza Reyes'
  },
  {
    name: 'registro_stps',
    label: 'i) Registro STPS',
    type: 'text',
    required: true,
    placeholder: 'Clave de registro ante la STPS',
    ejemplo: 'Ejemplo: STPS-AS-0199/18'
  }
];

/** Traduce errores de Supabase / Postgres a mensajes entendibles */
export const mensajeError = (error) => {
  if (!error) return 'Ocurrió un error inesperado.';
  if (error.code === '23505') {
    const detalle = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
    return detalle.includes('rfc')
      ? 'Ya existe un cliente registrado con ese RFC.'
      : 'Ya existe un registro con esos datos.';
  }
  if (error.code === '23503') return 'El cliente relacionado ya no existe.';
  if (error.code === '23514') return 'Alguno de los valores no cumple las reglas de la base de datos.';
  if (error.code === '42501') return 'No tienes permisos para realizar esta acción (revisa las políticas RLS).';
  if (/failed to fetch|networkerror/i.test(error.message ?? '')) {
    return 'No hay conexión con Supabase. Revisa tu internet e inténtalo de nuevo.';
  }
  return error.message || 'Ocurrió un error inesperado.';
};

/** Sube el logotipo original (sin recomprimir, para conservar transparencia) y devuelve su URL pública */
export const subirLogo = async (file, userId) => {
  const extension = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  const ruta = `${userId}/logos/${Date.now()}_${crypto.randomUUID().slice(0, 8)}.${extension}`;

  const { error } = await supabase.storage
    .from(BUCKET_LOGOS)
    .upload(ruta, file, { contentType: file.type || undefined, upsert: false });
  if (error) throw error;

  return supabase.storage.from(BUCKET_LOGOS).getPublicUrl(ruta).data.publicUrl;
};

/** Extrae la ruta interna del bucket a partir de la URL pública de Supabase Storage */
export const extraerRutaBucket = (logoUrl) => {
  if (!logoUrl || typeof logoUrl !== 'string') return null;
  const marcador = `/object/public/${BUCKET_LOGOS}/`;
  const idx = logoUrl.indexOf(marcador);
  if (idx === -1) return null;
  const rutaConQuery = logoUrl.slice(idx + marcador.length);
  return decodeURIComponent(rutaConQuery.split('?')[0]);
};

/** Elimina de forma segura un logotipo previo del bucket (sin interrumpir el flujo si falla) */
export const eliminarLogoStorage = async (logoUrl) => {
  const ruta = extraerRutaBucket(logoUrl);
  if (!ruta) return;
  try {
    const { error } = await supabase.storage.from(BUCKET_LOGOS).remove([ruta]);
    if (error) console.warn('No se pudo eliminar el logotipo anterior de Storage:', error.message);
  } catch (err) {
    console.warn('Error al limpiar logotipo anterior de Storage:', err);
  }
};

export const formatearFecha = (iso) =>
  iso
    ? new Date(iso).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })
    : '';

export const iniciales = (nombre = '') =>
  nombre
    .split(' ')
    .filter((p) => p.length > 2)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase() || '?';

/**
 * Calcula el estado visual de un estudio a partir de sus equipos reales en BD
 * (evaluaciones_norma04 ya no almacena columna `estado`).
 */
export const obtenerEstadoEstudio = (estudio) => {
  const equipos = (estudio?.equipos ?? []).filter((e) => e.nombre_ref !== '__DRIVE_POOL__');
  const total = equipos.length;

  if (total === 0) {
    return {
      label: 'Sin equipos',
      badge: 'bg-slate-100 text-slate-600 ring-slate-200',
      dot: 'bg-slate-400',
      accion: 'Continuar'
    };
  }

  const aprobados = equipos.filter((e) => Boolean(e.aprobado)).length;
  const analizados = equipos.filter((e) => Boolean(e.analisado || e.aprobado)).length;

  if (aprobados === total) {
    return {
      label: 'Completado',
      badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
      dot: 'bg-emerald-500',
      accion: 'Entrar'
    };
  }

  if (analizados > 0) {
    return {
      label: `${analizados}/${total} analizados`,
      badge: 'bg-sky-50 text-sky-700 ring-sky-200',
      dot: 'bg-sky-500',
      accion: 'Continuar'
    };
  }

  return {
    label: `En borrador (${total})`,
    badge: 'bg-amber-50 text-amber-700 ring-amber-200',
    dot: 'bg-amber-500',
    accion: 'Continuar'
  };
};
