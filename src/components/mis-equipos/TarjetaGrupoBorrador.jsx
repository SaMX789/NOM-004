import Icono from './Icono';
import { ETIQUETAS_FOTO, resolverSrcImagen } from './equiposHelpers';

const TARJETA_BORRADOR_CLASS =
  'rounded-3xl border border-white/80 bg-white/90 shadow-[0_8px_32px_rgba(0,32,96,0.08)]';

/**
 * Skeleton animado para representar un grupo en borrador mientras carga Supabase.
 */
export function TarjetaGrupoBorradorSkeleton() {
  return (
    <div className={`${TARJETA_BORRADOR_CLASS} p-5 sm:p-6 flex flex-col justify-between gap-4 animate-pulse`} aria-hidden="true">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div className="h-6 w-20 rounded-full bg-slate-200/80 shrink-0" />
            <div className="h-4 w-28 rounded-full bg-slate-200/60" />
          </div>
          <div className="h-5 w-20 rounded-full bg-slate-200/70 shrink-0" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          {[0, 1].map((slotIdx) => (
            <div
              key={slotIdx}
              className="aspect-[4/3] rounded-2xl border border-white/70 bg-slate-200/75 p-2 flex flex-col justify-end"
            >
              <div className="h-2.5 w-3/4 rounded bg-slate-300/80 mb-1" />
              <div className="h-2 w-1/2 rounded bg-slate-300/60" />
            </div>
          ))}
        </div>
      </div>

      <div className="pt-3 border-t border-slate-200/60 flex items-center justify-between gap-2">
        <div className="h-8 w-20 rounded-xl bg-slate-200/70" />
        <div className="flex items-center gap-2">
          <div className="h-8 w-16 rounded-xl bg-slate-200/70" />
          <div className="h-8 w-32 rounded-xl bg-slate-300/80" />
        </div>
      </div>
    </div>
  );
}

/**
 * Tarjeta individual de un grupo de imágenes en borrador (2 ranuras con Drag & Drop y 3 acciones).
 */
