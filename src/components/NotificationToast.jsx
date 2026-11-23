/* eslint-disable react-refresh/only-export-components */
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export const TOAST_OCULTO = { show: false, id: 0, message: '', type: 'success' };

const ESTILOS_POR_TIPO = {
  success: {
    contenedor: 'bg-emerald-600/95 border-emerald-400/50',
    barra: 'bg-white/90',
    icono: 'M4.5 12.75l6 6 9-13.5'
  },
  error: {
    contenedor: 'bg-slate-900/95 border-red-400/60',
    barra: 'bg-red-400',
    icono: 'M12 9v3.75m0 3.75h.008M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z'
  },
  warning: {
    contenedor: 'bg-amber-600/95 border-amber-300/60',
    barra: 'bg-white/90',
    icono: 'M12 9v3.75m0 3.75h.008M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z'
  },
  info: {
    contenedor: 'bg-[#002060]/95 border-sky-300/50',
    barra: 'bg-sky-300',
    icono: 'M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z'
  }
};

/**
 * Hook reutilizable para disparar notificaciones desde cualquier pantalla.
 */
export function useNotification() {
  const [toast, setToast] = useState(TOAST_OCULTO);

  const showToast = useCallback((message, type = 'success') => {
    setToast({
      show: true,
      id: Date.now() + Math.random(),
      message,
      type
    });
  }, []);

  const closeToast = useCallback(() => {
    setToast(TOAST_OCULTO);
  }, []);

  return { toast, showToast, closeToast };
}

/**
 * Componente global de notificaciones:
 * - Esquina superior derecha
 * - Dura `duration` ms en pantalla (4 segundos por defecto)
 * - Línea inferior que va disminuyendo visualmente hasta desaparecer
 * - Botón rojo para cerrarla rápido
 */
export default function NotificationToast({ toast, onClose, duration = 4000 }) {
  const visible = Boolean(toast?.show && toast?.message);
  const toastKey = toast?.id || toast?.message || 'toast';

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      onClose?.();
    }, duration);
    return () => clearTimeout(timer);
  }, [visible, toastKey, duration, onClose]);

  if (!visible) return null;

  const config = ESTILOS_POR_TIPO[toast.type] || ESTILOS_POR_TIPO.success;

  return createPortal(
    <div
      key={toastKey}
      role="alert"
      aria-live="assertive"
      className={`fixed top-5 right-5 z-[9999] max-w-md w-[calc(100vw-2.5rem)] sm:w-auto sm:min-w-[21rem] overflow-hidden rounded-2xl border backdrop-blur-xl shadow-2xl text-white transition-all ${config.contenedor}`}
    >
      <div className="px-5 py-3.5 flex items-center justify-between gap-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <svg
            className="w-5 h-5 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path d={config.icono} />
          </svg>
          <span className="text-sm font-bold leading-snug break-words">{toast.message}</span>
        </div>

        {/* Botón rojo para quitar la notificación rápido */}
        <button
          type="button"
          onClick={onClose}
          title="Cerrar notificación"
          aria-label="Cerrar notificación"
          className="w-7 h-7 rounded-lg bg-red-600 hover:bg-red-700 active:scale-95 text-white flex items-center justify-center shadow-md ring-1 ring-white/40 transition cursor-pointer shrink-0"
        >
          <svg
            className="w-4 h-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Línea inferior que va disminuyendo conforme pasa el tiempo */}
      <div className="w-full h-1.5 bg-black/25 overflow-hidden">
        <div
          className={`h-full w-full origin-left ${config.barra}`}
          style={{
            animation: `toast-shrink ${duration}ms linear forwards`
          }}
        />
      </div>
    </div>,
    document.body
  );
}
