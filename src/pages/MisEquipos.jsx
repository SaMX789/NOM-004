import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { dbService, EQUIPO_STATUS } from '../services/dbService';
import {
  analizarConIA,
  asegurarImagenesEnSupabaseStorage,
  clasificarImagenesDeGrupo,
  elegirImagenUnicaParaIA,
  esUrlPublicaSupabase,
  extraerNombreRefDeArchivo,
  obtenerImagenDesdeApiDrive,
  obtenerProyectoActivo
} from '../services/equiposService';
import { generarDocumentoWord } from '../services/n8nService';
import { useAuth } from '../context/AuthContext';
import NotificationToast, { useNotification } from '../components/NotificationToast';

const CATALOGO_RIESGOS = [
  { code: 'a1', label: 'a1) Partes en movimiento de la maquinaria y equipo' },
  { code: 'a2', label: 'a2) Generación de calor de la maquinaria y equipo' },
  { code: 'a3', label: 'a3) Electricidad estática de la maquinaria y equipo' },
  { code: 'b1', label: 'b1) Superficies cortantes' },
  { code: 'b2', label: 'b2) Proyección de materia prima, subproducto y producto terminado' },
  { code: 'b3', label: 'b3) Calentamiento de materia prima, subproducto y producto terminado' },
  { code: 'c1', label: 'c1) Manejo de la herramienta' },
  { code: 'c2', label: 'c2) Condiciones de la herramienta' }
];

// Genera una imagen SVG de muestra (data URI) para previsualizar fotos reales en la bandeja de Drive
const crearSvgMuestra = (titulo, subtitulo, colorFondo, colorAcento) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${colorFondo}"/>
          <stop offset="100%" stop-color="${colorAcento}"/>
        </linearGradient>
      </defs>
      <rect width="640" height="480" fill="url(#g)"/>
      <circle cx="520" cy="110" r="140" fill="#ffffff" fill-opacity="0.08"/>
      <rect x="70" y="90" width="500" height="300" rx="24" fill="#ffffff" fill-opacity="0.12" stroke="#ffffff" stroke-opacity="0.25" stroke-width="2"/>
      <text x="320" y="230" font-family="Arial, sans-serif" font-size="30" font-weight="800" fill="#ffffff" text-anchor="middle">${titulo}</text>
      <text x="320" y="275" font-family="Arial, sans-serif" font-size="18" font-weight="600" fill="#e2e8f0" text-anchor="middle">${subtitulo}</text>
    </svg>`
  )}`;

const IMAGENES_DRIVE_DEMO = [
  {
    id: 'drive-demo-1',
    nombre: 'Compresor_Tornillo_Atlas_01.jpg',
    url: crearSvgMuestra('COMPRESOR ATLAS', 'Vista general · Drive', '#002060', '#1d4ed8')
  },
  {
    id: 'drive-demo-2',
    nombre: 'Compresor_Tornillo_Atlas_placa.jpg',
    url: crearSvgMuestra('PLACA DE DATOS', 'Serie: AT-9042 · 220V', '#0f172a', '#334155')
  }
];

