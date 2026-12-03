import { dbService } from '../../../services/dbService';
import {
  asegurarImagenesEnSupabaseStorage,
  esUrlPublicaSupabase
} from '../../../services/equiposService';
import { generarDocumentoWord } from '../../../services/n8nService';
import { ALERTAS } from '../../../constants/alertas';

/**
 * Solicita a n8n la generación del reporte Word (enviando solo `evaluacion_id` y `user_id`)
 * y marca como aprobados los equipos incluidos.
 */
export function useExportarWord({
  fkEvaluacion,
  userId,
  completados,
  setEquipos,
  setIsGenerating,
  sincronizarImagenesEnStorageLocal,
  showToast
}) {
  const handleGenerarDocumento = async () => {
    if (!fkEvaluacion) {
      showToast(ALERTAS.comunes.sinEstudioActivo, 'error');
      return;
    }
    if (completados.length === 0) {
      showToast(ALERTAS.equipos.sinCompletadosParaWord, 'error');
      return;
    }

    setIsGenerating(true);

    try {
      showToast(ALERTAS.equipos.procesandoWord, 'success');

      // Respaldo para equipos completados antiguos que aún conserven links de Drive sin subir a Storage
      const legacySinStorage = completados.filter((eq) =>
        (eq.imagenes_detalle || []).some(
          (img) => !esUrlPublicaSupabase(img.url_publica || img.url || '')
        )
      );
      if (legacySinStorage.length > 0 && userId) {
        await Promise.all(
          legacySinStorage.map(async (eq) => {
            const actualizadas = await asegurarImagenesEnSupabaseStorage(
              eq.imagenes_detalle || [],
              userId,
              eq.id
            );
            sincronizarImagenesEnStorageLocal(eq.id, actualizadas);
          })
        );
      }

      const blob = await generarDocumentoWord({
        evaluacion_id: fkEvaluacion,
        user_id: userId
      });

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

  return { handleGenerarDocumento };
}
