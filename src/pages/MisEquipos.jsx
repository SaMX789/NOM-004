import { useEffect, useRef, useState } from 'react';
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
import { ALERTAS } from '../constants/alertas';
import Icono from '../components/mis-equipos/Icono';
import PanelImagenesDrive from '../components/mis-equipos/PanelImagenesDrive';
import TarjetaGrupoBorrador, { TarjetaGrupoBorradorSkeleton } from '../components/mis-equipos/TarjetaGrupoBorrador';
import ListaEquiposCompletados from '../components/mis-equipos/ListaEquiposCompletados';
import BarraLateralDeslizable from '../components/mis-equipos/BarraLateralDeslizable';
import VisorImagenAmpliada from '../components/mis-equipos/VisorImagenAmpliada';
import ModalConfirmarEliminacion from '../components/mis-equipos/ModalConfirmarEliminacion';
import {
  GLASS_CARD,
  claveUnicaImagen,
  extraerImagenesDetalle,
  resolverSrcImagen,
  urlToBase64Navegador
} from '../components/mis-equipos/equiposHelpers';

const coincideImagenDescargada = (item, dbId, fileId) =>
  (item.db_id || item.id) === dbId || (Boolean(fileId) && item.file_id === fileId);

const CONCURRENCIA_MINIATURAS = 4;

