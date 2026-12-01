import { formatearFecha, iniciales, obtenerEstadoEstudio } from './clientesHelpers';

function LogoCliente({ cliente }) {
  return cliente.logo_url ? (
    <img
      src={cliente.logo_url}
      alt={`Logotipo de ${cliente.razon_social}`}
      className="w-12 h-12 rounded-lg object-contain border border-slate-200 bg-white shrink-0"
    />
  ) : (
    <div
      className="w-12 h-12 rounded-lg bg-[#002060]/10 text-[#002060] font-title font-black text-sm flex items-center justify-center shrink-0"
      aria-hidden="true"
    >
      {iniciales(cliente.razon_social)}
    </div>
  );
}

export function SkeletonTarjeta() {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 animate-pulse">
      <div className="flex items-center gap-3 pb-5 border-b border-slate-100">
        <div className="w-12 h-12 rounded-lg bg-slate-200" />
        <div className="flex-1 space-y-2">
          <div className="h-3 bg-slate-200 rounded w-3/4" />
          <div className="h-3 bg-slate-200 rounded w-1/2" />
        </div>
      </div>
      <div className="pt-5 space-y-3">
        <div className="h-3 bg-slate-200 rounded w-1/4" />
        <div className="h-8 bg-slate-100 rounded" />
        <div className="h-8 bg-slate-100 rounded" />
      </div>
    </div>
  );
}

export default function TarjetaCliente({
  cliente,
  anadiendo,
  onEditar,
  onEntrarEstudio,
  onAnadirEstudio
}) {
  const estudios = cliente.evaluaciones_norma04 ?? [];

  return (
    <article className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow flex flex-col">
      {/* Cabecera: logotipo + razón social + editar */}
      <header className="flex items-start gap-3 p-5 border-b border-slate-100">
        <LogoCliente cliente={cliente} />
        <h3 className="flex-1 min-w-0 font-bold text-[#002060] text-sm leading-snug line-clamp-3 pt-0.5">
          {cliente.razon_social}
        </h3>
        <button
          type="button"
          onClick={() => onEditar(cliente)}
          title="Editar datos del cliente"
          aria-label={`Editar datos de ${cliente.razon_social}`}
          className="p-2 -mr-1 -mt-1 rounded-lg text-slate-400 hover:text-[#002060] hover:bg-slate-100 transition shrink-0"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10"
            />
          </svg>
        </button>
      </header>

      {/* Estudios */}
      <section className="p-5 flex-1">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3">
          Estudios
        </h4>

        {estudios.length === 0 ? (
          <p className="text-sm text-slate-400 italic py-2">Aún no hay estudios registrados.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {estudios.map((estudio) => {
              const estado = obtenerEstadoEstudio(estudio);
              return (
                <li
                  key={estudio.id}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex flex-col items-start gap-1 min-w-0">
                    <span
                      className="text-sm font-semibold text-slate-700 truncate max-w-full"
                      title={estudio.titulo_proyecto}
                    >
                      {estudio.titulo_proyecto || 'Estudio sin título'}
                    </span>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span
                        className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-full ring-1 ring-inset ${estado.badge}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${estado.dot}`} />
                        {estado.label}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {formatearFecha(estudio.fecha_creacion)}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onEntrarEstudio(cliente, estudio)}
                    className="text-sm font-bold text-[#002060] hover:text-white hover:bg-[#002060] border border-[#002060]/20 hover:border-[#002060] px-3 py-1.5 rounded-lg transition whitespace-nowrap"
                  >
                    {estado.accion} <span aria-hidden="true">&rarr;</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Añadir estudio */}
      <footer className="px-5 pb-5">
        <button
          type="button"
          onClick={() => onAnadirEstudio(cliente)}
          disabled={anadiendo}
          className="group w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 border-dashed border-[#002060]/25 bg-[#002060]/[0.04] text-[#002060]/70 text-sm font-semibold backdrop-blur-sm transition-all duration-200 hover:border-[#002060]/60 hover:bg-[#002060]/10 hover:text-[#002060] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#002060]/40 active:scale-[0.99] disabled:opacity-60 disabled:cursor-wait"
        >
          {anadiendo ? (
            <span className="w-5 h-5 border-2 border-[#002060]/30 border-t-[#002060] rounded-full animate-spin" />
          ) : (
            <span className="flex items-center justify-center w-5 h-5 rounded-full bg-[#002060]/10 group-hover:bg-[#002060] group-hover:text-white transition-colors">
              <svg
                className="w-3 h-3"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
              </svg>
            </span>
          )}
          {anadiendo ? 'Creando estudio...' : 'Añadir estudio'}
        </button>
      </footer>
    </article>
  );
}
