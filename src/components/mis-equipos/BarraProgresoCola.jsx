import { GLASS_CARD } from './equiposHelpers';

/**
 * Barra de progreso durante el análisis secuencial en cola, con opción para pausar.
 */
export default function BarraProgresoCola({ queueProgress, onPausar }) {
  if (!queueProgress?.running) return null;

  const porcentaje = queueProgress.total
    ? Math.round((queueProgress.current / queueProgress.total) * 100)
    : 0;

  return (
    <div className={`${GLASS_CARD} p-5 flex flex-col md:flex-row items-center justify-between gap-4`}>
      <div className="flex items-center gap-4 w-full">
        <div className="w-8 h-8 border-4 border-blue-200 border-t-[#002060] rounded-full animate-spin shrink-0"></div>
        <div className="w-full">
          <div className="flex justify-between text-xs font-bold text-[#002060] uppercase mb-1">
            <span>Analizando en cola secuencial</span>
            <span>
              {queueProgress.current} de {queueProgress.total}
            </span>
          </div>
          <p className="text-sm font-semibold text-slate-700 truncate mb-2">
            {queueProgress.currentName}
          </p>
          <div className="w-full bg-blue-100/80 h-2 rounded-full overflow-hidden">
            <div
              className="bg-linear-to-r from-[#002060] to-[#1d4ed8] h-full transition-all duration-300"
              style={{ width: `${porcentaje}%` }}
            />
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={onPausar}
        className="shrink-0 px-4 py-2 rounded-xl border border-slate-300/80 bg-white/70 hover:bg-white text-slate-700 font-bold text-xs transition"
      >
        Pausar
      </button>
    </div>
  );
}
