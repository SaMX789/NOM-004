import { useEffect } from 'react';
import { dbService, esGrupoBandejaDrive } from '../../../services/dbService';
import {
  esUrlPublicaSupabase,
  limpiarCacheBlobsDrive,
  obtenerImagenDesdeApiDrive
} from '../../../services/equiposService';
import {
  claveUnicaImagen,
  coincideImagenDescargada,
  extraerImagenesDetalle
} from '../equiposHelpers';

const CONCURRENCIA_MINIATURAS = 4;

/**
 * Carga los equipos de la evaluación, construye el Drive Pool deduplicado
 * y descarga progresivamente las miniaturas de Drive en lotes concurrentes.
 */
export function useCargaEquipos({
  fkEvaluacion,
  setEquipos,
  setDrivePool,
  setIsLoading,
  showToast
}) {
  // Liberar de la RAM todas las miniaturas `blob:` al salir de esta pantalla
  useEffect(() => () => limpiarCacheBlobsDrive(), []);

  useEffect(() => {
    if (!fkEvaluacion) return;
    let cancelado = false;

    dbService
      .obtenerPorEvaluacion(fkEvaluacion)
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

        // Ocultar el grupo interno `__DRIVE_POOL__` de la lista visible de equipos
        setEquipos(normalizados.filter((eq) => !esGrupoBandejaDrive(eq)));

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

    return () => {
      cancelado = true;
    };
  }, [fkEvaluacion, setEquipos, setDrivePool, setIsLoading, showToast]);
}
