import Icono from './Icono';
import { GLASS_CARD } from './equiposHelpers';
import TarjetaGrupoBorrador from './TarjetaGrupoBorrador';

/**
 * Zona A: Lista de grupos de imágenes en borrador + botón `+` para crear grupo vacío.
 */
export default function ZonaGruposBorrador({
  borradores,
  itemStatus,
  dirtyIds,
  queueRunning,
  savingId,
  dragOverTarget,
  onCrearGrupoVacio,
  onSetDragOverTarget,
  onDragStart,
  onDropEnGrupo,
  onDevolverImagenADrive,
  onVerImagen,
  onEliminar,
  onEditar,
  onAnalizarUno
}) {
  return (
    <div className="rounded-[2rem] border border-white/70 bg-white/40 p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4 px-1">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-[#002060] bg-[#002060]/10 border border-[#002060]/15 px-3 py-1 rounded-full">
            <Icono
              className="w-3.5 h-3.5"
              strokeWidth={2.25}
              d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z"
            />
            Grupos en borrador · {borradores.length}
          </span>

          <button
            type="button"
            onClick={onCrearGrupoVacio}
            title="Crear un nuevo grupo vacío"
            aria-label="Crear un nuevo grupo vacío"
            className="w-7 h-7 rounded-full bg-[#002060] hover:bg-[#1d4ed8] text-white flex items-center justify-center shadow-sm hover:scale-105 active:scale-95 transition cursor-pointer"
          >
            <Icono className="w-4 h-4" strokeWidth={2.75} d="M12 4.5v15m7.5-7.5h-15" />
          </button>

          <span className="text-xs text-slate-500 hidden sm:inline">
            Clic en foto para ampliar · Arrastra entre grupos · Editar abre los datos
          </span>
        </div>
      </div>

      {borradores.length === 0 ? (
        <div className={`${GLASS_CARD} p-8 text-center text-sm text-slate-500`}>
          <p className="mb-3">
            No hay grupos en borrador. Presiona el botón <strong>+</strong> arriba para crear un grupo vacío.
          </p>
          <button
            type="button"
            onClick={onCrearGrupoVacio}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#002060] text-white font-bold text-xs shadow transition hover:bg-[#1d4ed8]"
          >
            <Icono className="w-4 h-4" strokeWidth={2.5} d="M12 4.5v15m7.5-7.5h-15" />
            Crear grupo vacío
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {borradores.map((item, index) => (
            <TarjetaGrupoBorrador
              key={item.id}
              item={item}
              index={index}
              estadoCola={itemStatus[item.id]}
              tieneCambios={Boolean(dirtyIds[item.id])}
              queueRunning={queueRunning}
              savingId={savingId}
              dragOverTarget={dragOverTarget}
              onSetDragOverTarget={onSetDragOverTarget}
              onDragStart={onDragStart}
              onDropEnGrupo={onDropEnGrupo}
              onDevolverImagenADrive={onDevolverImagenADrive}
              onVerImagen={onVerImagen}
              onEliminar={onEliminar}
              onEditar={onEditar}
              onAnalizarUno={onAnalizarUno}
            />
          ))}
        </div>
      )}
    </div>
  );
}
