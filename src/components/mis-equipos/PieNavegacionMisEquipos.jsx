import { Link } from 'react-router-dom';
import Icono from './Icono';

/**
 * Pie de página con acceso a Registrar equipo y acciones masivas de análisis y Word.
 */
export default function PieNavegacionMisEquipos({
  totalBorradores,
  totalCompletados,
  queueRunning,
  isGenerating,
  onAnalizarTodos,
  onGenerarDocumento
}) {
  return (
    <footer className="pt-2 flex flex-col-reverse md:flex-row md:items-center md:justify-between gap-3">
      <Link
        to="/analisis-datos"
        className="flex items-center justify-center gap-2 px-6 py-3 rounded-2xl border border-white/70 bg-white/50 backdrop-blur text-slate-700 font-bold transition hover:bg-white/90"
      >
        <Icono className="w-5 h-5" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
        Registrar equipo
      </Link>

      <div className="flex flex-col md:flex-row gap-3">
        {totalBorradores > 0 && (
          <button
            type="button"
            onClick={onAnalizarTodos}
            disabled={queueRunning || isGenerating}
            className="flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-[#002060] text-white font-bold shadow-lg shadow-[#002060]/25 transition hover:bg-[#001040] hover:-translate-y-0.5 disabled:opacity-50"
          >
            <Icono
              className="w-5 h-5"
              d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z"
            />
            Analizar todos ({totalBorradores})
          </button>
        )}

        {totalCompletados > 0 && (
          <button
            type="button"
            onClick={onGenerarDocumento}
            disabled={isGenerating || queueRunning}
            className="flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-emerald-600 text-white font-bold shadow-lg shadow-emerald-900/20 transition hover:bg-emerald-700 hover:-translate-y-0.5 disabled:opacity-50"
          >
            <Icono
              className="w-5 h-5"
              d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m.75 12l3 3m0 0l3-3m-3 3v-6m-1.5-9H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
            />
            Exportar Word ({totalCompletados})
          </button>
        )}
      </div>
    </footer>
  );
}
