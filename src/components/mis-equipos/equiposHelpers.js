import { clasificarImagenesDeGrupo, esUrlPublicaSupabase } from '../../services/equiposService';

export const CATALOGO_RIESGOS = [
  { code: 'a1', label: 'a1) Partes en movimiento de la maquinaria y equipo' },
  { code: 'a2', label: 'a2) Generación de calor de la maquinaria y equipo' },
  { code: 'a3', label: 'a3) Electricidad estática de la maquinaria y equipo' },
  { code: 'b1', label: 'b1) Superficies cortantes' },
  { code: 'b2', label: 'b2) Proyección de materia prima, subproducto y producto terminado' },
  { code: 'b3', label: 'b3) Calentamiento de materia prima, subproducto y producto terminado' },
  { code: 'c1', label: 'c1) Manejo de la herramienta' },
  { code: 'c2', label: 'c2) Condiciones de la herramienta' }
];

export const ETIQUETAS_FOTO = ['Foto del equipo', 'Foto de la placa'];

export const GLASS_CARD =
  'rounded-3xl border border-white/60 bg-white/55 backdrop-blur-xl shadow-[0_8px_32px_rgba(0,32,96,0.08)]';

export const GLASS_INPUT =
  'w-full rounded-xl border border-slate-200/80 bg-white/70 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 backdrop-blur transition outline-none focus:bg-white focus:border-[#002060]/40 focus:ring-2 focus:ring-[#002060]/20 disabled:opacity-60';

/**
 * Extrae las imágenes detalladas de un equipo proveniente de Supabase o del estado local.
 */
export const extraerImagenesDetalle = (eq, limite = 2) => {
  const recortar = (arr) => (Number.isFinite(limite) ? arr.slice(0, limite) : arr);

  if (Array.isArray(eq.imagenes_detalle) && eq.imagenes_detalle.length > 0) {
    return clasificarImagenesDeGrupo(recortar(eq.imagenes_detalle));
  }
  if (Array.isArray(eq.imagenes) && eq.imagenes.length > 0) {
    return clasificarImagenesDeGrupo(
      recortar(eq.imagenes).map((img, idx) => ({
        id: img.id || img.file_id || `${eq.id}-img-${idx}`,
        db_id: typeof img.id === 'number' ? img.id : null,
        file_id: img.file_id || null,
        url: img.url_publica || img.url || '',
        url_publica: img.url_publica || img.url || '',
        nombre: img.nombre_archivo || img.nombre || `Imagen_${idx + 1}.jpg`,
        placa: Boolean(img.placa),
        es_alternativa: Boolean(img.es_alternativa),
        origen: img.origen || 'supabase'
      }))
    );
  }
  const urls = Array.isArray(eq.imagenes_urls) ? eq.imagenes_urls : [];
  return clasificarImagenesDeGrupo(
    recortar(urls).map((url, idx) => {
      const segmento = typeof url === 'string' ? url.split('/').pop() : '';
      return {
        id: `${eq.id}-img-${idx}`,
        db_id: null,
        url,
        url_publica: url,
        nombre: segmento || `Imagen_${idx + 1}.jpg`
      };
    })
  );
};

/**
 * Clave única para deduplicar imágenes en el Drive Pool (evita repetir archivos con mismo `file_id` o `id`).
 */
export const claveUnicaImagen = (img) => {
  if (!img) return '';
  if (img.file_id) return `drive:${img.file_id}`;
  if (img.db_id != null) return `db:${img.db_id}`;
  return String(img.id ?? '');
};

/**
 * Resuelve la URL visualizable de una imagen si ya está lista (Supabase Storage, blob o data URI).
 * Si es de Drive y aún no se descarga su blob con token, devuelve `''` para mostrar skeleton.
 */
export const resolverSrcImagen = (imgObj) => {
  if (!imgObj) return '';
  const urlActual = imgObj.url || imgObj.url_publica || '';
  if (
    esUrlPublicaSupabase(urlActual) ||
    String(urlActual).startsWith('blob:') ||
    String(urlActual).startsWith('data:')
  ) {
    return urlActual;
  }
  if (imgObj.origen === 'drive') {
    return '';
  }
  return urlActual;
};

/**
 * Convierte una imagen de Supabase Storage a Base64 en el navegador para incrustarla en el Word.
 */
export const urlToBase64Navegador = async (url) => {
  if (!url) return null;
  if (typeof url === 'string' && url.startsWith('data:image')) return url;

  try {
    const cleanUrl = String(url).replace(/[\r\n\t\s]/g, '').trim();
    const res = await fetch(cleanUrl);
    const blob = await res.blob();
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = () => resolve(cleanUrl);
      reader.readAsDataURL(blob);
    });
  } catch (e) {
    console.error('Error convirtiendo imagen en el navegador:', e);
    return url;
  }
};

export const getNivelBadgeClass = (valor) => {
  const v = parseInt(valor, 10) || 0;
  if (v >= 15) return 'bg-red-600 text-white font-bold';
  if (v >= 9) return 'bg-yellow-400 text-slate-900 font-bold';
  if (v >= 4) return 'bg-emerald-500 text-white font-bold';
  return 'bg-slate-200 text-slate-700 font-bold';
};
