import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import Icono from './Icono';

/**
 * Modal de confirmación personalizado para eliminar un grupo o equipo completado.
 */
export default function ModalConfirmarEliminacion({
  equipo,
  eliminando,
  onCancelar,
  onConfirmar
}) {
  useEffect(() => {
    if (!equipo) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !eliminando) onCancelar();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [equipo, eliminando, onCancelar]);

  if (!equipo) return null;

  const nombreVisible = equipo.equipo || equipo.nombre_ref || 'este grupo';

  return createPortal(
    <div
      onClick={() => !eliminando && onCancelar()}
      className="fixed inset-0 z-[85] bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-eliminar-grupo-titulo"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl bg-white/95 backdrop-blur-xl border border-white shadow-2xl overflow-hidden"
      >
        <div className="p-6 flex items-start gap-4">
          <div className="w-11 h-11 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
            <Icono
              className="w-6 h-6"
              strokeWidth={2}
              d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
            />
          </div>

          <div className="min-w-0 flex-1">
            <h2
              id="modal-eliminar-grupo-titulo"
              className="font-title text-lg font-black text-[#002060] uppercase tracking-wide"
            >
              Eliminar grupo
            </h2>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              ¿Estás seguro de eliminar <span className="font-bold text-slate-800">{nombreVisible}</span> permanentemente? Esta acción no se puede deshacer.
            </p>
          </div>
        </div>

        <div className="px-6 py-4 bg-slate-50/80 border-t border-slate-200/70 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancelar}
            disabled={eliminando}
            className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs transition disabled:opacity-50 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirmar}
            disabled={eliminando}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-md shadow-red-600/20 transition disabled:opacity-70 disabled:cursor-wait cursor-pointer"
          >
            {eliminando && (
              <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
            )}
            {eliminando ? 'Eliminando...' : 'Sí, eliminar'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
