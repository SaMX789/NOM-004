import { createPortal } from 'react-dom';
import Icono from './Icono';
import { resolverSrcImagen } from './equiposHelpers';

/**
 * Lightbox modal que muestra una imagen en grande con su nombre real debajo.
 */
export default function VisorImagenAmpliada({ imagen, onCerrar }) {
  if (!imagen) return null;
  const srcImagen = resolverSrcImagen(imagen);

  return createPortal(
    <div
      onClick={onCerrar}
      className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-md flex flex-col items-center justify-center p-4 cursor-zoom-out animate-fadeIn"
    >
      <div className="flex flex-col items-center max-w-4xl w-full">
        {srcImagen ? (
          <img
            src={srcImagen}
            alt={imagen.nombre}
            className="max-h-[76vh] max-w-full rounded-3xl shadow-2xl border border-white/30 object-contain bg-slate-900/40"
          />
        ) : (
          <div className="w-64 h-48 rounded-3xl border border-white/30 bg-slate-900/50 flex flex-col items-center justify-center gap-2 text-white/80">
            <div className="w-8 h-8 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            <span className="text-xs font-medium">Cargando imagen...</span>
          </div>
        )}
        <div className="mt-4 px-5 py-2.5 rounded-full bg-white/85 backdrop-blur-xl border border-white shadow-lg flex items-center gap-2.5">
          <Icono
            className="w-4 h-4 text-[#002060]"
            d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z"
          />
          <span className="text-sm font-bold text-[#002060] break-all">{imagen.nombre}</span>
        </div>
        <span className="mt-2 text-xs text-white/75 font-medium">
          Haz clic en cualquier parte del fondo desenfocado para regresar
        </span>
      </div>
    </div>,
    document.body
  );
}
