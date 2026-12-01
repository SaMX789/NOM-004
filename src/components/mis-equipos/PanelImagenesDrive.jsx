import { Link } from 'react-router-dom';
import Icono from './Icono';
import { GLASS_CARD, claveUnicaImagen, resolverSrcImagen } from './equiposHelpers';

/**
 * Columna izquierda ("Imágenes Drive") con scroll vertical y huella transparente
 * para las fotografías ya distribuidas en grupos.
 */
export default function PanelImagenesDrive({
  drivePool,
  disponiblesEnDrive,
  asignacionPorImagenId,
  isLoading,
  dragOverTarget,
  onSetDragOverTarget,
  onDropEnBandeja,
  onDragStart,
  onVerImagen
}) {
  return (
    <aside
      onDragOver={(e) => {
        e.preventDefault();
        onSetDragOverTarget('drive-tray');
      }}
      onDragLeave={() => onSetDragOverTarget(null)}
      onDrop={onDropEnBandeja}
      className={`${GLASS_CARD} lg:col-span-5 xl:col-span-4 lg:sticky lg:top-6 h-[30rem] lg:h-[calc(100vh-3rem)] flex flex-col overflow-hidden transition ${
        dragOverTarget === 'drive-tray' ? 'ring-2 ring-sky-400 bg-sky-50/70' : ''
      }`}
    >
      <div className="p-5 border-b border-slate-200/60 bg-white/40">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-title text-base font-black text-[#002060] uppercase tracking-wide">
            <Icono
              className="w-5 h-5 text-sky-600"
              d="M2.25 15a4.5 4.5 0 004.5 4.5H18a3.75 3.75 0 001.332-7.257 3 3 0 00-3.758-3.848 5.25 5.25 0 00-10.233 2.33A4.502 4.502 0 002.25 15z"
            />
            Imágenes Drive
          </h2>
          <span
            title="Imágenes disponibles sin agrupar / Total del lote"
            className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200/80"
          >
            {disponiblesEnDrive} libres · {drivePool.length} total
          </span>
        </div>
        <p className="text-[11px] text-slate-500 mt-1">
          Las distribuidas dejan su huella transparente; arrastra las libres a un grupo
        </p>
      </div>

      {/* Lista con scroll vertical que ocupa toda la altura restante */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {isLoading ? (
          Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="flex items-center gap-3.5 p-3 rounded-2xl border border-white/70 bg-white/60 animate-pulse"
              aria-hidden="true"
            >
              <div className="w-24 h-20 rounded-xl bg-slate-200/80 shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-3/4 rounded bg-slate-200/80" />
                <div className="h-4 w-24 rounded-full bg-slate-200/60" />
              </div>
            </div>
          ))
        ) : drivePool.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs text-slate-400">
            No hay imágenes cargadas en este estudio todavía.
          </div>
        ) : (
          drivePool.map((img) => {
            const clave = claveUnicaImagen(img);
            const grupoAsignado = asignacionPorImagenId.get(clave);
            const estaDistribuida = Boolean(grupoAsignado);
            const srcImagen = resolverSrcImagen(img);

            return (
              <div
                key={clave || img.id}
                draggable={!estaDistribuida}
                onDragStart={(e) => !estaDistribuida && onDragStart(e, { image: img, sourceGroupId: null })}
                onClick={() => srcImagen && onVerImagen(img)}
                title={
                  estaDistribuida
                    ? `Huella de "${img.nombre}" (asignada a ${grupoAsignado})`
                    : srcImagen
                      ? `Arrastra "${img.nombre}" a un grupo o haz clic para verla en grande`
                      : `Cargando "${img.nombre}"...`
                }
                className={`group flex items-center gap-3.5 p-3 rounded-2xl border transition select-none ${
                  estaDistribuida
                    ? 'border-dashed border-slate-300/70 bg-white/25 opacity-35 grayscale cursor-zoom-in hover:opacity-55'
                    : 'border-white/90 bg-white/80 hover:bg-white shadow-sm cursor-grab active:cursor-grabbing'
                }`}
              >
                <div className="relative w-24 h-20 rounded-xl overflow-hidden border border-white/80 bg-slate-200 shrink-0">
                  {srcImagen ? (
                    <img
                      src={srcImagen}
                      alt={img.nombre}
                      decoding="async"
                      className="w-full h-full object-cover pointer-events-none"
                    />
                  ) : (
                    <div className="w-full h-full bg-slate-200/90 animate-pulse" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-800 truncate">{img.nombre}</p>
                  <div className="flex items-center gap-1.5 mt-1">
                    {estaDistribuida ? (
                      <span className="text-[10px] font-bold text-slate-600 bg-slate-200/80 px-2 py-0.5 rounded-full">
                        En {grupoAsignado}
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full">
                        Disponible · Arrastrar
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="p-3.5 border-t border-slate-200/60 bg-white/40 text-center">
        <Link
          to="/analisis-datos"
          className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#002060]/10 hover:bg-[#002060] text-[#002060] hover:text-white font-bold text-xs transition"
        >
          <Icono className="w-4 h-4" d="M12 4.5v15m7.5-7.5h-15" />
          Importar o subir fotos
        </Link>
      </div>
    </aside>
  );
}
