import { createPortal } from 'react-dom';
import { EQUIPO_STATUS } from '../../services/dbService';
import Icono from './Icono';
import {
  CATALOGO_RIESGOS,
  ETIQUETAS_FOTO,
  GLASS_INPUT,
  getNivelBadgeClass,
  resolverSrcImagen
} from './equiposHelpers';

/**
 * Barra lateral deslizable para editar datos del equipo y visualizar el Estudio NOM-004-STPS.
 * Se renderiza sobre el Navbar mediante portal en document.body.
 */
export default function BarraLateralDeslizable({
  equipoEnEdicion,
  indiceEnEdicion,
  isExpanded,
  onToggleExpand,
  onCerrar,
  onActualizarCampo,
  onGuardar,
  onVerImagen,
  queueRunning,
  savingId
}) {
  return createPortal(
    <div
      className={`fixed inset-0 z-[70] font-body text-slate-800 transition-all duration-300 ${
        equipoEnEdicion ? 'visible pointer-events-auto' : 'invisible pointer-events-none'
      }`}
      aria-hidden={!equipoEnEdicion}
    >
      {/* Fondo desenfocado (clic afuera cierra el panel) */}
      <div
        onClick={onCerrar}
        className={`absolute inset-0 bg-slate-950/45 backdrop-blur-md transition-opacity duration-300 ${
          equipoEnEdicion ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Panel lateral derecho a altura completa */}
      <aside
        className={`absolute inset-y-0 right-0 w-full ${
          isExpanded ? 'max-w-6xl' : 'max-w-2xl'
        } bg-white/95 backdrop-blur-2xl border-l border-white/70 shadow-[-20px_0_60px_rgba(0,32,96,0.18)] flex flex-col transition-all duration-300 ease-out ${
          equipoEnEdicion ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {equipoEnEdicion && (
          <>
            {/* Pestaña lateral en el borde izquierdo para expandir / retraer */}
            <button
              type="button"
              onClick={onToggleExpand}
              title={isExpanded ? 'Retraer barra lateral' : 'Expandir barra lateral'}
              aria-label={isExpanded ? 'Retraer barra lateral' : 'Expandir barra lateral'}
              className="hidden sm:flex items-center gap-1.5 absolute -left-10 top-1/2 -translate-y-1/2 px-2 py-3 rounded-l-2xl bg-[#002060] hover:bg-[#1d4ed8] text-white border border-r-0 border-white/30 shadow-lg transition cursor-pointer"
            >
              <Icono
                className="w-4 h-4"
                strokeWidth={2.5}
                d={isExpanded ? 'M8.25 4.5l7.5 7.5-7.5 7.5' : 'M15.75 19.5L8.25 12l7.5-7.5'}
              />
            </button>

            {/* Cabecera del panel deslizable */}
            <div className="relative bg-linear-to-r from-[#002060] to-[#1d4ed8] text-white px-6 py-5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-blue-200">
                  {equipoEnEdicion.status === EQUIPO_STATUS.COMPLETADO
                    ? 'Equipo Completado · Ficha y Estudio NOM-004'
                    : `Grupo #${indiceEnEdicion >= 0 ? indiceEnEdicion + 1 : 1} · Edición de datos`}
                </span>
                <h2 className="font-title text-xl font-black uppercase tracking-wide truncate max-w-md">
                  {equipoEnEdicion.equipo || 'Equipo sin nombre'}
                </h2>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onToggleExpand}
                  title={isExpanded ? 'Retraer panel' : 'Expandir panel'}
                  aria-label={isExpanded ? 'Retraer panel' : 'Expandir panel'}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition cursor-pointer"
                >
                  <Icono
                    className="w-4 h-4"
                    strokeWidth={2.25}
                    d={
                      isExpanded
                        ? 'M9 9V4.5M9 9H4.5M9 9L3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5l5.25 5.25'
                        : 'M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15'
                    }
                  />
                  <span className="hidden sm:inline">{isExpanded ? 'Retraer' : 'Expandir'}</span>
                </button>

                <button
                  type="button"
                  onClick={onCerrar}
                  aria-label="Cerrar panel"
                  className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition cursor-pointer"
                >
                  <Icono className="w-5 h-5" strokeWidth={2.25} d="M6 18L18 6M6 6l12 12" />
                </button>
              </div>
            </div>

            {/* Cuerpo scrollable */}
            <div className="flex-1 overflow-y-auto overscroll-contain p-6 space-y-6">
              {/* Miniaturas del grupo seleccionado */}
              <div>
                <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Imágenes del grupo ({(equipoEnEdicion.imagenes_detalle || []).length})
                </span>
                <div className="grid grid-cols-2 gap-3">
                  {[0, 1].map((slotIdx) => {
                    const imgObj = (equipoEnEdicion.imagenes_detalle || [])[slotIdx];
                    const srcImagen = imgObj ? resolverSrcImagen(imgObj) : '';
                    return imgObj ? (
                      <div
                        key={slotIdx}
                        onClick={() => srcImagen && onVerImagen(imgObj)}
                        className={`relative aspect-[4/3] rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-100 shadow-sm ${
                          srcImagen ? 'cursor-zoom-in' : 'cursor-wait'
                        }`}
                      >
                        {srcImagen ? (
                          <img
                            src={srcImagen}
                            alt={imgObj.nombre}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full bg-slate-200/90 animate-pulse flex items-center justify-center">
                            <div className="w-5 h-5 border-2 border-[#002060]/25 border-t-[#002060]/70 rounded-full animate-spin" />
                          </div>
                        )}
                        <div className="absolute inset-x-0 bottom-0 p-2 bg-linear-to-t from-slate-900/75 to-transparent">
                          <span className="block text-[10px] font-bold text-white truncate">{imgObj.nombre}</span>
                        </div>
                      </div>
                    ) : (
                      <div
                        key={slotIdx}
                        className="aspect-[4/3] rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 flex flex-col items-center justify-center gap-1 text-slate-400"
                      >
                        <Icono
                          className="w-5 h-5"
                          d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316zM16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0z"
                        />
                        <span className="text-[10px] font-semibold">{ETIQUETAS_FOTO[slotIdx]}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 1. REFERENCIA (Identificación y Área) */}
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-[#002060]">
                    <Icono
                      className="w-4 h-4 text-[#002060]/70"
                      d="M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3zM6 6h.008v.008H6V6z"
                    />
                    Referencia
                  </span>
                  <span className="text-[10px] font-semibold text-slate-400">opcional</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="relative">
                    <label className="sr-only">Identificación</label>
                    <Icono
                      className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                      d="M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3zM6 6h.008v.008H6V6z"
                    />
                    <input
                      type="text"
                      value={equipoEnEdicion.identificacion || ''}
                      onChange={(e) => onActualizarCampo(equipoEnEdicion.id, 'identificacion', e.target.value)}
                      disabled={queueRunning}
                      placeholder="Identificación / Tag"
                      className={`${GLASS_INPUT} pl-10 pr-3`}
                    />
                  </div>

                  <div className="relative">
                    <label className="sr-only">Área</label>
                    <Icono
                      className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                      d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0zM19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z"
                    />
                    <input
                      type="text"
                      value={equipoEnEdicion.departamento || ''}
                      onChange={(e) => onActualizarCampo(equipoEnEdicion.id, 'departamento', e.target.value)}
                      disabled={queueRunning}
                      placeholder="Área / Departamento"
                      className={`${GLASS_INPUT} pl-10 pr-3`}
                    />
                  </div>
                </div>
              </div>

              {/* 2. NOMBRE DEL EQUIPO */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">
                  Nombre del Equipo <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={equipoEnEdicion.equipo || ''}
                  onChange={(e) => onActualizarCampo(equipoEnEdicion.id, 'equipo', e.target.value)}
                  disabled={queueRunning}
                  placeholder="Marca y modelo · Ej. Torno Paralelo"
                  className={`${GLASS_INPUT} px-4`}
                />
              </div>

              {/* 3. DESCRIPCIÓN TÉCNICA */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">
                  Descripción técnica <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={4}
                  value={equipoEnEdicion.descripcion_manual || ''}
                  onChange={(e) => onActualizarCampo(equipoEnEdicion.id, 'descripcion_manual', e.target.value)}
                  disabled={queueRunning}
                  placeholder="Funcionamiento, partes móviles, puntos de operación y fuentes de energía..."
                  className={`${GLASS_INPUT} px-4 resize-none`}
                />
              </div>

              {/* 4. ESTUDIO NOM-004 (DEBAJO DE NOMBRE Y DESCRIPCIÓN) */}
              {equipoEnEdicion.status === EQUIPO_STATUS.COMPLETADO && (
                <div className="pt-4 border-t border-slate-200/80 space-y-5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-[#002060]">
                      <Icono
                        className="w-4 h-4 text-emerald-600"
                        strokeWidth={2.25}
                        d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                      Estudio de Riesgos NOM-004-STPS
                    </span>
                    <span className="text-[10px] px-2.5 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-800">
                      Completado
                    </span>
                  </div>

                  {/* Tabla 1: Riesgos por Tipo Evaluados */}
                  <div>
                    <p className="text-[11px] font-extrabold uppercase text-slate-600 mb-2">
                      Riesgos por Tipo Evaluados
                    </p>
                    <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/85 shadow-2xs">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100/90 text-slate-800 font-bold">
                            <th className="p-2.5">Riesgo Potencial</th>
                            <th className="p-2.5 w-24 text-center">Estado</th>
                            <th className="p-2.5">Medidas de Control</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70">
                          {CATALOGO_RIESGOS.map(({ code, label }) => {
                            const riesgosObj =
                              equipoEnEdicion.riesgos && typeof equipoEnEdicion.riesgos === 'object'
                                ? equipoEnEdicion.riesgos
                                : {};
                            const r = riesgosObj[code] || {};
                            const presente = Boolean(r.presente);
                            return (
                              <tr key={code}>
                                <td className="p-2.5 font-semibold text-slate-800">{label}</td>
                                <td className="p-2.5 text-center">
                                  <span
                                    className={`px-2 py-0.5 rounded-full font-bold text-[11px] ${
                                      presente ? 'bg-red-100 text-red-800' : 'bg-slate-100 text-slate-500'
                                    }`}
                                  >
                                    {presente ? 'Presente' : 'Ausente'}
                                  </span>
                                </td>
                                <td className="p-2.5 text-slate-600">
                                  {r.observacion || (presente ? '-' : 'No aplica')}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Tabla 2: Matriz de Valoración NOM-004 */}
                  <div>
                    <p className="text-[11px] font-extrabold uppercase text-slate-600 mb-2">
                      Matriz de Valoración NOM-004
                    </p>
                    <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/85 shadow-2xs">
                      <table className="w-full text-xs border-collapse text-center">
                        <thead>
                          <tr className="bg-[#002060] text-white">
                            <th className="p-2">Riesgo</th>
                            <th className="p-2">Tipo de Daño</th>
                            <th className="p-2">Grav.</th>
                            <th className="p-2">Prob.</th>
                            <th className="p-2">Valor</th>
                            <th className="p-2">Nivel</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70">
                          {Array.isArray(equipoEnEdicion.matriz) && equipoEnEdicion.matriz.length > 0 ? (
                            equipoEnEdicion.matriz.map((row, idx) => (
                              <tr key={idx}>
                                <td className="p-2 font-bold uppercase">{row.riesgo}</td>
                                <td className="p-2 text-left">{row.tipo_daño || row.tipo_danio}</td>
                                <td className="p-2 font-bold">{row.gravedad}</td>
                                <td className="p-2 font-bold">{row.probabilidad}</td>
                                <td className="p-2 font-extrabold">{row.valor}</td>
                                <td className={`p-2 ${getNivelBadgeClass(row.valor)}`}>{row.nivel}</td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan="6" className="p-3 text-slate-400 italic">
                                Sin riesgos presentes registrados en la matriz.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Pie fijo */}
            <div className="p-5 border-t border-slate-200/80 bg-white/80 backdrop-blur flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={onCerrar}
                className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs transition"
              >
                Cerrar
              </button>

              <button
                type="button"
                onClick={() => onGuardar(equipoEnEdicion, true)}
                disabled={queueRunning || savingId === equipoEnEdicion.id}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-linear-to-r from-[#002060] to-[#1d4ed8] text-white font-bold text-xs shadow-md shadow-[#002060]/20 hover:shadow-lg transition disabled:opacity-50"
              >
                <Icono className="w-4 h-4" d="M4.5 12.75l6 6 9-13.5" />
                {savingId === equipoEnEdicion.id ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </>
        )}
      </aside>
    </div>,
    document.body
  );
}
