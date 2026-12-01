import Icono from './Icono';
import { GLASS_CARD, resolverSrcImagen } from './equiposHelpers';

/**
 * Zona B: Lista de equipos analizados listos para el reporte Word.
 */
export default function ListaEquiposCompletados({
  completados,
  queueRunning,
  onVerImagen,
  onEditar,
  onEliminar
}) {
  return (
    <div className="rounded-[2rem] border border-emerald-200/70 bg-emerald-50/50 p-4 md:p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-4 px-1">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-emerald-800 bg-emerald-100/80 border border-emerald-200/80 px-3 py-1 rounded-full">
          <Icono className="w-3.5 h-3.5" strokeWidth={2.5} d="M4.5 12.75l6 6 9-13.5" />
          Completados · {completados.length}
        </span>
        <span className="text-xs text-slate-500">Listos para exportar a Word</span>
      </div>

      {completados.length === 0 ? (
        <div className={`${GLASS_CARD} p-6 text-center text-sm text-slate-500`}>
          Aún no hay equipos con análisis completo.
        </div>
      ) : (
        <div className="space-y-4">
          {completados.map((item) => {
            const primeraImg = (item.imagenes_detalle || [])[0] || null;
            const srcPrimera = primeraImg ? resolverSrcImagen(primeraImg) : '';
            const matriz = Array.isArray(item.matriz) ? item.matriz : [];

            return (
              <article key={item.id} className={`${GLASS_CARD} p-5`}>
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                  <div className="lg:col-span-7 flex items-center gap-4 min-w-0">
                    {primeraImg &&
                      (srcPrimera ? (
                        <img
                          src={srcPrimera}
                          alt={primeraImg.nombre}
                          onClick={() => onVerImagen(primeraImg)}
                          className="w-16 h-16 rounded-2xl object-cover border border-white/80 shadow-sm shrink-0 cursor-zoom-in"
                        />
                      ) : (
                        <div
                          className="w-16 h-16 rounded-2xl border border-white/80 bg-slate-200/85 animate-pulse shrink-0"
                          aria-hidden="true"
                        />
                      ))}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-base text-[#002060] truncate">
                          {item.equipo || 'Sin nombre'}
                        </h3>
                        <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-emerald-100/80 text-emerald-800">
                          Analizado · {matriz.length} riesgo(s)
                        </span>
                        {item.aprobado && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-blue-100 text-[#002060]">
                            ✓ Aprobado · Word
                          </span>
                        )}
                      </div>
                      {item.descripcion_manual && (
                        <p className="text-xs text-slate-500 line-clamp-1 mt-1">
                          {item.descripcion_manual}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="lg:col-span-5 flex flex-wrap items-center justify-between lg:justify-end gap-2">
                    {(item.identificacion || item.departamento) && (
                      <div className="flex flex-wrap items-center gap-1.5 mr-1">
                        {item.identificacion && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-white/70 border border-slate-200/80 px-2.5 py-1 rounded-xl">
                            <Icono
                              className="w-3.5 h-3.5 text-slate-400"
                              d="M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3zM6 6h.008v.008H6V6z"
                            />
                            {item.identificacion}
                          </span>
                        )}
                        {item.departamento && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-white/70 border border-slate-200/80 px-2.5 py-1 rounded-xl">
                            <Icono
                              className="w-3.5 h-3.5 text-slate-400"
                              d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0zM19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z"
                            />
                            {item.departamento}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onEditar(item.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#002060]/25 bg-white/80 hover:bg-white text-[#002060] font-bold text-xs shadow-2xs transition cursor-pointer"
                      >
                        <Icono
                          className="w-4 h-4"
                          d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z"
                        />
                        Editar / Ver estudio
                      </button>

                      <button
                        type="button"
                        onClick={() => onEliminar(item.id)}
                        disabled={queueRunning}
                        title="Eliminar equipo"
                        aria-label="Eliminar equipo"
                        className="p-2 rounded-xl border border-red-200/70 bg-red-50/60 hover:bg-red-100/80 text-red-600 transition disabled:opacity-50 cursor-pointer"
                      >
                        <Icono
                          className="w-4 h-4"
                          d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0"
                        />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