export default function MisEquipos() {
  const { userId } = useAuth();

  // Estudio activo validado contra el usuario autenticado actual
  const proyecto = obtenerProyectoActivo(userId);
  const fkEvaluacion = proyecto?.evaluacion_id ?? null;

  const [equipos, setEquipos] = useState([]);
  const [drivePool, setDrivePool] = useState([]);
  const [dirtyIds, setDirtyIds] = useState({});
  const [savingId, setSavingId] = useState(null);
  const [itemStatus, setItemStatus] = useState({});
  const [editingId, setEditingId] = useState(null);
  const [isDrawerExpanded, setIsDrawerExpanded] = useState(false);
  const [previewImage, setPreviewImage] = useState(null);
  const [dragOverTarget, setDragOverTarget] = useState(null);

  const [queueProgress, setQueueProgress] = useState({
    running: false,
    current: 0,
    total: 0,
    currentName: ''
  });
  const cancelQueueRef = useRef(false);
  const isDraggingImgRef = useRef(false);
  const autoScrollSpeedRef = useRef(0);

  const [isLoading, setIsLoading] = useState(Boolean(fkEvaluacion));
  const [isGenerating, setIsGenerating] = useState(false);
  const [equipoAEliminar, setEquipoAEliminar] = useState(null);
  const [eliminando, setEliminando] = useState(false);
  const { toast, showToast, closeToast } = useNotification();

  // Auto-scroll suave de la ventana cuando se arrastra una imagen cerca del borde superior o inferior
  useEffect(() => {
    const UMBRAL_PX = 120;
    const VELOCIDAD_MAX = 18;
    let rafId = null;

    const tick = () => {
      if (!isDraggingImgRef.current || autoScrollSpeedRef.current === 0) {
        rafId = null;
        return;
      }
      window.scrollBy(0, autoScrollSpeedRef.current);
      rafId = requestAnimationFrame(tick);
    };

    const onDragOver = (e) => {
      if (!isDraggingImgRef.current) return;
      const y = e.clientY;
      const alto = window.innerHeight;

      let speed = 0;
      if (y < UMBRAL_PX) {
        speed = -Math.max(4, Math.ceil(((UMBRAL_PX - y) / UMBRAL_PX) * VELOCIDAD_MAX));
      } else if (y > alto - UMBRAL_PX) {
        speed = Math.max(4, Math.ceil(((y - (alto - UMBRAL_PX)) / UMBRAL_PX) * VELOCIDAD_MAX));
      }

      autoScrollSpeedRef.current = speed;
      if (speed !== 0 && rafId === null) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const detener = () => {
      isDraggingImgRef.current = false;
      autoScrollSpeedRef.current = 0;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragend', detener);
    window.addEventListener('drop', detener);
    return () => {
      detener();
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragend', detener);
      window.removeEventListener('drop', detener);
    };
  }, []);

  // Cerrar el visor de imagen o la barra lateral con la tecla Escape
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

  // Bloquear scroll del documento mientras esté abierto el panel lateral o el visor de imagen
  useEffect(() => {
    if (!editingId && !previewImage) return;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';

    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [editingId, previewImage]);

  // Carga inicial desde Supabase + descarga de miniaturas de Drive desde el VPS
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

        // Incluir TODAS las imágenes únicas (deduplicadas por file_id / id) en la bandeja izquierda
        const imagenesDeEquipos = lista.flatMap((eq) => extraerImagenesDetalle(eq, Infinity));
        setDrivePool(() => {
          const mapa = new Map();
          imagenesDeEquipos.forEach((img) => {
            const clave = claveUnicaImagen(img);
            if (!clave) return;
            const existente = mapa.get(clave);
            if (!existente || (!esUrlPublicaSupabase(existente.url) && esUrlPublicaSupabase(img.url))) {
              mapa.set(clave, img);
            }
          });
          return Array.from(mapa.values());
        });

        // Mostrar de inmediato las tarjetas y el panel izquierdo con skeletons en las fotos pendientes
        setIsLoading(false);

        const mapaPendientes = new Map();
        imagenesDeEquipos.forEach((img) => {
          if (
            img.origen === 'drive' &&
            (img.db_id || typeof img.id === 'number') &&
            !esUrlPublicaSupabase(img.url) &&
            !String(img.url || '').startsWith('blob:')
          ) {
            const clave = claveUnicaImagen(img);
            if (clave && !mapaPendientes.has(clave)) {
              mapaPendientes.set(clave, img);
            }
          }
        });
        const pendientesDrive = Array.from(mapaPendientes.values());

        let cursor = 0;
        const descargarWorker = async () => {
          while (!cancelado && cursor < pendientesDrive.length) {
            const img = pendientesDrive[cursor++];
            const dbId = img.db_id || img.id;
            try {
              const descargada = await obtenerImagenDesdeApiDrive(dbId, img.file_id);
              if (cancelado || !descargada?.objectUrl) continue;

              setEquipos((prev) =>
                prev.map((eq) => {
                  const tieneImg = (eq.imagenes_detalle || []).some((i) =>
                    coincideImagenDescargada(i, dbId, img.file_id)
                  );
                  if (!tieneImg) return eq;
                  const nuevoDetalle = (eq.imagenes_detalle || []).map((i) =>
                    coincideImagenDescargada(i, dbId, img.file_id)
                      ? { ...i, url: descargada.objectUrl }
                      : i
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
                  coincideImagenDescargada(i, dbId, img.file_id)
                    ? { ...i, url: descargada.objectUrl }
                    : i
                )
              );
            } catch (err) {
              console.warn(`No se pudo cargar miniatura Drive #${dbId}:`, err.message);
            }
          }
        };

        await Promise.all(
          Array.from(
            { length: Math.min(CONCURRENCIA_MINIATURAS, pendientesDrive.length) },
            descargarWorker
          )
        );
      })
      .catch((error) => {
        if (!cancelado) {
          setIsLoading(false);
          showToast(error.message, 'error');
        }
      });

    return () => { cancelado = true; };
  }, [fkEvaluacion, showToast]);

  const borradores = equipos.filter((eq) => eq.status !== EQUIPO_STATUS.COMPLETADO);
  const completados = equipos.filter((eq) => eq.status === EQUIPO_STATUS.COMPLETADO);

  const asignacionPorImagenId = new Map();
  borradores.forEach((eq, idx) => {
    (eq.imagenes_detalle || []).forEach((img) => {
      const clave = claveUnicaImagen(img);
      if (clave && !asignacionPorImagenId.has(clave)) {
        asignacionPorImagenId.set(clave, `Grupo #${idx + 1}`);
      }
    });
  });
  completados.forEach((eq) => {
    (eq.imagenes_detalle || []).forEach((img) => {
      const clave = claveUnicaImagen(img);
      if (clave && !asignacionPorImagenId.has(clave)) {
        asignacionPorImagenId.set(clave, 'Completado');
      }
    });
  });

  const disponiblesEnDrive = drivePool.filter(
    (img) => !asignacionPorImagenId.has(claveUnicaImagen(img))
  ).length;
  const equipoEnEdicion = equipos.find((eq) => eq.id === editingId) || null;
  const indiceEnEdicion = equipoEnEdicion
    ? borradores.findIndex((eq) => eq.id === equipoEnEdicion.id)
    : -1;

  // --- GESTIÓN DE GRUPOS E IMÁGENES ---
  const handleCrearGrupoVacio = async () => {
    if (!fkEvaluacion) {
      showToast(ALERTAS.comunes.sinEstudioActivo, 'error');
      return;
    }
    try {
      const creado = await dbService.crearGrupoVacio(fkEvaluacion, 'Nuevo grupo');
      setEquipos((prev) => [{ ...creado, imagenes_detalle: [], imagenes_urls: [] }, ...prev]);
      showToast(ALERTAS.equipos.grupoVacioCreado, 'success');
    } catch (error) {
      showToast(error.message, 'error');
    }
  };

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
      const claveDevuelta = claveUnicaImagen(imagenDevuelta);
      setDrivePool((prev) =>
        prev.some((img) => claveUnicaImagen(img) === claveDevuelta) ? prev : [imagenDevuelta, ...prev]
      );
    }
  };

  const handleDragStart = (e, { image, sourceGroupId = null }) => {
    isDraggingImgRef.current = true;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/json', JSON.stringify({ image, sourceGroupId }));
  };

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
      if (imagenesDestino.some((img) => img.id === image.id)) return prev;

      let imagenDesplazada = null;
      if (imagenesDestino.length < 2) {
        if (targetSlotIdx === 0 && imagenesDestino.length === 1) {
          imagenesDestino.unshift(image);
        } else {
          imagenesDestino.push(image);
        }
      } else {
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

  // --- EDICIÓN MANUAL Y ELIMINACIÓN ---
  const actualizarCampoLocal = (id, campo, valor) => {
    setEquipos((prev) => prev.map((eq) => (eq.id === id ? { ...eq, [campo]: valor } : eq)));
    setDirtyIds((prev) => ({ ...prev, [id]: true }));
  };

  const handleGuardarBorrador = async (equipo, cerrarAlGuardar = false) => {
    if (equipo.esLocal) {
      setDirtyIds((prev) => {
        const copia = { ...prev };
        delete copia[equipo.id];
        return copia;
      });
      showToast(ALERTAS.equipos.borradorLocalGuardado(equipo.equipo), 'success');
      if (cerrarAlGuardar) setEditingId(null);
      return equipo;
    }

    setSavingId(equipo.id);
    try {
      const actualizado = await dbService.guardarBorrador(equipo);
      setEquipos((prev) =>
        prev.map((eq) =>
          eq.id === equipo.id
            ? {
                ...actualizado,
                imagenes_detalle: eq.imagenes_detalle,
                imagenes_urls: (eq.imagenes_detalle || []).map((i) => i.url)
              }
            : eq
        )
      );
      setDirtyIds((prev) => {
        const copia = { ...prev };
        delete copia[equipo.id];
        return copia;
      });
      showToast(ALERTAS.equipos.cambiosGuardados(actualizado.equipo), 'success');
      if (cerrarAlGuardar) setEditingId(null);
      return actualizado;
    } catch (error) {
      showToast(error.message, 'error');
      throw error;
    } finally {
      setSavingId(null);
    }
  };

  const handleEliminar = (id) => {
    const objetivo = equipos.find((eq) => eq.id === id);
    if (objetivo) setEquipoAEliminar(objetivo);
  };

  const confirmarEliminacion = async () => {
    if (!equipoAEliminar) return;
    const { id, esLocal } = equipoAEliminar;

    if (esLocal) {
      setEquipos((prev) => prev.filter((eq) => eq.id !== id));
      if (editingId === id) setEditingId(null);
      setEquipoAEliminar(null);
      showToast(ALERTAS.equipos.grupoEliminado, 'success');
      return;
    }

    setEliminando(true);
    try {
      await dbService.eliminarEquipo(id);
      setEquipos((prev) => prev.filter((eq) => eq.id !== id));
      if (editingId === id) setEditingId(null);
      setEquipoAEliminar(null);
      showToast(ALERTAS.equipos.grupoEliminado, 'success');
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setEliminando(false);
    }
  };

  // --- ANÁLISIS EN COLA SECUENCIAL (1 POR 1 -> n8n -> COMPLETADOS) ---
  const procesarUnEquipoProfundo = async (equipoActual) => {
    const detalle = clasificarImagenesDeGrupo(
      equipoActual.imagenes_detalle || extraerImagenesDetalle(equipoActual, 2)
    );

    if (detalle.length === 0) {
      throw new Error('Arrastra al menos 1 imagen al grupo antes de analizar.');
    }

    const imagenesEnStorage = await asegurarImagenesEnSupabaseStorage(detalle, userId);

    // Regla de ahorro de tokens: elegir SOLO la foto con `placa: true` (o la primera) + nombre_ref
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

    await dbService.guardarBorrador({
      ...equipoActual,
      equipo: resultadoIA.nombre,
      descripcion_manual: resultadoIA.descripcion
    });

    setDirtyIds((prev) => {
      const copia = { ...prev };
      delete copia[equipoActual.id];
      return copia;
    });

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

    setEquipos((prev) => prev.map((eq) => (eq.id === fusionado.id ? fusionado : eq)));
    return fusionado;
  };

  const ejecutarColaSecuencial = async (listaBorradores) => {
    if (listaBorradores.length === 0) {
      showToast(ALERTAS.equipos.sinBorradoresPendientes, 'warning');
      return;
    }

    const listos = [];
    const incompletos = [];

    for (const eq of listaBorradores) {
      const urls = eq.imagenes_detalle || eq.imagenes_urls || [];
      if (urls.length > 0) listos.push(eq);
      else incompletos.push(eq);
    }

    if (incompletos.length > 0) {
      setItemStatus((prev) => {
        const next = { ...prev };
        incompletos.forEach((eq) => {
          next[eq.id] = {
            state: 'error',
            error: 'Agrega al menos 1 imagen al grupo antes de analizar.'
          };
        });
        return next;
      });
    }

    if (listos.length === 0) {
      showToast(ALERTAS.equipos.sinImagenesParaAnalizar, 'error');
      return;
    }

    cancelQueueRef.current = false;

    setItemStatus((prev) => {
      const next = { ...prev };
      listos.forEach((eq) => {
        next[eq.id] = { state: 'queued' };
      });
      return next;
    });

    setQueueProgress({
      running: true,
      current: 0,
      total: listos.length,
      currentName: listos[0].equipo || listos[0].nombre_ref || 'Grupo 1'
    });

    let exitosos = 0;
    let fallidos = 0;
    let detenidoPorRed = false;

    for (let i = 0; i < listos.length; i++) {
      if (cancelQueueRef.current) break;

      const equipoActual = listos[i];
      setQueueProgress({
        running: true,
        current: i + 1,
        total: listos.length,
        currentName: equipoActual.equipo || equipoActual.nombre_ref || `Grupo ${i + 1}`
      });

      setItemStatus((prev) => ({ ...prev, [equipoActual.id]: { state: 'analyzing' } }));

      try {
        await procesarUnEquipoProfundo(equipoActual);
        exitosos++;
        setItemStatus((prev) => ({ ...prev, [equipoActual.id]: { state: 'done' } }));
      } catch (error) {
        fallidos++;
        setItemStatus((prev) => ({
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
      showToast(ALERTAS.equipos.colaPausadaRed(exitosos, listos.length), 'warning');
    } else if (cancelQueueRef.current) {
      showToast(ALERTAS.equipos.colaPausadaUsuario(exitosos), 'warning');
    } else if (fallidos > 0) {
      showToast(ALERTAS.equipos.colaConObservaciones(exitosos, fallidos), 'warning');
    } else {
      showToast(ALERTAS.equipos.colaCompletada(exitosos), 'success');
    }
  };

  const handleAnalizarTodos = () => ejecutarColaSecuencial(borradores);
  const handleAnalizarUno = (equipo) => ejecutarColaSecuencial([equipo]);
  const handlePausarCola = () => {
    cancelQueueRef.current = true;
  };

  // --- GENERACIÓN DE REPORTE WORD ---
  const handleGenerarDocumento = async () => {
    if (completados.length === 0) {
      showToast(ALERTAS.equipos.sinCompletadosParaWord, 'error');
      return;
    }

    setIsGenerating(true);

    try {
      showToast(ALERTAS.equipos.procesandoWord, 'success');

      const equiposProcesados = await Promise.all(
        completados.map(async (eq) => {
          const detalle = eq.imagenes_detalle || [];
          const fuentes = detalle.length > 0
            ? detalle.map((img) => resolverSrcImagen(img))
            : Array.isArray(eq.imagenes_urls)
              ? eq.imagenes_urls
              : [eq.imagenes_urls].filter(Boolean);

          const imagenesB64 = await Promise.all(
            fuentes.map(async (urlStr) => (urlStr ? await urlToBase64Navegador(urlStr) : null))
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

      const idsImpresos = completados.map((eq) => eq.id).filter((id) => typeof id === 'number');
      if (idsImpresos.length > 0) {
        await dbService.marcarAprobados(idsImpresos);
        setEquipos((prev) =>
          prev.map((eq) => (idsImpresos.includes(eq.id) ? { ...eq, aprobado: true } : eq))
        );
      }

      showToast(ALERTAS.equipos.wordGenerado, 'success');
    } catch (error) {
      showToast(ALERTAS.equipos.wordError(error.message), 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="relative isolate min-h-screen overflow-x-hidden font-body text-slate-800">
      {/* Fondo decorativo */}
      <div aria-hidden="true" className="fixed inset-0 -z-10 bg-linear-to-br from-slate-50 via-blue-50/70 to-indigo-100/60" />
      <div aria-hidden="true" className="fixed -top-24 -left-24 -z-10 w-96 h-96 rounded-full bg-[#002060]/15 blur-3xl" />
      <div aria-hidden="true" className="fixed top-1/3 -right-28 -z-10 w-[28rem] h-[28rem] rounded-full bg-sky-400/25 blur-3xl" />
      <div aria-hidden="true" className="fixed bottom-0 left-1/4 -z-10 w-96 h-96 rounded-full bg-indigo-400/20 blur-3xl" />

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

      {/* Visor de imagen ampliada */}
      <VisorImagenAmpliada imagen={previewImage} onCerrar={() => setPreviewImage(null)} />

      {/* Modal de confirmación para eliminar grupo */}
      <ModalConfirmarEliminacion
        equipo={equipoAEliminar}
        eliminando={eliminando}
        onCancelar={() => setEquipoAEliminar(null)}
        onConfirmar={confirmarEliminacion}
      />

      {/* Barra lateral deslizable (Edición + Estudio NOM-004) */}
      <BarraLateralDeslizable
        equipoEnEdicion={equipoEnEdicion}
        indiceEnEdicion={indiceEnEdicion}
        isExpanded={isDrawerExpanded}
        onToggleExpand={() => setIsDrawerExpanded((prev) => !prev)}
        onCerrar={() => setEditingId(null)}
        onActualizarCampo={actualizarCampoLocal}
        onGuardar={handleGuardarBorrador}
        onVerImagen={setPreviewImage}
        queueRunning={queueProgress.running}
        savingId={savingId}
      />

      {/* Encabezado azul superior */}
      <div className="max-w-[90rem] mx-auto px-4 sm:px-6 pt-8">
        <header className="relative overflow-hidden rounded-3xl bg-[#002060]/90 backdrop-blur-xl text-white px-6 py-7 md:px-10 shadow-lg mb-6">
          <div aria-hidden="true" className="absolute -right-10 -top-10 w-48 h-48 rounded-full bg-white/10 blur-2xl" />
          <div className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div>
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
                  <Icono
                    className="w-4 h-4"
                    d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z"
                  />
                  {queueProgress.running ? `${queueProgress.current}/${queueProgress.total}...` : 'Analizar todos'}
                </button>
              )}

              {completados.length > 0 && (
                <button
                  type="button"
                  onClick={handleGenerarDocumento}
                  disabled={isGenerating || queueProgress.running}
                  className="flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-400 text-[#002060] hover:bg-emerald-300 disabled:opacity-50 font-bold text-xs shadow-md transition cursor-pointer disabled:cursor-not-allowed"
                >
                  <Icono
                    className="w-4 h-4"
                    d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m.75 12l3 3m0 0l3-3m-3 3v-6m-1.5-9H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
                  />
                  Exportar Word
                </button>
              )}
            </div>
          </div>
        </header>
      </div>

      {/* Layout en 2 columnas: Panel Drive (izquierda) + Grupos y Completados (derecha) */}
      <div className="max-w-[90rem] mx-auto px-4 sm:px-6 pb-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <PanelImagenesDrive
            drivePool={drivePool}
            disponiblesEnDrive={disponiblesEnDrive}
            asignacionPorImagenId={asignacionPorImagenId}
            isLoading={isLoading}
            dragOverTarget={dragOverTarget}
            onSetDragOverTarget={setDragOverTarget}
            onDropEnBandeja={handleDropEnBandejaDrive}
            onDragStart={handleDragStart}
            onVerImagen={setPreviewImage}
          />

          <div className="lg:col-span-7 xl:col-span-8 space-y-6">
            {/* Barra de progreso de la cola secuencial */}
            {queueProgress.running && (
              <div className={`${GLASS_CARD} p-5 flex flex-col md:flex-row items-center justify-between gap-4`}>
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
              <section className={`${GLASS_CARD} p-10 text-center`}>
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
              <div className="space-y-6" aria-busy="true" aria-label="Cargando grupos en borrador">
                <div className="rounded-[2rem] border border-white/70 bg-white/40 p-4 md:p-5">
                  <div className="flex items-center gap-2 mb-4 px-1">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-[#002060] bg-[#002060]/10 border border-[#002060]/15 px-3 py-1 rounded-full">
                      Cargando grupos en borrador...
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {Array.from({ length: 4 }).map((_, idx) => (
                      <TarjetaGrupoBorradorSkeleton key={idx} />
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {/* ZONA A: Grupos de imágenes en borrador */}
                <div className="rounded-[2rem] border border-white/70 bg-white/40 p-4 md:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4 px-1">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-[#002060] bg-[#002060]/10 border border-[#002060]/15 px-3 py-1 rounded-full">
                        <Icono
                          className="w-3.5 h-3.5"
                          strokeWidth={2.25}
                          d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z"
                        />
                        Grupos en borrador · {borradores.length}
                      </span>

                      <button
                        type="button"
                        onClick={handleCrearGrupoVacio}
                        title="Crear un nuevo grupo vacío"
                        aria-label="Crear un nuevo grupo vacío"
                        className="w-7 h-7 rounded-full bg-[#002060] hover:bg-[#1d4ed8] text-white flex items-center justify-center shadow-sm hover:scale-105 active:scale-95 transition cursor-pointer"
                      >
                        <Icono className="w-4 h-4" strokeWidth={2.75} d="M12 4.5v15m7.5-7.5h-15" />
                      </button>

                      <span className="text-xs text-slate-500 hidden sm:inline">
                        Clic en foto para ampliar · Arrastra entre grupos · Editar abre los datos
                      </span>
                    </div>
                  </div>

                  {borradores.length === 0 ? (
                    <div className={`${GLASS_CARD} p-8 text-center text-sm text-slate-500`}>
                      <p className="mb-3">No hay grupos en borrador. Presiona el botón <strong>+</strong> arriba para crear un grupo vacío.</p>
                      <button
                        type="button"
                        onClick={handleCrearGrupoVacio}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#002060] text-white font-bold text-xs shadow transition hover:bg-[#1d4ed8]"
                      >
                        <Icono className="w-4 h-4" strokeWidth={2.5} d="M12 4.5v15m7.5-7.5h-15" />
                        Crear grupo vacío
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      {borradores.map((item, index) => (
                        <TarjetaGrupoBorrador
                          key={item.id}
                          item={item}
                          index={index}
                          estadoCola={itemStatus[item.id]}
                          tieneCambios={Boolean(dirtyIds[item.id])}
                          queueRunning={queueProgress.running}
                          savingId={savingId}
                          dragOverTarget={dragOverTarget}
                          onSetDragOverTarget={setDragOverTarget}
                          onDragStart={handleDragStart}
                          onDropEnGrupo={handleDropEnGrupo}
                          onDevolverImagenADrive={handleDevolverImagenADrive}
                          onVerImagen={setPreviewImage}
                          onEliminar={handleEliminar}
                          onEditar={setEditingId}
                          onAnalizarUno={handleAnalizarUno}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Separador sutil */}
                <div className="flex items-center gap-4 px-4" aria-hidden="true">
                  <span className="flex-1 h-px bg-linear-to-r from-transparent via-slate-300/70 to-slate-300/70" />
                  <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">NOM-004</span>
                  <span className="flex-1 h-px bg-linear-to-l from-transparent via-slate-300/70 to-slate-300/70" />
                </div>

                {/* ZONA B: Equipos completados */}
                <ListaEquiposCompletados
                  completados={completados}
                  queueRunning={queueProgress.running}
                  onVerImagen={setPreviewImage}
                  onEditar={setEditingId}
                  onEliminar={handleEliminar}
                />
              </div>
            )}

            {/* Pie de navegación */}
            <footer className="pt-2 flex flex-col-reverse md:flex-row md:items-center md:justify-between gap-3">
              <Link
                to="/analisis-datos"
                className="flex items-center justify-center gap-2 px-6 py-3 rounded-2xl border border-white/70 bg-white/50 backdrop-blur text-slate-700 font-bold transition hover:bg-white/90"
              >
                <Icono className="w-5 h-5" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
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
                    <Icono
                      className="w-5 h-5"
                      d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z"
                    />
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
                    <Icono
                      className="w-5 h-5"
                      d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m.75 12l3 3m0 0l3-3m-3 3v-6m-1.5-9H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
                    />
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