// Extrae las imágenes detalladas ({ id, db_id, url, url_publica, nombre, placa, es_alternativa, file_id, origen }) de un equipo
const extraerImagenesDetalle = (eq, limite = 2) => {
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

// Convertidor asíncrono de imágenes de Supabase Storage a Base64 en el navegador (para Fase 3: Word)
const urlToBase64Navegador = async (url) => {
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

const getNivelBadgeClass = (valor) => {
  const v = parseInt(valor, 10) || 0;
  if (v >= 15) return 'bg-red-600 text-white font-bold';
  if (v >= 9) return 'bg-yellow-400 text-slate-900 font-bold';
  if (v >= 4) return 'bg-emerald-500 text-white font-bold';
  return 'bg-slate-200 text-slate-700 font-bold';
};

export default function MisEquipos() {
  const { userId } = useAuth();

  // Estudio activo validado contra el usuario autenticado actual
  const proyecto = obtenerProyectoActivo(userId);
  const fkEvaluacion = proyecto?.evaluacion_id ?? null;

  const [equipos, setEquipos] = useState([]);
  const [drivePool, setDrivePool] = useState(IMAGENES_DRIVE_DEMO); // Lista total de imágenes en la bandeja izquierda
  const [dirtyIds, setDirtyIds] = useState({});         // { [id]: true } cuando hay ediciones locales sin guardar
  const [savingId, setSavingId] = useState(null);       // ID del equipo que se está guardando manualmente
  const [itemStatus, setItemStatus] = useState({});     // { [id]: { state: 'queued'|'analyzing'|'done'|'error', error?: string } }
  const [editingId, setEditingId] = useState(null);     // ID del equipo abierto en la barra lateral deslizable
  const [isDrawerExpanded, setIsDrawerExpanded] = useState(false); // Expandir / retraer el ancho de la barra lateral
  const [previewImage, setPreviewImage] = useState(null); // { url, nombre } para ver imagen en grande con fondo desenfocado
  const [dragOverTarget, setDragOverTarget] = useState(null); // Clave visual del destino durante drag & drop

  // Estado de la Cola Secuencial (Fase 2)
  const [queueProgress, setQueueProgress] = useState({
    running: false,
    current: 0,
    total: 0,
    currentName: ''
  });
  const cancelQueueRef = useRef(false);

  const [isLoading, setIsLoading] = useState(Boolean(fkEvaluacion));
  const [isGenerating, setIsGenerating] = useState(false);
  const { toast, showToast, closeToast } = useNotification();

  // Cerrar el visor de imagen o el panel deslizable con la tecla Escape
  useEffect(() => {
    if (!editingId && !previewImage) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (previewImage) setPreviewImage(null);
        else setEditingId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingId, previewImage]);

  // Bloquear el scroll de la página de fondo mientras el panel lateral o el visor de imagen estén abiertos.
  // Nota: Solo se aplica a documentElement (<html>) para no romper `position: sticky` del Navbar dentro de <body>.
  useEffect(() => {
    if (!editingId && !previewImage) return;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';

    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [editingId, previewImage]);

  // Carga inicial directamente desde Supabase + descarga de miniaturas de Drive desde `GET /api/images/:id` con Bearer Token
  useEffect(() => {
    if (!fkEvaluacion) return;
    let cancelado = false;

    dbService.obtenerPorEvaluacion(fkEvaluacion)
      .then(async (lista) => {
        if (cancelado) return;
        const normalizados = lista.map((eq) => {
          const detalle = extraerImagenesDetalle(eq, 2);

          return {
            ...eq,
            imagenes_detalle: detalle,
            imagenes_urls: detalle.map((d) => d.url)
          };
        });

        setEquipos(normalizados);

        // Incluir TODAS las imágenes de cada equipo en la bandeja izquierda (sin recortar a 2)
        const imagenesDeEquipos = lista.flatMap((eq) => extraerImagenesDetalle(eq, Infinity));
        setDrivePool((prev) => {
          const base = imagenesDeEquipos.length > 0 ? imagenesDeEquipos : prev;
          const mapa = new Map();
          base.forEach((img) => {
            if (img?.id && !mapa.has(img.id)) {
              mapa.set(img.id, img);
            }
          });
          return Array.from(mapa.values());
        });

        // Para todas las imágenes con `origen === 'drive'` que aún no estén en Supabase Storage,
        // pedirlas al endpoint del VPS (`GET /api/images/:id`) con el Bearer Token
        const pendientesDrive = imagenesDeEquipos.filter(
          (img) =>
            img.origen === 'drive' &&
            (img.db_id || typeof img.id === 'number') &&
            !esUrlPublicaSupabase(img.url) &&
            !String(img.url || '').startsWith('blob:')
        );

        for (const img of pendientesDrive) {
          if (cancelado) break;
          const dbId = img.db_id || img.id;
          try {
            const descargada = await obtenerImagenDesdeApiDrive(dbId, img.file_id);
            if (cancelado || !descargada?.objectUrl) continue;

            setEquipos((prev) =>
              prev.map((eq) => {
                const tieneImg = (eq.imagenes_detalle || []).some(
                  (i) => (i.db_id || i.id) === dbId
                );
                if (!tieneImg) return eq;
                const nuevoDetalle = (eq.imagenes_detalle || []).map((i) =>
                  (i.db_id || i.id) === dbId ? { ...i, url: descargada.objectUrl } : i
                );
                return {
                  ...eq,
                  imagenes_detalle: nuevoDetalle,
                  imagenes_urls: nuevoDetalle.map((d) => d.url)
                };
              })
            );

            setDrivePool((prev) =>
              prev.map((i) =>
                (i.db_id || i.id) === dbId ? { ...i, url: descargada.objectUrl } : i
              )
            );
          } catch (err) {
            console.warn(`No se pudo cargar miniatura Drive #${dbId}:`, err.message);
          }
        }
      })
      .catch((error) => { if (!cancelado) showToast(error.message, 'error'); })
      .finally(() => { if (!cancelado) setIsLoading(false); });

    return () => { cancelado = true; };
  }, [fkEvaluacion, showToast]);

  const borradores = equipos.filter(eq => eq.status !== EQUIPO_STATUS.COMPLETADO);
  const completados = equipos.filter(eq => eq.status === EQUIPO_STATUS.COMPLETADO);

  // Mapa para saber qué imágenes de la lista de Drive están actualmente asignadas a algún grupo
  // Si está en el mapa -> en la lista izquierda se ve como "huella" (transparente)
  // Si NO está en el mapa -> en la lista izquierda se ve a todo color y lista para arrastrar
  const asignacionPorImagenId = new Map();
  borradores.forEach((eq, idx) => {
    (eq.imagenes_detalle || []).forEach((img) => {
      if (img?.id) asignacionPorImagenId.set(img.id, `Grupo #${idx + 1}`);
    });
  });
  completados.forEach((eq) => {
    (eq.imagenes_detalle || []).forEach((img) => {
      if (img?.id) asignacionPorImagenId.set(img.id, 'Completado');
    });
  });

  const disponiblesEnDrive = drivePool.filter((img) => !asignacionPorImagenId.has(img.id)).length;

  const equipoEnEdicion = equipos.find(eq => eq.id === editingId) || null;
  const indiceEnEdicion = equipoEnEdicion
    ? borradores.findIndex(eq => eq.id === equipoEnEdicion.id)
    : -1;

  // --- GESTIÓN VISUAL DE GRUPOS E IMÁGENES (CREAR GRUPO VACÍO, QUITAR A DRIVE, ARRASTRAR Y SOLTAR) ---

  // Botón "+" al lado de "Grupos en borrador": crea un grupo vacío directamente en Supabase
  const handleCrearGrupoVacio = async () => {
    if (!fkEvaluacion) {
      showToast('Selecciona primero un estudio en Datos Empresariales.', 'error');
      return;
    }
    try {
      const creado = await dbService.crearGrupoVacio(fkEvaluacion, 'Nuevo grupo');
      const nuevoGrupo = {
        ...creado,
        imagenes_detalle: [],
        imagenes_urls: []
      };
      setEquipos((prev) => [...prev, nuevoGrupo]);
      showToast('Grupo vacío creado en la base de datos. Arrastra imágenes para asignarlo.', 'success');
    } catch (error) {
      showToast(error.message, 'error');
    }
  };

  // Tachita (✕) sobre una imagen agrupada: la saca del grupo y su huella en Drive vuelve a colorearse
  const handleDevolverImagenADrive = (grupoId, imageId, e) => {
    e.stopPropagation();

    let imagenDevuelta = null;
    setEquipos((prev) =>
      prev.map((eq) => {
        if (eq.id !== grupoId) return eq;
        const actual = eq.imagenes_detalle || [];
        imagenDevuelta = actual.find((img) => img.id === imageId) || null;
        const restantes = clasificarImagenesDeGrupo(actual.filter((img) => img.id !== imageId));
        return {
          ...eq,
          imagenes_detalle: restantes,
          imagenes_urls: restantes.map((img) => img.url)
        };
      })
    );

    if (imagenDevuelta) {
      // Asegurar que exista en el pool de Drive para que se vea coloreada inmediatamente
      setDrivePool((prev) =>
        prev.some((img) => img.id === imagenDevuelta.id) ? prev : [imagenDevuelta, ...prev]
      );
    }
  };

  // Inicio de arrastre (desde la lista de Drive o desde un grupo)
  const handleDragStart = (e, { image, sourceGroupId = null }) => {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData(
      'application/json',
      JSON.stringify({ image, sourceGroupId })
    );
  };

  // Soltar una imagen en un grupo destino (en una ranura específica o en la tarjeta)
  const handleDropEnGrupo = (e, targetGroupId, targetSlotIdx = null) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverTarget(null);

    const raw = e.dataTransfer.getData('application/json');
    if (!raw) return;

    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      return;
    }

    const { image, sourceGroupId } = payload || {};
    if (!image?.id) return;

    setEquipos((prev) => {
      const targetGroup = prev.find((eq) => eq.id === targetGroupId);
      if (!targetGroup) return prev;

      // Caso 1: Reordenar dentro del mismo grupo
      if (sourceGroupId === targetGroupId) {
        const lista = [...(targetGroup.imagenes_detalle || [])];
        if (lista.length === 2 && targetSlotIdx !== null) {
          lista.reverse();
          return prev.map((eq) =>
            eq.id === targetGroupId
              ? { ...eq, imagenes_detalle: lista, imagenes_urls: lista.map((i) => i.url) }
              : eq
          );
        }
        return prev;
      }

      const imagenesDestino = [...(targetGroup.imagenes_detalle || [])];

      // Si el grupo destino ya tiene la imagen, no duplicar
      if (imagenesDestino.some((img) => img.id === image.id)) return prev;

      let imagenDesplazada = null;
      if (imagenesDestino.length < 2) {
        if (targetSlotIdx === 0 && imagenesDestino.length === 1) {
          imagenesDestino.unshift(image);
        } else {
          imagenesDestino.push(image);
        }
      } else {
        // Si el grupo destino ya tenía 2 fotos, reemplaza la de la ranura donde soltó (la desplazada regresa a Drive o al grupo origen)
        const idxReemplazo = targetSlotIdx !== null ? targetSlotIdx : 1;
        imagenDesplazada = imagenesDestino[idxReemplazo];
        imagenesDestino[idxReemplazo] = image;
      }

      return prev.map((eq) => {
        if (eq.id === targetGroupId) {
          const clasificadas = clasificarImagenesDeGrupo(imagenesDestino);
          const refInferido = eq.nombre_ref || extraerNombreRefDeArchivo(clasificadas[0]?.nombre || '');
          const imgRecienMovida = clasificadas.find((i) => i.id === image.id);
          const idDbMovida = imgRecienMovida?.db_id || (typeof image.id === 'number' ? image.id : null);
          if (idDbMovida && typeof targetGroupId === 'number') {
            dbService.moverImagenAGrupo(idDbMovida, targetGroupId, {
              placa: imgRecienMovida?.placa,
              es_alternativa: imgRecienMovida?.es_alternativa
            }).catch((err) => console.error('Error al actualizar grupo de imagen en BD:', err));
          }
          return {
            ...eq,
            nombre_ref: refInferido,
            imagenes_detalle: clasificadas,
            imagenes_urls: clasificadas.map((i) => i.url)
          };
        }
        if (sourceGroupId && eq.id === sourceGroupId) {
          const restantes = (eq.imagenes_detalle || []).filter((img) => img.id !== image.id);
          if (imagenDesplazada) {
            restantes.push(imagenDesplazada);
            const idDbDesplazada =
              imagenDesplazada.db_id || (typeof imagenDesplazada.id === 'number' ? imagenDesplazada.id : null);
            if (idDbDesplazada && typeof sourceGroupId === 'number') {
              dbService.moverImagenAGrupo(idDbDesplazada, sourceGroupId, {
                placa: imagenDesplazada.placa,
                es_alternativa: imagenDesplazada.es_alternativa
              }).catch((err) => console.error('Error al reasignar imagen desplazada en BD:', err));
            }
          }
          const clasificadasRestantes = clasificarImagenesDeGrupo(restantes);
          return {
            ...eq,
            imagenes_detalle: clasificadasRestantes,
            imagenes_urls: clasificadasRestantes.map((i) => i.url)
          };
        }
        return eq;
      });
    });
  };

  // Soltar una imagen de un grupo de vuelta en la bandeja izquierda de Drive
  const handleDropEnBandejaDrive = (e) => {
    e.preventDefault();
    setDragOverTarget(null);

    const raw = e.dataTransfer.getData('application/json');
    if (!raw) return;

    try {
      const { image, sourceGroupId } = JSON.parse(raw);
      if (sourceGroupId && image?.id) {
        handleDevolverImagenADrive(sourceGroupId, image.id, e);
      }
    } catch {
      // Ignorar
    }
  };

  // --- EDICIÓN DE DATOS (DENTRO DEL PANEL DESLIZABLE) ---
  const actualizarCampoLocal = (id, campo, valor) => {
    setEquipos(prev => prev.map(eq => (eq.id === id ? { ...eq, [campo]: valor } : eq)));
    setDirtyIds(prev => ({ ...prev, [id]: true }));
  };

  const handleGuardarBorrador = async (equipo, cerrarAlGuardar = false) => {
    // Si es un grupo recién creado localmente con "+", guarda en memoria por ahora (diseño)
    if (equipo.esLocal) {
      setDirtyIds((prev) => {
        const copia = { ...prev };
        delete copia[equipo.id];
        return copia;
      });
      showToast(`Datos guardados en "${equipo.equipo || 'Nuevo grupo'}"`, 'success');
      if (cerrarAlGuardar) setEditingId(null);
      return equipo;
    }

    setSavingId(equipo.id);
    try {
      const actualizado = await dbService.guardarBorrador(equipo);
      setEquipos(prev =>
        prev.map(eq =>
          eq.id === equipo.id
            ? {
                ...actualizado,
                imagenes_detalle: eq.imagenes_detalle,
                imagenes_urls: (eq.imagenes_detalle || []).map((i) => i.url)
              }
            : eq
        )
      );
      setDirtyIds(prev => {
        const copia = { ...prev };
        delete copia[equipo.id];
        return copia;
      });
      showToast(`Cambios guardados en "${actualizado.equipo || 'Equipo'}"`, 'success');
      if (cerrarAlGuardar) setEditingId(null);
      return actualizado;
    } catch (error) {
      showToast(error.message, 'error');
      throw error;
    } finally {
      setSavingId(null);
    }
  };

  const handleEliminar = async (id) => {
    const objetivo = equipos.find((eq) => eq.id === id);
    if (!confirm('¿Estás seguro de eliminar este grupo permanentemente?')) return;

    if (objetivo?.esLocal) {
      setEquipos((prev) => prev.filter((eq) => eq.id !== id));
      if (editingId === id) setEditingId(null);
      showToast('Grupo eliminado', 'success');
      return;
    }

    try {
      await dbService.eliminarEquipo(id);
      setEquipos(prev => prev.filter(eq => eq.id !== id));
      if (editingId === id) setEditingId(null);
      showToast('Grupo eliminado', 'success');
    } catch (error) {
      showToast(error.message, 'error');
    }
  };

  // --- LÓGICA UNITARIA DE ANÁLISIS UNIFICADO CON IA (1 SOLA IMAGEN + NOMBRE_REF -> COMPLETADOS) ---
  const procesarUnEquipoProfundo = async (equipoActual) => {
    const detalle = clasificarImagenesDeGrupo(
      equipoActual.imagenes_detalle || extraerImagenesDetalle(equipoActual)
    );

    if (detalle.length === 0) {
      throw new Error('Arrastra al menos 1 imagen al grupo antes de analizar.');
    }

    // 1. Si las fotos son de Drive (`origen === 'drive'`), las descarga por `/api/images/:id`,
    //    las optimiza (≤ 500 KB), las sube a Supabase Storage y actualiza `equipos_imagenes.url_publica`.
    const imagenesEnStorage = await asegurarImagenesEnSupabaseStorage(detalle, userId);

    // 2. Regla de ahorro de tokens: elegir SOLO la foto con `placa: true` (o la principal si no hay placa) + nombre_ref
    const imagenElegida = elegirImagenUnicaParaIA(imagenesEnStorage) || imagenesEnStorage[0];
    const nombreRef =
      (equipoActual.equipo || '').trim() ||
      (equipoActual.nombre_ref || '').trim() ||
      extraerNombreRefDeArchivo(imagenesEnStorage[0]?.nombre || '');

    const resultadoIA = await analizarConIA({
      imagenes: [imagenElegida.url_publica || imagenElegida.url],
      datos_usuario: {
        nombre: nombreRef,
        descripcion: (equipoActual.descripcion_manual || '').trim()
      }
    });

    // 3. Actualizar nombre, descripción y `llenado: true` en `equipos`
    await dbService.guardarBorrador({
      ...equipoActual,
      equipo: resultadoIA.nombre,
      descripcion_manual: resultadoIA.descripcion
    });

    setDirtyIds(prev => {
      const copia = { ...prev };
      delete copia[equipoActual.id];
      return copia;
    });

    // 4. Guardar riesgos y matriz en `analisis_equipos` y marcar `analisado: true` en `equipos`
    const completadoEnDb = await dbService.marcarCompletado(equipoActual.id, {
      riesgos: resultadoIA.riesgos || {},
      matriz: resultadoIA.matriz || []
    });

    const urlsActualizadas = imagenesEnStorage.map((d) => d.url_publica || d.url);
    const fusionado = {
      ...completadoEnDb,
      llenado: true,
      analisado: true,
      imagenes_detalle: imagenesEnStorage,
      imagenes_urls: urlsActualizadas
    };

    setEquipos(prev => prev.map(eq => (eq.id === fusionado.id ? fusionado : eq)));
    return fusionado;
  };

  // --- COLA SECUENCIAL (QUEUE 1 POR 1) ---
  const ejecutarColaSecuencial = async (listaBorradores) => {
    if (listaBorradores.length === 0) {
      showToast('No hay grupos en borrador pendientes de analizar.', 'warning');
      return;
    }

    const listos = [];
    const incompletos = [];

    for (const eq of listaBorradores) {
      const urls = (eq.imagenes_detalle || eq.imagenes_urls || []);
      if (urls.length > 0) {
        listos.push(eq);
      } else {
        incompletos.push(eq);
      }
    }

    if (incompletos.length > 0) {
      setItemStatus(prev => {
        const next = { ...prev };
        incompletos.forEach(eq => {
          next[eq.id] = {
            state: 'error',
            error: 'Agrega al menos 1 imagen al grupo antes de analizar.'
          };
        });
        return next;
      });
    }

    if (listos.length === 0) {
      showToast('Agrega al menos 1 imagen a los grupos antes de analizar.', 'error');
      return;
    }

    cancelQueueRef.current = false;

    setItemStatus(prev => {
      const next = { ...prev };
      listos.forEach(eq => {
        next[eq.id] = { state: 'queued' };
      });
      return next;
    });

    setQueueProgress({
      running: true,
      current: 0,
      total: listos.length,
      currentName: listos[0].equipo || 'Grupo 1'
    });

    let exitosos = 0;
    let fallidos = 0;
    let detenidoPorRed = false;

    for (let i = 0; i < listos.length; i++) {
      if (cancelQueueRef.current) {
        break;
      }

      const equipoActual = listos[i];
      setQueueProgress({
        running: true,
        current: i + 1,
        total: listos.length,
        currentName: equipoActual.equipo || `Grupo ${i + 1}`
      });

      setItemStatus(prev => ({
        ...prev,
        [equipoActual.id]: { state: 'analyzing' }
      }));

      try {
        await procesarUnEquipoProfundo(equipoActual);
        exitosos++;
        setItemStatus(prev => ({
          ...prev,
          [equipoActual.id]: { state: 'done' }
        }));
      } catch (error) {
        fallidos++;
        setItemStatus(prev => ({
          ...prev,
          [equipoActual.id]: {
            state: 'error',
            error: error?.message || 'Error al analizar este equipo.'
          }
        }));

        if (error?.isNetworkError) {
          detenidoPorRed = true;
          break;
        }
      }
    }

    setQueueProgress({ running: false, current: 0, total: 0, currentName: '' });

    if (detenidoPorRed) {
      showToast(
        `Se completaron ${exitosos} de ${listos.length} equipo(s). La cola se pausó por fallo de conexión.`,
        'warning'
      );
    } else if (cancelQueueRef.current) {
      showToast(`Cola pausada (${exitosos} completado(s)).`, 'warning');
    } else if (fallidos > 0) {
      showToast(
        `Proceso finalizado: ${exitosos} completado(s) y ${fallidos} con observaciones.`,
        'warning'
      );
    } else {
      showToast(`¡Análisis completado para ${exitosos} equipo(s)!`, 'success');
    }
  };

  const handleAnalizarTodos = () => {
    ejecutarColaSecuencial(borradores);
  };

  const handleAnalizarUno = (equipo) => {
    ejecutarColaSecuencial([equipo]);
  };

  const handlePausarCola = () => {
    cancelQueueRef.current = true;
  };

  // --- FASE 3: GENERAR REPORTE WORD (WEBHOOK 3) ---
  const handleGenerarDocumento = async () => {
    if (completados.length === 0) {
      showToast('No hay equipos con análisis completo para generar el reporte.', 'error');
      return;
    }

    setIsGenerating(true);

    try {
      showToast('Procesando imágenes para el documento...', 'success');

      const equiposProcesados = await Promise.all(
        completados.map(async (eq) => {
          const rawImgs = eq.imagenes_urls || [];
          const imgsArray = Array.isArray(rawImgs) ? rawImgs : [rawImgs];

          const imagenesB64 = await Promise.all(
            imgsArray.map(async (item) => {
              const urlStr = typeof item === 'string' ? item : (item?.url || item?.src || item?.base64);
              if (!urlStr) return null;
              return await urlToBase64Navegador(urlStr);
            })
          );

          return {
            ...eq,
            imagenes_base64: imagenesB64.filter(Boolean)
          };
        })
      );

      const datosEmpresaRaw = localStorage.getItem('programa_seguridad_todos_datos');
      const datosEmpresa = datosEmpresaRaw ? JSON.parse(datosEmpresaRaw) : {};
      const logoEmpresaRaw = localStorage.getItem('company_logo') || null;
      const logoEmpresa = logoEmpresaRaw ? await urlToBase64Navegador(logoEmpresaRaw) : null;

      const payloadConsolidado = {
        user_id: userId,
        empresa: datosEmpresa.company_name || '',
        direccion: datosEmpresa.company_address || '',
        rfc: datosEmpresa.company_rfc || '',
        actividad: datosEmpresa.company_activity || '',
        total_trabajadores: datosEmpresa.total_workers || '',
        horarios: datosEmpresa.work_schedule || '',
        especialista: datosEmpresa.specialist_name || '',
        registro_stps: datosEmpresa.stps_register || '',
        logo: logoEmpresa,
        equipos: equiposProcesados
      };

      const blob = await generarDocumentoWord(payloadConsolidado);

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Programa_Seguridad_Maquinaria_NOM004.doc';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      // Marcar `aprobado: true` en la tabla `equipos` para todos los equipos impresos en el Word
      const idsImpresos = completados.map((eq) => eq.id).filter((id) => typeof id === 'number');
      if (idsImpresos.length > 0) {
        await dbService.marcarAprobados(idsImpresos);
        setEquipos((prev) =>
          prev.map((eq) => (idsImpresos.includes(eq.id) ? { ...eq, aprobado: true } : eq))
        );
      }

      showToast('Documento Word generado y equipos marcados como aprobados', 'success');
    } catch (error) {
      showToast('Error al generar el archivo: ' + error.message, 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  // Estilos "glass" reutilizables
  const glassCard =
    'rounded-3xl border border-white/60 bg-white/55 backdrop-blur-xl shadow-[0_8px_32px_rgba(0,32,96,0.08)]';
  const glassInput =
    'w-full rounded-xl border border-slate-200/80 bg-white/70 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 backdrop-blur transition outline-none focus:bg-white focus:border-[#002060]/40 focus:ring-2 focus:ring-[#002060]/20 disabled:opacity-60';

  const etiquetasFoto = ['Foto del equipo', 'Foto de la placa'];

  return (
    <div className="relative isolate min-h-screen overflow-x-hidden font-body text-slate-800">

      {/* Fondo decorativo para superficies translúcidas */}
      <div aria-hidden="true" className="fixed inset-0 -z-10 bg-linear-to-br from-slate-50 via-blue-50/70 to-indigo-100/60" />
      <div aria-hidden="true" className="fixed -top-24 -left-24 -z-10 w-96 h-96 rounded-full bg-[#002060]/15 blur-3xl" />
      <div aria-hidden="true" className="fixed top-1/3 -right-28 -z-10 w-[28rem] h-[28rem] rounded-full bg-sky-400/25 blur-3xl" />
      <div aria-hidden="true" className="fixed bottom-0 left-1/4 -z-10 w-96 h-96 rounded-full bg-indigo-400/20 blur-3xl" />

      {/* Componente reutilizable de notificaciones */}
      <NotificationToast toast={toast} onClose={closeToast} />

      {/* Modal de Generación de Word */}
      {isGenerating && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-md z-[80] flex items-center justify-center">
          <div className="bg-white/80 backdrop-blur-xl p-8 rounded-3xl shadow-2xl text-center max-w-xs border border-white/60">
            <div className="w-12 h-12 border-4 border-blue-200 border-t-[#002060] rounded-full animate-spin mx-auto mb-4"></div>
            <p className="font-title text-xl font-bold text-[#002060] mb-1">Generando Word...</p>
            <p className="text-xs text-slate-500">Consolidando tablas y matrices NOM-004</p>
          </div>
        </div>
      )}

      {/* =======================================================================
          LIGHTBOX · VISOR DE IMAGEN EN GRANDE CON SU NOMBRE REAL DEBAJO
          Se abre al dar clic sobre cualquier imagen y se cierra al dar clic en el desenfoque
         ======================================================================= */}
      {previewImage && createPortal(
        <div
          onClick={() => setPreviewImage(null)}
          className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-md flex flex-col items-center justify-center p-4 cursor-zoom-out animate-fadeIn"
        >
          <div className="flex flex-col items-center max-w-4xl w-full">
            <img
              src={previewImage.url}
              alt={previewImage.nombre}
              className="max-h-[76vh] max-w-full rounded-3xl shadow-2xl border border-white/30 object-contain bg-slate-900/40"
            />
            <div className="mt-4 px-5 py-2.5 rounded-full bg-white/85 backdrop-blur-xl border border-white shadow-lg flex items-center gap-2.5">
              <Icon className="w-4 h-4 text-[#002060]" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
              <span className="text-sm font-bold text-[#002060] break-all">{previewImage.nombre}</span>
            </div>
            <span className="mt-2 text-xs text-white/75 font-medium">
              Haz clic en cualquier parte del fondo desenfocado para regresar
            </span>
          </div>
        </div>,
        document.body
      )}

      {/* =======================================================================
          VENTANA LATERAL DESLIZABLE (SLIDE-OVER DRAWER)
          SOLO se abre al presionar el botón "Editar" y cubre por encima del Navbar
         ======================================================================= */}
      {createPortal(
        <div
          className={`fixed inset-0 z-[70] font-body text-slate-800 transition-all duration-300 ${
            equipoEnEdicion ? 'visible pointer-events-auto' : 'invisible pointer-events-none'
          }`}
          aria-hidden={!equipoEnEdicion}
        >
          {/* Fondo desenfocado que cubre toda la pantalla incluyendo el Navbar (clic afuera cierra el panel) */}
          <div
            onClick={() => setEditingId(null)}
            className={`absolute inset-0 bg-slate-950/45 backdrop-blur-md transition-opacity duration-300 ${
              equipoEnEdicion ? 'opacity-100' : 'opacity-0'
            }`}
          />

          {/* Panel lateral derecho a altura completa (inset-y-0) por encima del Navbar */}
          <aside
            className={`absolute inset-y-0 right-0 w-full ${
              isDrawerExpanded ? 'max-w-6xl' : 'max-w-2xl'
            } bg-white/95 backdrop-blur-2xl border-l border-white/70 shadow-[-20px_0_60px_rgba(0,32,96,0.18)] flex flex-col transition-all duration-300 ease-out ${
              equipoEnEdicion ? 'translate-x-0' : 'translate-x-full'
            }`}
          >
          {equipoEnEdicion && (
            <>
              {/* Pestaña lateral en el borde izquierdo para expandir / retraer */}
              <button
                type="button"
                onClick={() => setIsDrawerExpanded((prev) => !prev)}
                title={isDrawerExpanded ? 'Retraer barra lateral' : 'Expandir barra lateral'}
                aria-label={isDrawerExpanded ? 'Retraer barra lateral' : 'Expandir barra lateral'}
                className="hidden sm:flex items-center gap-1.5 absolute -left-10 top-1/2 -translate-y-1/2 px-2 py-3 rounded-l-2xl bg-[#002060] hover:bg-[#1d4ed8] text-white border border-r-0 border-white/30 shadow-lg transition cursor-pointer"
              >
                <Icon
                  className="w-4 h-4"
                  strokeWidth={2.5}
                  d={isDrawerExpanded ? 'M8.25 4.5l7.5 7.5-7.5 7.5' : 'M15.75 19.5L8.25 12l7.5-7.5'}
                />
              </button>

              {/* Cabecera del panel deslizable */}
              <div className="relative bg-linear-to-r from-[#002060] to-[#1d4ed8] text-white px-6 py-5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-blue-200">
                    {equipoEnEdicion.status === EQUIPO_STATUS.COMPLETADO
                      ? 'Equipo Completado · Ficha y Estudio NOM-004'
                      : `Grupo #${indiceEnEdicion >= 0 ? indiceEnEdicion + 1 : 1} · Edición de datos`}
                  </span>
                  <h2 className="font-title text-xl font-black uppercase tracking-wide truncate max-w-md">
                    {equipoEnEdicion.equipo || 'Equipo sin nombre'}
                  </h2>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsDrawerExpanded((prev) => !prev)}
                    title={isDrawerExpanded ? 'Retraer panel' : 'Expandir panel'}
                    aria-label={isDrawerExpanded ? 'Retraer panel' : 'Expandir panel'}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition cursor-pointer"
                  >
                    <Icon
                      className="w-4 h-4"
                      strokeWidth={2.25}
                      d={
                        isDrawerExpanded
                          ? 'M9 9V4.5M9 9H4.5M9 9L3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5l5.25 5.25'
                          : 'M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15'
                      }
                    />
                    <span className="hidden sm:inline">{isDrawerExpanded ? 'Retraer' : 'Expandir'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    aria-label="Cerrar panel"
                    className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition cursor-pointer"
                  >
                    <Icon className="w-5 h-5" strokeWidth={2.25} d="M6 18L18 6M6 6l12 12" />
                  </button>
                </div>
              </div>

              {/* Cuerpo scrollable del panel deslizable */}
              <div className="flex-1 overflow-y-auto overscroll-contain p-6 space-y-6">
                {/* Miniaturas del grupo seleccionado */}
                <div>
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Imágenes del grupo ({(equipoEnEdicion.imagenes_detalle || []).length})
                  </span>
                  <div className="grid grid-cols-2 gap-3">
                    {[0, 1].map((slotIdx) => {
                      const imgObj = (equipoEnEdicion.imagenes_detalle || [])[slotIdx];
                      return imgObj ? (
                        <div
                          key={slotIdx}
                          onClick={() => setPreviewImage(imgObj)}
                          className="relative aspect-[4/3] rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-100 shadow-sm cursor-zoom-in"
                        >
                          <img src={imgObj.url} alt={imgObj.nombre} className="w-full h-full object-cover" />
                          <div className="absolute inset-x-0 bottom-0 p-2 bg-linear-to-t from-slate-900/75 to-transparent">
                            <span className="block text-[10px] font-bold text-white truncate">{imgObj.nombre}</span>
                          </div>
                        </div>
                      ) : (
                        <div
                          key={slotIdx}
                          className="aspect-[4/3] rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 flex flex-col items-center justify-center gap-1 text-slate-400"
                        >
                          <Icon className="w-5 h-5" d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316zM16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0z" />
                          <span className="text-[10px] font-semibold">{etiquetasFoto[slotIdx]}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 1. REFERENCIA (Identificación y Área) */}
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-[#002060]">
                      <Icon className="w-4 h-4 text-[#002060]/70" d="M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3zM6 6h.008v.008H6V6z" />
                      Referencia
                    </span>
                    <span className="text-[10px] font-semibold text-slate-400">opcional</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="relative">
                      <label className="sr-only">Identificación</label>
                      <Icon className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" d="M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3zM6 6h.008v.008H6V6z" />
                      <input
                        type="text"
                        value={equipoEnEdicion.identificacion || ''}
                        onChange={(e) => actualizarCampoLocal(equipoEnEdicion.id, 'identificacion', e.target.value)}
                        disabled={queueProgress.running}
                        placeholder="Identificación / Tag"
                        className={`${glassInput} pl-10 pr-3`}
                      />
                    </div>

                    <div className="relative">
                      <label className="sr-only">Área</label>
                      <Icon className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0zM19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
                      <input
                        type="text"
                        value={equipoEnEdicion.departamento || ''}
                        onChange={(e) => actualizarCampoLocal(equipoEnEdicion.id, 'departamento', e.target.value)}
                        disabled={queueProgress.running}
                        placeholder="Área / Departamento"
                        className={`${glassInput} pl-10 pr-3`}
                      />
                    </div>
                  </div>
                </div>

                {/* 2. NOMBRE DEL EQUIPO */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">
                    Nombre del Equipo <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={equipoEnEdicion.equipo || ''}
                    onChange={(e) => actualizarCampoLocal(equipoEnEdicion.id, 'equipo', e.target.value)}
                    disabled={queueProgress.running}
                    placeholder="Marca y modelo · Ej. Torno Paralelo"
                    className={`${glassInput} px-4`}
                  />
                </div>

                {/* 3. DESCRIPCIÓN TÉCNICA */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">
                    Descripción técnica <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={4}
                    value={equipoEnEdicion.descripcion_manual || ''}
                    onChange={(e) => actualizarCampoLocal(equipoEnEdicion.id, 'descripcion_manual', e.target.value)}
                    disabled={queueProgress.running}
                    placeholder="Funcionamiento, partes móviles, puntos de operación y fuentes de energía..."
                    className={`${glassInput} px-4 resize-none`}
                  />
                </div>

                {/* 4. ESTUDIO NOM-004 (DEBAJO DE NOMBRE Y DESCRIPCIÓN EN LA BARRA LATERAL) */}
                {equipoEnEdicion.status === EQUIPO_STATUS.COMPLETADO && (
                  <div className="pt-4 border-t border-slate-200/80 space-y-5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-[#002060]">
                        <Icon className="w-4 h-4 text-emerald-600" strokeWidth={2.25} d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        Estudio de Riesgos NOM-004-STPS
                      </span>
                      <span className="text-[10px] px-2.5 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-800">
                        Completado
                      </span>
                    </div>

                    {/* Tabla 1: Riesgos por Tipo Evaluados */}
                    <div>
                      <p className="text-[11px] font-extrabold uppercase text-slate-600 mb-2">
                        Riesgos por Tipo Evaluados
                      </p>
                      <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/85 shadow-2xs">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-100/90 text-slate-800 font-bold">
                              <th className="p-2.5">Riesgo Potencial</th>
                              <th className="p-2.5 w-24 text-center">Estado</th>
                              <th className="p-2.5">Medidas de Control</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70">
                            {CATALOGO_RIESGOS.map(({ code, label }) => {
                              const riesgosObj =
                                equipoEnEdicion.riesgos && typeof equipoEnEdicion.riesgos === 'object'
                                  ? equipoEnEdicion.riesgos
                                  : {};
                              const r = riesgosObj[code] || {};
                              const presente = Boolean(r.presente);
                              return (
                                <tr key={code}>
                                  <td className="p-2.5 font-semibold text-slate-800">{label}</td>
                                  <td className="p-2.5 text-center">
                                    <span
                                      className={`px-2 py-0.5 rounded-full font-bold text-[11px] ${
                                        presente ? 'bg-red-100 text-red-800' : 'bg-slate-100 text-slate-500'
                                      }`}
                                    >
                                      {presente ? 'Presente' : 'Ausente'}
                                    </span>
                                  </td>
                                  <td className="p-2.5 text-slate-600">
                                    {r.observacion || (presente ? '-' : 'No aplica')}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Tabla 2: Matriz de Valoración NOM-004 */}
                    <div>
                      <p className="text-[11px] font-extrabold uppercase text-slate-600 mb-2">
                        Matriz de Valoración NOM-004
                      </p>
                      <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/85 shadow-2xs">
                        <table className="w-full text-xs border-collapse text-center">
                          <thead>
                            <tr className="bg-[#002060] text-white">
                              <th className="p-2">Riesgo</th>
                              <th className="p-2">Tipo de Daño</th>
                              <th className="p-2">Grav.</th>
                              <th className="p-2">Prob.</th>
                              <th className="p-2">Valor</th>
                              <th className="p-2">Nivel</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70">
                            {Array.isArray(equipoEnEdicion.matriz) && equipoEnEdicion.matriz.length > 0 ? (
                              equipoEnEdicion.matriz.map((row, idx) => (
                                <tr key={idx}>
                                  <td className="p-2 font-bold uppercase">{row.riesgo}</td>
                                  <td className="p-2 text-left">{row.tipo_daño || row.tipo_danio}</td>
                                  <td className="p-2 font-bold">{row.gravedad}</td>
                                  <td className="p-2 font-bold">{row.probabilidad}</td>
                                  <td className="p-2 font-extrabold">{row.valor}</td>
                                  <td className={`p-2 ${getNivelBadgeClass(row.valor)}`}>
                                    {row.nivel}
                                  </td>
                                </tr>
                              ))
                            ) : (
                              <tr>
                                <td colSpan="6" className="p-3 text-slate-400 italic">
                                  Sin riesgos presentes registrados en la matriz.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Pie fijo del panel deslizable */}
              <div className="p-5 border-t border-slate-200/80 bg-white/80 backdrop-blur flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs transition"
                >
                  Cerrar
                </button>

                <button
                  type="button"
                  onClick={() => handleGuardarBorrador(equipoEnEdicion, true)}
                  disabled={queueProgress.running || savingId === equipoEnEdicion.id}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-linear-to-r from-[#002060] to-[#1d4ed8] text-white font-bold text-xs shadow-md shadow-[#002060]/20 hover:shadow-lg transition disabled:opacity-50"
                >
                  <Icon className="w-4 h-4" d="M4.5 12.75l6 6 9-13.5" />
                  {savingId === equipoEnEdicion.id ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </>
          )}
        </aside>
        </div>,
        document.body
      )}

      {/* =======================================================================
          ENCABEZADO AZUL ARRIBA (EN LA MISMA POSICIÓN QUE EN ANALISISDATOS)
         ======================================================================= */}
      <div className="max-w-5xl mx-auto px-4 pt-10">
        <header className="relative overflow-hidden rounded-3xl bg-[#002060]/90 backdrop-blur-xl text-white px-6 py-8 md:px-10 shadow-lg mb-8">
          <div aria-hidden="true" className="absolute -right-10 -top-10 w-48 h-48 rounded-full bg-white/10 blur-2xl" />
          <div className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div>
              <p className="text-blue-200 text-[11px] font-bold uppercase tracking-widest mb-1">
                Fase 2 y 3 · Grupos de Imágenes y Reporte
              </p>
              <h1 className="font-title text-3xl md:text-4xl font-black uppercase tracking-wide">
                Mis Equipos
              </h1>
              <p className="text-blue-100/80 text-sm mt-1">
                {proyecto ? (
                  <>
                    Estudio: <span className="font-semibold text-white">{proyecto.titulo_proyecto}</span>
                    {proyecto.razon_social ? ` · ${proyecto.razon_social}` : ''}
                  </>
                ) : (
                  'Organiza las imágenes por grupo, edita sus datos y analiza con IA.'
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-full text-xs font-bold border bg-amber-400/20 border-amber-300/40 text-amber-100 backdrop-blur">
                <span className="w-5 h-5 rounded-full bg-amber-400 text-[#002060] flex items-center justify-center text-[10px] font-black">
                  {borradores.length}
                </span>
                Grupos
              </span>

              <span className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-full text-xs font-bold border bg-emerald-400/20 border-emerald-300/40 text-emerald-100 backdrop-blur">
                <span className="w-5 h-5 rounded-full bg-emerald-400 text-[#002060] flex items-center justify-center text-[10px] font-black">
                  {completados.length}
                </span>
                Completados
              </span>

              {borradores.length > 0 && (
                <button
                  type="button"
                  onClick={handleAnalizarTodos}
                  disabled={queueProgress.running || isGenerating}
                  className="flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#002060] hover:bg-blue-50 disabled:opacity-50 font-bold text-xs shadow-md transition cursor-pointer disabled:cursor-not-allowed"
                >
                  <Icon className="w-4 h-4" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
                  {queueProgress.running
                    ? `${queueProgress.current}/${queueProgress.total}...`
                    : 'Analizar todos'}
                </button>
              )}

              {completados.length > 0 && (
                <button
                  type="button"
                  onClick={handleGenerarDocumento}
                  disabled={isGenerating || queueProgress.running}
                  className="flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-400 text-[#002060] hover:bg-emerald-300 disabled:opacity-50 font-bold text-xs shadow-md transition cursor-pointer disabled:cursor-not-allowed"
                >
                  <Icon className="w-4 h-4" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m.75 12l3 3m0 0l3-3m-3 3v-6m-1.5-9H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                  Exportar Word
                </button>
              )}
            </div>
          </div>
        </header>
      </div>

      {/* =======================================================================
          LAYOUT PRINCIPAL EN 2 COLUMNAS:
          Izquierda: Cuadro alto con scroll para imágenes subidas por Drive (con "huella" transparente)
          Derecha: Grupos de imágenes en borrador (con botón "+") y equipos completados
         ======================================================================= */}
      <div className="max-w-7xl mx-auto px-4 pb-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

          {/* COLUMNA IZQUIERDA · LISTA DE DRIVE CON HUELLA TRANSPARENTE DE IMÁGENES DISTRIBUIDAS */}
          <aside
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverTarget('drive-tray');
            }}
            onDragLeave={() => setDragOverTarget(null)}
            onDrop={handleDropEnBandejaDrive}
            className={`${glassCard} lg:col-span-4 xl:col-span-3 lg:sticky lg:top-6 h-[28rem] lg:h-[calc(100vh-3rem)] flex flex-col overflow-hidden transition ${
              dragOverTarget === 'drive-tray' ? 'ring-2 ring-sky-400 bg-sky-50/70' : ''
            }`}
          >
            <div className="p-5 border-b border-slate-200/60 bg-white/40">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-title text-base font-black text-[#002060] uppercase tracking-wide">
                  <Icon className="w-5 h-5 text-sky-600" d="M2.25 15a4.5 4.5 0 004.5 4.5H18a3.75 3.75 0 001.332-7.257 3 3 0 00-3.758-3.848 5.25 5.25 0 00-10.233 2.33A4.502 4.502 0 002.25 15z" />
                  Imágenes Drive
                </h2>
                <span
                  title="Imágenes disponibles sin agrupar / Total del lote"
                  className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200/80"
                >
                  {disponiblesEnDrive} libres · {drivePool.length} total
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Las distribuidas dejan su huella transparente; arrastra las libres a un grupo
              </p>
            </div>

            {/* Lista con scroll vertical que ocupa toda la altura restante */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
              {drivePool.map((img) => {
                const grupoAsignado = asignacionPorImagenId.get(img.id);
                const estaDistribuida = Boolean(grupoAsignado);

                return (
                  <div
                    key={img.id}
                    draggable={!estaDistribuida}
                    onDragStart={(e) => !estaDistribuida && handleDragStart(e, { image: img, sourceGroupId: null })}
                    onClick={() => setPreviewImage(img)}
                    title={
                      estaDistribuida
                        ? `Huella de "${img.nombre}" (asignada a ${grupoAsignado})`
                        : `Arrastra "${img.nombre}" a un grupo o haz clic para verla en grande`
                    }
                    className={`group flex items-center gap-3 p-2.5 rounded-2xl border transition select-none ${
                      estaDistribuida
                        ? 'border-dashed border-slate-300/70 bg-white/25 opacity-35 grayscale cursor-zoom-in hover:opacity-55'
                        : 'border-white/90 bg-white/80 hover:bg-white shadow-sm cursor-grab active:cursor-grabbing'
                    }`}
                  >
                    <div className="relative w-14 h-12 rounded-xl overflow-hidden border border-white/80 bg-slate-200 shrink-0">
                      <img
                        src={img.url}
                        alt={img.nombre}
                        className="w-full h-full object-cover pointer-events-none"
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-800 truncate">
                        {img.nombre}
                      </p>
                      <div className="flex items-center gap-1.5 mt-1">
                        {estaDistribuida ? (
                          <span className="text-[10px] font-bold text-slate-600 bg-slate-200/80 px-2 py-0.5 rounded-full">
                            En {grupoAsignado}
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full">
                            Disponible · Arrastrar
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="p-3.5 border-t border-slate-200/60 bg-white/40 text-center">
              <Link
                to="/analisis-datos"
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#002060]/10 hover:bg-[#002060] text-[#002060] hover:text-white font-bold text-xs transition"
              >
                <Icon className="w-4 h-4" d="M12 4.5v15m7.5-7.5h-15" />
                Importar o subir fotos
              </Link>
            </div>
          </aside>

          {/* COLUMNA DERECHA · GRUPOS DE IMÁGENES EN BORRADOR + COMPLETADOS */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-6">

            {/* Barra de progreso de la Cola Secuencial */}
            {queueProgress.running && (
              <div className={`${glassCard} p-5 flex flex-col md:flex-row items-center justify-between gap-4`}>
                <div className="flex items-center gap-4 w-full">
                  <div className="w-8 h-8 border-4 border-blue-200 border-t-[#002060] rounded-full animate-spin shrink-0"></div>
                  <div className="w-full">
                    <div className="flex justify-between text-xs font-bold text-[#002060] uppercase mb-1">
                      <span>Analizando en cola secuencial</span>
                      <span>{queueProgress.current} de {queueProgress.total}</span>
                    </div>
                    <p className="text-sm font-semibold text-slate-700 truncate mb-2">
                      {queueProgress.currentName}
                    </p>
                    <div className="w-full bg-blue-100/80 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-linear-to-r from-[#002060] to-[#1d4ed8] h-full transition-all duration-300"
                        style={{ width: `${Math.round((queueProgress.current / queueProgress.total) * 100)}%` }}
                      />
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handlePausarCola}
                  className="shrink-0 px-4 py-2 rounded-xl border border-slate-300/80 bg-white/70 hover:bg-white text-slate-700 font-bold text-xs transition"
                >
                  Pausar
                </button>
              </div>
            )}

            {!fkEvaluacion ? (
              <section className={`${glassCard} p-10 text-center`}>
                <p className="font-title text-xl font-black text-[#002060] uppercase mb-1">No hay un estudio activo</p>
                <p className="text-sm text-slate-600 mb-5">Entra a un estudio desde Datos Empresariales para ver sus equipos.</p>
                <Link
                  to="/formulario"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[#002060] text-white font-bold shadow-lg shadow-[#002060]/25 transition hover:bg-[#001040]"
                >
                  Ir a Datos Empresariales
                </Link>
              </section>
            ) : isLoading ? (
              <div className="flex items-center justify-center py-24">
                <div className="w-12 h-12 border-4 border-blue-200 border-t-[#002060] rounded-full animate-spin"></div>
              </div>
            ) : (
              <div className="space-y-6">

                {/* =====================================================================
                    ZONA A · GRUPOS DE IMÁGENES EN BORRADOR (CON BOTÓN "+" PARA CREAR GRUPO VACÍO)
                   ===================================================================== */}
                <div className="rounded-[2rem] border border-white/60 bg-white/25 backdrop-blur-sm p-4 md:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4 px-1">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-[#002060] bg-[#002060]/10 border border-[#002060]/15 px-3 py-1 rounded-full">
                        <Icon className="w-3.5 h-3.5" strokeWidth={2.25} d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
                        Grupos en borrador · {borradores.length}
                      </span>

                      {/* Botón "+" al lado de "Grupos en borrador" para crear un grupo vacío */}
                      <button
                        type="button"
                        onClick={handleCrearGrupoVacio}
                        title="Crear un nuevo grupo vacío"
                        aria-label="Crear un nuevo grupo vacío"
                        className="w-7 h-7 rounded-full bg-[#002060] hover:bg-[#1d4ed8] text-white flex items-center justify-center shadow-sm hover:scale-105 active:scale-95 transition cursor-pointer"
                      >
                        <Icon className="w-4 h-4" strokeWidth={2.75} d="M12 4.5v15m7.5-7.5h-15" />
                      </button>

                      <span className="text-xs text-slate-500 hidden sm:inline">
                        Clic en foto para ampliar · Arrastra entre grupos · Editar abre los datos
                      </span>
                    </div>
                  </div>

                  {borradores.length === 0 ? (
                    <div className={`${glassCard} p-8 text-center text-sm text-slate-500`}>
                      <p className="mb-3">No hay grupos en borrador. Presiona el botón <strong>+</strong> arriba para crear un grupo vacío.</p>
                      <button
                        type="button"
                        onClick={handleCrearGrupoVacio}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#002060] text-white font-bold text-xs shadow transition hover:bg-[#1d4ed8]"
                      >
                        <Icon className="w-4 h-4" strokeWidth={2.5} d="M12 4.5v15m7.5-7.5h-15" />
                        Crear grupo vacío
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      {borradores.map((item, index) => {
                        console.log(item, "ddededde")
                        const imagenesGrupo = Array.isArray(item.imagenes_detalle) ? item.imagenes_detalle : [];
                        const estadoCola = itemStatus[item.id];
                        const estaAnalizandoEste = estadoCola?.state === 'analyzing';
                        const tieneCambios = Boolean(dirtyIds[item.id]);
                        const tieneDatos = Boolean((item.equipo || '').trim() && (item.descripcion_manual || '').trim());

                        return (
                          <article
                            key={item.id}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDragOverTarget(`group-${item.id}`);
                            }}
                            onDragLeave={() => setDragOverTarget(null)}
                            onDrop={(e) => handleDropEnGrupo(e, item.id, null)}
                            className={`${glassCard} p-5 flex flex-col justify-between gap-4 transition hover:shadow-xl ${
                              dragOverTarget === `group-${item.id}`
                                ? 'ring-2 ring-sky-500 bg-sky-50/70'
                                : estaAnalizandoEste
                                  ? 'ring-2 ring-blue-400/80'
                                  : estadoCola?.state === 'error'
                                    ? 'ring-2 ring-red-300/80'
                                    : ''
                            }`}
                          >
                            {/* Cabecera del Grupo de Imágenes */}
                            <div>
                              <div className="flex items-center justify-between gap-2 mb-3">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#002060] bg-[#002060]/10 px-3 py-1 rounded-full shrink-0">
                                    Grupo #{index + 1}
                                  </span>
                                  {(item.equipo || item.nombre_ref) && (
                                    <span
                                      className="text-xs font-bold text-slate-700 truncate capitalize"
                                      title={item.equipo || item.nombre_ref}
                                    >
                                      {item.equipo || item.nombre_ref}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {tieneCambios && (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800">
                                      Sin guardar
                                    </span>
                                  )}
                                  {estaAnalizandoEste ? (
                                    <span className="text-[10px] px-2.5 py-0.5 rounded-full font-bold bg-[#002060] text-white flex items-center gap-1">
                                      <span className="w-2 h-2 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                                      Analizando
                                    </span>
                                  ) : (
                                    <span
                                      className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold ${
                                        tieneDatos
                                          ? 'bg-emerald-100/80 text-emerald-800'
                                          : 'bg-slate-200/70 text-slate-600'
                                      }`}
                                    >
                                      {tieneDatos ? 'Datos listos' : 'Datos ocultos'}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Las 2 ranuras de imagen del grupo:
                                  - Clic abre la imagen en grande con su nombre real debajo
                                  - Hover muestra la tachita (✕) para regresarla a la lista de Drive
                                  - Drag & Drop permite moverla a otro grupo */}
                              <div className="grid grid-cols-2 gap-3">
                                {[0, 1].map((slotIdx) => {
                                  const imgObj = imagenesGrupo[slotIdx];
                                  console.log(imgObj, "iji");
                                  const slotKey = `slot-${item.id}-${slotIdx}`;

                                  return imgObj ? (
                                    <div
                                      key={slotIdx}
                                      draggable
                                      onDragStart={(e) => handleDragStart(e, { image: imgObj, sourceGroupId: item.id })}
                                      onDragOver={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setDragOverTarget(slotKey);
                                      }}
                                      onDragLeave={() => setDragOverTarget(null)}
                                      onDrop={(e) => handleDropEnGrupo(e, item.id, slotIdx)}
                                      onClick={() => setPreviewImage(imgObj)}
                                      title={`Clic para ver "${imgObj.nombre}" en grande · Arrastra para mover a otro grupo`}
                                      className={`group/img relative aspect-[4/3] rounded-2xl overflow-hidden border bg-slate-100 shadow-sm cursor-zoom-in select-none transition ${
                                        dragOverTarget === slotKey
                                          ? 'ring-2 ring-sky-500 scale-[1.02]'
                                          : 'border-white/80'
                                      }`}
                                    >
                                      <img
                                        src={imgObj.origen==='drive'? `http://72.60.171.96:3009/api/images/${imgObj.id}`: imgObj.url}
                                        alt={imgObj.nombre}
                                        className="w-full h-full object-cover transition-transform duration-300 group-hover/img:scale-105 pointer-events-none"
                                      />

                                      {/* Tachita (✕) al pasar el cursor: devuelve la imagen a la lista de Drive y colorea su huella */}
                                      <button
                                        type="button"
                                        onClick={(e) => handleDevolverImagenADrive(item.id, imgObj.id, e)}
                                        title="Quitar del grupo y devolver a la lista de Drive"
                                        aria-label={`Devolver ${imgObj.nombre} a la lista de Drive`}
                                        className="absolute top-2 right-2 w-7 h-7 rounded-full bg-slate-900/75 hover:bg-red-600 text-white flex items-center justify-center shadow-md opacity-0 group-hover/img:opacity-100 focus:opacity-100 transition cursor-pointer"
                                      >
                                        <Icon className="w-4 h-4" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                                      </button>

                                      <div className="absolute inset-x-0 bottom-0 p-2 bg-linear-to-t from-slate-950/80 via-slate-900/35 to-transparent">
                                        <span className="block text-[10px] font-bold text-white truncate">
                                          {imgObj.nombre}
                                        </span>
                                        <span
                                          className={`inline-block text-[9px] font-bold px-1.5 py-0.2 rounded ${
                                            imgObj.placa
                                              ? 'bg-amber-400/90 text-slate-950'
                                              : imgObj.es_alternativa
                                                ? 'text-sky-200'
                                                : 'text-blue-200'
                                          }`}
                                        >
                                          {imgObj.placa
                                            ? 'Placa · Se envía a IA'
                                            : imgObj.es_alternativa
                                              ? 'Vista alternativa'
                                              : 'Foto del equipo'}
                                        </span>
                                      </div>
                                    </div>
                                  ) : (
                                    <div
                                      key={slotIdx}
                                      onDragOver={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setDragOverTarget(slotKey);
                                      }}
                                      onDragLeave={() => setDragOverTarget(null)}
                                      onDrop={(e) => handleDropEnGrupo(e, item.id, slotIdx)}
                                      className={`aspect-[4/3] rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-1 p-2 text-center transition ${
                                        dragOverTarget === slotKey
                                          ? 'border-sky-500 bg-sky-100/60 text-[#002060] scale-[1.02]'
                                          : 'border-slate-300/70 bg-white/35 text-slate-400'
                                      }`}
                                    >
                                      <Icon
                                        className="w-5 h-5"
                                        d={
                                          slotIdx === 0
                                            ? 'M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316zM16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0z'
                                            : 'M3.75 4.875c0-.621.504-1.125 1.125-1.125h14.25c.621 0 1.125.504 1.125 1.125v14.25c0 .621-.504 1.125-1.125 1.125H4.875A1.125 1.125 0 013.75 19.125V4.875zM7.5 8.25h9m-9 3.75h9m-9 3.75h5.25'
                                        }
                                      />
                                      <span className="text-[10px] font-bold">{etiquetasFoto[slotIdx]}</span>
                                      <span className="text-[9px] opacity-75">Arrastra una imagen aquí</span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Error individual si falló en la cola */}
                            {estadoCola?.state === 'error' && estadoCola.error && (
                              <div className="px-3.5 py-2.5 rounded-xl bg-red-100/70 border border-red-300/60 text-[11px] text-red-900 font-medium">
                                {estadoCola.error}
                              </div>
                            )}

                            {/* Las 3 opciones del cuadro: Eliminar · Editar (único que abre el panel lateral) · Analizar imágenes */}
                            <div className="pt-3 border-t border-slate-200/60 flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => handleEliminar(item.id)}
                                disabled={queueProgress.running}
                                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-red-200/80 bg-white/60 hover:bg-red-50 text-red-600 font-bold text-xs transition disabled:opacity-50"
                              >
                                <Icon className="w-4 h-4" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                                Eliminar
                              </button>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingId(item.id)}
                                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#002060]/25 bg-white/80 hover:bg-white text-[#002060] font-bold text-xs shadow-2xs transition cursor-pointer"
                                >
                                  <Icon className="w-4 h-4" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z" />
                                  Editar
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleAnalizarUno(item)}
                                  disabled={queueProgress.running || savingId === item.id || imagenesGrupo.length === 0}
                                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-linear-to-r from-[#002060] to-[#1d4ed8] text-white font-bold text-xs shadow-md shadow-[#002060]/20 hover:shadow-lg transition disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <Icon className="w-4 h-4" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
                                  Analizar imágenes
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Separador sutil */}
                <div className="flex items-center gap-4 px-4" aria-hidden="true">
                  <span className="flex-1 h-px bg-linear-to-r from-transparent via-slate-300/70 to-slate-300/70" />
                  <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">NOM-004</span>
                  <span className="flex-1 h-px bg-linear-to-l from-transparent via-slate-300/70 to-slate-300/70" />
                </div>

                {/* =====================================================================
                    ZONA B · EQUIPOS COMPLETADOS (LISTOS PARA REPORTE WORD · FASE 3)
                   ===================================================================== */}
                <div className="rounded-[2rem] border border-emerald-200/60 bg-emerald-100/20 backdrop-blur-sm p-4 md:p-5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-4 px-1">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-emerald-800 bg-emerald-100/80 border border-emerald-200/80 px-3 py-1 rounded-full">
                      <Icon className="w-3.5 h-3.5" strokeWidth={2.5} d="M4.5 12.75l6 6 9-13.5" />
                      Completados · {completados.length}
                    </span>
                    <span className="text-xs text-slate-500">Listos para exportar a Word</span>
                  </div>

                  {completados.length === 0 ? (
                    <div className={`${glassCard} p-6 text-center text-sm text-slate-500`}>
                      Aún no hay equipos con análisis completo.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {completados.map((item) => {
                        const primeraImg = (item.imagenes_detalle || [])[0] || null;
                        const matriz = Array.isArray(item.matriz) ? item.matriz : [];
                       
                        return (
                          <article key={item.id} className={`${glassCard} p-5`}>
                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                              <div className="lg:col-span-7 flex items-center gap-4 min-w-0">
                                {primeraImg && (
                                  <img
                                    src={primeraImg.origen==='drive'?`http://72.60.171.96:3009/api/images/${primeraImg.id}`: primeraImg.url}
                                    alt={primeraImg.nombre}
                                    onClick={() => setPreviewImage(primeraImg)}
                                    className="w-16 h-16 rounded-2xl object-cover border border-white/80 shadow-sm shrink-0 cursor-zoom-in"
                                  />
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h3 className="font-bold text-base text-[#002060] truncate">
                                      {item.equipo || 'Sin nombre'}
                                    </h3>
                                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-emerald-100/80 text-emerald-800">
                                      Analizado · {matriz.length} riesgo(s)
                                    </span>
                                    {item.aprobado && (
                                      <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-blue-100 text-[#002060]">
                                        ✓ Aprobado · Word
                                      </span>
                                    )}
                                  </div>
                                  {item.descripcion_manual && (
                                    <p className="text-xs text-slate-500 line-clamp-1 mt-1">
                                      {item.descripcion_manual}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="lg:col-span-5 flex flex-wrap items-center justify-between lg:justify-end gap-2">
                                {(item.identificacion || item.departamento) && (
                                  <div className="flex flex-wrap items-center gap-1.5 mr-1">
                                    {item.identificacion && (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-white/70 border border-slate-200/80 px-2.5 py-1 rounded-xl">
                                        <Icon className="w-3.5 h-3.5 text-slate-400" d="M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3zM6 6h.008v.008H6V6z" />
                                        {item.identificacion}
                                      </span>
                                    )}
                                    {item.departamento && (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-white/70 border border-slate-200/80 px-2.5 py-1 rounded-xl">
                                        <Icon className="w-3.5 h-3.5 text-slate-400" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0zM19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
                                        {item.departamento}
                                      </span>
                                    )}
                                  </div>
                                )}

                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingId(item.id)}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#002060]/25 bg-white/80 hover:bg-white text-[#002060] font-bold text-xs shadow-2xs transition cursor-pointer"
                                  >
                                    <Icon className="w-4 h-4" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z" />
                                    Editar / Ver estudio
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleEliminar(item.id)}
                                    disabled={queueProgress.running}
                                    title="Eliminar equipo"
                                    aria-label="Eliminar equipo"
                                    className="p-2 rounded-xl border border-red-200/70 bg-red-50/60 hover:bg-red-100/80 text-red-600 transition disabled:opacity-50 cursor-pointer"
                                  >
                                    <Icon className="w-4 h-4" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>

              </div>
            )}

            {/* Pie de navegación */}
            <footer className="pt-2 flex flex-col-reverse md:flex-row md:items-center md:justify-between gap-3">
              <Link
                to="/analisis-datos"
                className="flex items-center justify-center gap-2 px-6 py-3 rounded-2xl border border-white/70 bg-white/50 backdrop-blur text-slate-700 font-bold transition hover:bg-white/90"
              >
                <Icon className="w-5 h-5" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
                Registrar equipo
              </Link>

              <div className="flex flex-col md:flex-row gap-3">
                {borradores.length > 0 && (
                  <button
                    type="button"
                    onClick={handleAnalizarTodos}
                    disabled={queueProgress.running || isGenerating}
                    className="flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-[#002060] text-white font-bold shadow-lg shadow-[#002060]/25 transition hover:bg-[#001040] hover:-translate-y-0.5 disabled:opacity-50"
                  >
                    <Icon className="w-5 h-5" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
                    Analizar todos ({borradores.length})
                  </button>
                )}

                {completados.length > 0 && (
                  <button
                    type="button"
                    onClick={handleGenerarDocumento}
                    disabled={isGenerating || queueProgress.running}
                    className="flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-emerald-600 text-white font-bold shadow-lg shadow-emerald-900/20 transition hover:bg-emerald-700 hover:-translate-y-0.5 disabled:opacity-50"
                  >
                    <Icon className="w-5 h-5" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m.75 12l3 3m0 0l3-3m-3 3v-6m-1.5-9H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                    Exportar Word ({completados.length})
                  </button>
                )}
              </div>
            </footer>

          </div>
        </div>
      </div>
    </div>
  );
}

// Ícono de trazo (estilo Heroicons outline)
function Icon({ d, className = 'w-5 h-5', strokeWidth = 1.75 }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}
