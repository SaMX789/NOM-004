import { useCallback } from 'react';
import {
  esUrlPublicaSupabase,
  liberarImagenDeCacheDrive
} from '../../../services/equiposService';
import { coincideImagenDescargada } from '../equiposHelpers';

/**
 * Cambia las URLs `blob:` por links públicos de Supabase en el estado local y libera la RAM.
 */
export function useSincronizarImagenesStorage({ setEquipos, setDrivePool, setPreviewImage }) {
  return useCallback(
    (equipoId, imagenesEnStorage) => {
      const urlsActualizadas = imagenesEnStorage.map((d) => d.url_publica || d.url);

      setEquipos((prev) =>
        prev.map((eq) =>
          eq.id === equipoId
            ? {
                ...eq,
                imagenes_detalle: imagenesEnStorage,
                imagenes_urls: urlsActualizadas
              }
            : eq
        )
      );

      setDrivePool((prev) =>
        prev.map((poolImg) => {
          const actualizada = imagenesEnStorage.find((imgSt) =>
            coincideImagenDescargada(poolImg, imgSt.db_id || imgSt.id, imgSt.file_id)
          );
          if (!actualizada) return poolImg;
          const urlSupa = actualizada.url_publica || actualizada.url;
          return { ...poolImg, url: urlSupa, url_publica: urlSupa };
        })
      );

      setPreviewImage((prev) => {
        if (!prev) return prev;
        const actualizada = imagenesEnStorage.find((imgSt) =>
          coincideImagenDescargada(prev, imgSt.db_id || imgSt.id, imgSt.file_id)
        );
        if (!actualizada) return prev;
        const urlSupa = actualizada.url_publica || actualizada.url;
        return { ...prev, url: urlSupa, url_publica: urlSupa };
      });

      setTimeout(() => {
        imagenesEnStorage.forEach((img) => {
          if (esUrlPublicaSupabase(img.url_publica || img.url || '')) {
            liberarImagenDeCacheDrive(img.db_id || img.id, img.file_id);
          }
        });
      }, 300);
    },
    [setEquipos, setDrivePool, setPreviewImage]
  );
}
