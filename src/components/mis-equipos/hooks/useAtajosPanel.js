import { useEffect } from 'react';

/**
 * Maneja atajos de teclado (Escape) y bloqueo de scroll cuando el panel lateral o visor están abiertos.
 */
export function useAtajosPanel({ editingId, previewImage, setEditingId, setPreviewImage }) {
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
  }, [editingId, previewImage, setEditingId, setPreviewImage]);

  useEffect(() => {
    if (!editingId && !previewImage) return;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';

    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [editingId, previewImage]);
}
