import Icono from './Icono';

/**
 * Banner azul superior de Mis Equipos con contadores y botones principales.
 */
export default function EncabezadoMisEquipos({
  proyecto,
  totalBorradores,
  totalCompletados,
  queueProgress,
  isGenerating,
  onAnalizarTodos,
  onGenerarDocumento
}) {
  return (
    <div className="max-w-[90rem] mx-auto px-4 sm:px-6 pt-8">
      <header className="relative overflow-hidden rounded-3xl bg-[#002060]/90 backdrop-blur-xl text-white px-6 py-7 md:px-10 shadow-lg mb-6">
        <div aria-hidden="true" className="absolute -right-10 -top-10 w-48 h-48 rounded-full bg-white/10 blur-2xl" />
        <div className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div>
            <h1 className="font-title text-3xl md:text-4xl font-black uppercase tracking-wide">
              Mis Equipos
            </h1>
            <p className="text-blue-100/80 text-sm mt-1">
              {proyecto ? (
                <>
                  Estudio: <span className="font-semibold text-white">{proyecto.titulo_proyecto}</span>
                  {proyecto.razon_social ? ` · ${proyecto.razon_social}` : ''}
                </>
              ) : (
                'Organiza las imágenes por grupo, edita sus datos y analiza con IA.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-full text-xs font-bold border bg-amber-400/20 border-amber-300/40 text-amber-100 backdrop-blur">
              <span className="w-5 h-5 rounded-full bg-amber-400 text-[#002060] flex items-center justify-center text-[10px] font-black">
                {totalBorradores}
              </span>
              Grupos
            </span>

            <span className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-full text-xs font-bold border bg-emerald-400/20 border-emerald-300/40 text-emerald-100 backdrop-blur">
              <span className="w-5 h-5 rounded-full bg-emerald-400 text-[#002060] flex items-center justify-center text-[10px] font-black">
                {totalCompletados}
              </span>
              Completados
            </span>

            {totalBorradores > 0 && (
              <button
                type="button"
                onClick={onAnalizarTodos}
                disabled={queueProgress.running || isGenerating}
                className="flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#002060] hover:bg-blue-50 disabled:opacity-50 font-bold text-xs shadow-md transition cursor-pointer disabled:cursor-not-allowed"
              >
                <Icono
                  className="w-4 h-4"
                  d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z"
                />
                {queueProgress.running ? `${queueProgress.current}/${queueProgress.total}...` : 'Analizar todos'}
              </button>
            )}

            {totalCompletados > 0 && (
              <button
                type="button"
                onClick={onGenerarDocumento}
                disabled={isGenerating || queueProgress.running}
                className="flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-400 text-[#002060] hover:bg-emerald-300 disabled:opacity-50 font-bold text-xs shadow-md transition cursor-pointer disabled:cursor-not-allowed"
              >
                <Icono
                  className="w-4 h-4"
                  d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m.75 12l3 3m0 0l3-3m-3 3v-6m-1.5-9H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
                />
                Exportar Word
              </button>
            )}
          </div>
        </div>
      </header>
    </div>
  );
}
