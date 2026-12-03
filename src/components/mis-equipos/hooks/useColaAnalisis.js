import { useRef } from 'react';
import { dbService } from '../../../services/dbService';
import {
  analizarConIA,
  asegurarImagenesEnSupabaseStorage,
  clasificarImagenesDeGrupo,
  elegirImagenUnicaParaIA,
  extraerNombreRefDeArchivo
} from '../../../services/equiposService';
import { ALERTAS } from '../../../constants/alertas';
import { extraerImagenesDetalle } from '../equiposHelpers';

/**
 * Cola secuencial 1x1 para subir fotos a Supabase Storage, analizar con IA y pasar a Completados.
 */
export function useColaAnalisis({
  userId,
  borradores,
  setEquipos,
  setDirtyIds,
  setItemStatus,
  setQueueProgress,
  sincronizarImagenesEnStorageLocal,
  showToast
}) {
  const cancelQueueRef = useRef(false);

  const procesarUnEquipoProfundo = async (equipoActual) => {
    const detalle = clasificarImagenesDeGrupo(
      equipoActual.imagenes_detalle || extraerImagenesDetalle(equipoActual, 2)
    );

    if (detalle.length === 0) {
      throw new Error('Arrastra al menos 1 imagen al grupo antes de analizar.');
    }

    const imagenesEnStorage = await asegurarImagenesEnSupabaseStorage(
      detalle,
      userId,
      equipoActual.id
    );
    sincronizarImagenesEnStorageLocal(equipoActual.id, imagenesEnStorage);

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

  return {
    handleAnalizarTodos,
    handleAnalizarUno,
    handlePausarCola
  };
}
