import { Link } from 'react-router-dom';
import { GLASS_CARD } from './equiposHelpers';
import { TarjetaGrupoBorradorSkeleton } from './TarjetaGrupoBorrador';

/**
 * Pantalla cuando el usuario entra sin un estudio activo seleccionado.
 */
export function SinEstudioActivo() {
  return (
    <section className={`${GLASS_CARD} p-10 text-center`}>
      <p className="font-title text-xl font-black text-[#002060] uppercase mb-1">
        No hay un estudio activo
      </p>
      <p className="text-sm text-slate-600 mb-5">
        Entra a un estudio desde Datos Empresariales para ver sus equipos.
      </p>
      <Link
        to="/formulario"
        className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[#002060] text-white font-bold shadow-lg shadow-[#002060]/25 transition hover:bg-[#001040]"
      >
        Ir a Datos Empresariales
      </Link>
    </section>
  );
}

/**
 * Grid de skeletons mientras responde la consulta inicial de Supabase.
 */
export function GruposBorradorSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Cargando grupos en borrador">
      <div className="rounded-[2rem] border border-white/70 bg-white/40 p-4 md:p-5">
        <div className="flex items-center gap-2 mb-4 px-1">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-[#002060] bg-[#002060]/10 border border-[#002060]/15 px-3 py-1 rounded-full">
            Cargando grupos en borrador...
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {Array.from({ length: 4 }).map((_, idx) => (
            <TarjetaGrupoBorradorSkeleton key={idx} />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Modal de bloqueo mientras el servidor genera y descarga el archivo Word.
 */
export function ModalGenerandoWord({ visible }) {
  if (!visible) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-md z-[80] flex items-center justify-center">
      <div className="bg-white/80 backdrop-blur-xl p-8 rounded-3xl shadow-2xl text-center max-w-xs border border-white/60">
        <div className="w-12 h-12 border-4 border-blue-200 border-t-[#002060] rounded-full animate-spin mx-auto mb-4"></div>
        <p className="font-title text-xl font-bold text-[#002060] mb-1">Generando Word...</p>
        <p className="text-xs text-slate-500">Consolidando tablas y matrices NOM-004</p>
      </div>
    </div>
  );
}
