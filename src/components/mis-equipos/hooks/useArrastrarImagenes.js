import { useEffect, useRef } from 'react';
import { dbService } from '../../../services/dbService';
import {
  clasificarImagenesDeGrupo,
  extraerNombreRefDeArchivo
} from '../../../services/equiposService';
import { claveUnicaImagen } from '../equiposHelpers';

/**
 * Gestiona Drag & Drop de imágenes entre Drive Pool y grupos, más el auto-scroll en bordes.
 */
export function useArrastrarImagenes({
  fkEvaluacion,
  equipos,
  setEquipos,
  setDrivePool,
  setDragOverTarget
}) {
  const isDraggingImgRef = useRef(false);
  const autoScrollSpeedRef = useRef(0);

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

  const handleDevolverImagenADrive = (grupoId, imageId, e) => {
    e.stopPropagation();

    const grupoActual = equipos.find((eq) => eq.id === grupoId);
    const imagenDevuelta =
      (grupoActual?.imagenes_detalle || []).find((img) => img.id === imageId) || null;
    if (!imagenDevuelta) return;

    const claveDevuelta = claveUnicaImagen(imagenDevuelta);

    if (fkEvaluacion) {
      dbService
        .devolverImagenABandejaDrive(imagenDevuelta, fkEvaluacion)
        .then((nuevoDbId) => {
          if (!nuevoDbId) return;
          setDrivePool((prev) =>
            prev.map((img) =>
              claveUnicaImagen(img) === claveDevuelta ? { ...img, db_id: nuevoDbId } : img
            )
          );
        })
        .catch((err) => console.error('Error al mover imagen a la bandeja de Drive:', err));
    }

    setEquipos((prev) =>
      prev.map((eq) => {
        if (eq.id !== grupoId) return eq;
        const restantes = clasificarImagenesDeGrupo(
          (eq.imagenes_detalle || []).filter((img) => img.id !== imageId)
        );
        return {
          ...eq,
          imagenes_detalle: restantes,
          imagenes_urls: restantes.map((img) => img.url)
        };
      })
    );

    setDrivePool((prev) =>
      prev.some((img) => claveUnicaImagen(img) === claveDevuelta)
        ? prev
        : [imagenDevuelta, ...prev]
    );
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

    const targetGroup = equipos.find((eq) => eq.id === targetGroupId);
    if (!targetGroup) return;

    if (sourceGroupId === targetGroupId) {
      const lista = [...(targetGroup.imagenes_detalle || [])];
      if (lista.length === 2 && targetSlotIdx !== null) {
        lista.reverse();
        setEquipos((prev) =>
          prev.map((eq) =>
            eq.id === targetGroupId
              ? { ...eq, imagenes_detalle: lista, imagenes_urls: lista.map((i) => i.url) }
              : eq
          )
        );
      }
      return;
    }

    const imagenesDestino = [...(targetGroup.imagenes_detalle || [])];
    if (imagenesDestino.some((img) => img.id === image.id)) return;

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

    const clasificadasDestino = clasificarImagenesDeGrupo(imagenesDestino);
    const refInferido =
      targetGroup.nombre_ref || extraerNombreRefDeArchivo(clasificadasDestino[0]?.nombre || '');
    const imgRecienMovida = clasificadasDestino.find((i) => i.id === image.id);

    setEquipos((prev) =>
      prev.map((eq) => {
        if (eq.id === targetGroupId) {
          return {
            ...eq,
            nombre_ref: refInferido,
            imagenes_detalle: clasificadasDestino,
            imagenes_urls: clasificadasDestino.map((i) => i.url)
          };
        }
        if (sourceGroupId && eq.id === sourceGroupId) {
          const restantes = (eq.imagenes_detalle || []).filter((img) => img.id !== image.id);
          if (imagenDesplazada) restantes.push(imagenDesplazada);
          const clasificadasRestantes = clasificarImagenesDeGrupo(restantes);
          return {
            ...eq,
            imagenes_detalle: clasificadasRestantes,
            imagenes_urls: clasificadasRestantes.map((i) => i.url)
          };
        }
        return eq;
      })
    );

    if (typeof targetGroupId === 'number') {
      dbService
        .moverImagenAGrupo(imgRecienMovida || image, targetGroupId, {
          placa: imgRecienMovida?.placa,
          es_alternativa: imgRecienMovida?.es_alternativa
        })
        .then((nuevoDbId) => {
          if (!nuevoDbId) return;
          setEquipos((prev) =>
            prev.map((eq) =>
              eq.id === targetGroupId
                ? {
                    ...eq,
                    imagenes_detalle: (eq.imagenes_detalle || []).map((i) =>
                      i.id === image.id ? { ...i, db_id: nuevoDbId } : i
                    )
                  }
                : eq
            )
          );
          const clave = claveUnicaImagen(image);
          setDrivePool((prev) =>
            prev.map((i) => (claveUnicaImagen(i) === clave ? { ...i, db_id: nuevoDbId } : i))
          );
        })
        .catch((err) => console.error('Error al guardar imagen en grupo en BD:', err));
    }

    if (imagenDesplazada && typeof sourceGroupId === 'number') {
      dbService
        .moverImagenAGrupo(imagenDesplazada, sourceGroupId, {
          placa: imagenDesplazada.placa,
          es_alternativa: imagenDesplazada.es_alternativa
        })
        .catch((err) => console.error('Error al reasignar imagen desplazada en BD:', err));
    }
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

  return {
    handleDevolverImagenADrive,
    handleDragStart,
    handleDropEnGrupo,
    handleDropEnBandejaDrive
  };
}