export default function TarjetaGrupoBorrador({
  item,
  index,
  estadoCola,
  tieneCambios,
  queueRunning,
  savingId,
  dragOverTarget,
  onSetDragOverTarget,
  onDragStart,
  onDropEnGrupo,
  onDevolverImagenADrive,
  onVerImagen,
  onEliminar,
  onEditar,
  onAnalizarUno
}) {
  const imagenesGrupo = Array.isArray(item.imagenes_detalle) ? item.imagenes_detalle : [];
  const estaAnalizandoEste = estadoCola?.state === 'analyzing';
  const tieneDatos = Boolean((item.equipo || '').trim() && (item.descripcion_manual || '').trim());

  return (
    <article
      onDragOver={(e) => {
        e.preventDefault();
        onSetDragOverTarget(`group-${item.id}`);
      }}
      onDragLeave={() => onSetDragOverTarget(null)}
      onDrop={(e) => onDropEnGrupo(e, item.id, null)}
      className={`${TARJETA_BORRADOR_CLASS} p-5 sm:p-6 flex flex-col justify-between gap-4 transition-shadow hover:shadow-xl ${
        dragOverTarget === `group-${item.id}`
          ? 'ring-2 ring-sky-500 bg-sky-50/70'
          : estaAnalizandoEste
            ? 'ring-2 ring-blue-400/80'
            : estadoCola?.state === 'error'
              ? 'ring-2 ring-red-300/80'
              : ''
      }`}
    >
      {/* Cabecera del Grupo de Imágenes */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#002060] bg-[#002060]/10 px-3 py-1 rounded-full shrink-0">
              Grupo #{index + 1}
            </span>
            {(item.equipo || item.nombre_ref) && (
              <span
                className="text-xs font-bold text-slate-700 truncate capitalize"
                title={item.equipo || item.nombre_ref}
              >
                {item.equipo || item.nombre_ref}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {tieneCambios && (
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800">
                Sin guardar
              </span>
            )}
            {estaAnalizandoEste ? (
              <span className="text-[10px] px-2.5 py-0.5 rounded-full font-bold bg-[#002060] text-white flex items-center gap-1">
                <span className="w-2 h-2 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                Analizando
              </span>
            ) : (
              <span
                className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold ${
                  tieneDatos ? 'bg-emerald-100/80 text-emerald-800' : 'bg-slate-200/70 text-slate-600'
                }`}
              >
                {tieneDatos ? 'Datos listos' : 'Datos ocultos'}
              </span>
            )}
          </div>
        </div>

        {/* Las 2 ranuras de imagen del grupo */}
        <div className="grid grid-cols-2 gap-3">
          {[0, 1].map((slotIdx) => {
            const imgObj = imagenesGrupo[slotIdx];
            const slotKey = `slot-${item.id}-${slotIdx}`;
            const srcImagen = imgObj ? resolverSrcImagen(imgObj) : '';

            return imgObj ? (
              <div
                key={slotIdx}
                draggable
                onDragStart={(e) => onDragStart(e, { image: imgObj, sourceGroupId: item.id })}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSetDragOverTarget(slotKey);
                }}
                onDragLeave={() => onSetDragOverTarget(null)}
                onDrop={(e) => onDropEnGrupo(e, item.id, slotIdx)}
                onClick={() => srcImagen && onVerImagen(imgObj)}
                title={
                  srcImagen
                    ? `Clic para ver "${imgObj.nombre}" en grande · Arrastra para mover a otro grupo`
                    : `Cargando "${imgObj.nombre}"...`
                }
                className={`group/img relative aspect-[4/3] rounded-2xl overflow-hidden border bg-slate-100 shadow-sm select-none transition ${
                  srcImagen ? 'cursor-zoom-in' : 'cursor-wait'
                } ${
                  dragOverTarget === slotKey
                    ? 'ring-2 ring-sky-500 scale-[1.02]'
                    : 'border-white/80'
                }`}
              >
                {srcImagen ? (
                  <img
                    src={srcImagen}
                    alt={imgObj.nombre}
                    decoding="async"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover/img:scale-105 pointer-events-none"
                  />
                ) : (
                  <div className="w-full h-full bg-linear-to-br from-slate-200 via-slate-100 to-slate-200 animate-pulse flex flex-col items-center justify-center gap-1.5 pb-6">
                    <div className="w-5 h-5 border-2 border-[#002060]/25 border-t-[#002060]/70 rounded-full animate-spin" />
                    <span className="text-[10px] font-semibold text-slate-500">Cargando foto...</span>
                  </div>
                )}

                {/* Tachita (✕): devuelve la imagen a la lista de Drive */}
                <button
                  type="button"
                  onClick={(e) => onDevolverImagenADrive(item.id, imgObj.id, e)}
                  title="Quitar del grupo y devolver a la lista de Drive"
                  aria-label={`Devolver ${imgObj.nombre} a la lista de Drive`}
                  className="absolute top-2 right-2 w-7 h-7 rounded-full bg-slate-900/75 hover:bg-red-600 text-white flex items-center justify-center shadow-md opacity-0 group-hover/img:opacity-100 focus:opacity-100 transition cursor-pointer"
                >
                  <Icono className="w-4 h-4" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                </button>

                <div className="absolute inset-x-0 bottom-0 p-2 bg-linear-to-t from-slate-950/80 via-slate-900/35 to-transparent">
                  <span className="block text-[10px] font-bold text-white truncate">
                    {imgObj.nombre}
                  </span>
                </div>
              </div>
            ) : (
              <div
                key={slotIdx}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSetDragOverTarget(slotKey);
                }}
                onDragLeave={() => onSetDragOverTarget(null)}
                onDrop={(e) => onDropEnGrupo(e, item.id, slotIdx)}
                className={`aspect-[4/3] rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-1 p-2 text-center transition ${
                  dragOverTarget === slotKey
                    ? 'border-sky-500 bg-sky-100/60 text-[#002060] scale-[1.02]'
                    : 'border-slate-300/70 bg-white/35 text-slate-400'
                }`}
              >
                <Icono
                  className="w-5 h-5"
                  d={
                    slotIdx === 0
                      ? 'M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316zM16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0z'
                      : 'M3.75 4.875c0-.621.504-1.125 1.125-1.125h14.25c.621 0 1.125.504 1.125 1.125v14.25c0 .621-.504 1.125-1.125 1.125H4.875A1.125 1.125 0 013.75 19.125V4.875zM7.5 8.25h9m-9 3.75h9m-9 3.75h5.25'
                  }
                />
                <span className="text-[10px] font-bold">{ETIQUETAS_FOTO[slotIdx]}</span>
                <span className="text-[9px] opacity-75">Arrastra una imagen aquí</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Error individual si falló en la cola */}
      {estadoCola?.state === 'error' && estadoCola.error && (
        <div className="px-3.5 py-2.5 rounded-xl bg-red-100/70 border border-red-300/60 text-[11px] text-red-900 font-medium">
          {estadoCola.error}
        </div>
      )}

      {/* Acciones de la tarjeta: Eliminar · Editar · Analizar imágenes */}
      <div className="pt-3 border-t border-slate-200/60 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onEliminar(item.id)}
          disabled={queueRunning}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-red-200/80 bg-white/60 hover:bg-red-50 text-red-600 font-bold text-xs transition disabled:opacity-50"
        >
          <Icono
            className="w-4 h-4"
            d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0"
          />
          Eliminar
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onEditar(item.id)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#002060]/25 bg-white/80 hover:bg-white text-[#002060] font-bold text-xs shadow-2xs transition cursor-pointer"
          >
            <Icono
              className="w-4 h-4"
              d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z"
            />
            Editar
          </button>

          <button
            type="button"
            onClick={() => onAnalizarUno(item)}
            disabled={queueRunning || savingId === item.id || imagenesGrupo.length === 0}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-linear-to-r from-[#002060] to-[#1d4ed8] text-white font-bold text-xs shadow-md shadow-[#002060]/20 hover:shadow-lg transition disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none cursor-pointer disabled:cursor-not-allowed"
          >
            <Icono
              className="w-4 h-4"
              d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z"
            />
            Analizar imágenes
          </button>
        </div>
      </div>
    </article>
  );
}
