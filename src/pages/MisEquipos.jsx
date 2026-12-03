import { useState } from 'react';
import { EQUIPO_STATUS } from '../services/dbService';
import { obtenerProyectoActivo } from '../services/equiposService';
import { useAuth } from '../context/AuthContext';
import NotificationToast, { useNotification } from '../components/NotificationToast';
import PanelImagenesDrive from '../components/mis-equipos/PanelImagenesDrive';
import ListaEquiposCompletados from '../components/mis-equipos/ListaEquiposCompletados';
import BarraLateralDeslizable from '../components/mis-equipos/BarraLateralDeslizable';
import VisorImagenAmpliada from '../components/mis-equipos/VisorImagenAmpliada';
import ModalConfirmarEliminacion from '../components/mis-equipos/ModalConfirmarEliminacion';
import EncabezadoMisEquipos from '../components/mis-equipos/EncabezadoMisEquipos';
import BarraProgresoCola from '../components/mis-equipos/BarraProgresoCola';
import ZonaGruposBorrador from '../components/mis-equipos/ZonaGruposBorrador';
import PieNavegacionMisEquipos from '../components/mis-equipos/PieNavegacionMisEquipos';
import {
  GruposBorradorSkeleton,
  ModalGenerandoWord,
  SinEstudioActivo
} from '../components/mis-equipos/EstadosMisEquipos';
import { claveUnicaImagen } from '../components/mis-equipos/equiposHelpers';
import { useAtajosPanel } from '../components/mis-equipos/hooks/useAtajosPanel';
import { useCargaEquipos } from '../components/mis-equipos/hooks/useCargaEquipos';
import { useSincronizarImagenesStorage } from '../components/mis-equipos/hooks/useSincronizarImagenesStorage';
import { useArrastrarImagenes } from '../components/mis-equipos/hooks/useArrastrarImagenes';
import { useEdicionGrupos } from '../components/mis-equipos/hooks/useEdicionGrupos';
import { useColaAnalisis } from '../components/mis-equipos/hooks/useColaAnalisis';
import { useExportarWord } from '../components/mis-equipos/hooks/useExportarWord';

export default function MisEquipos() {
  const { userId } = useAuth();

  // Estudio activo validado contra el usuario autenticado actual
  const proyecto = obtenerProyectoActivo(userId);
  const fkEvaluacion = proyecto?.evaluacion_id ?? null;

  const [equipos, setEquipos] = useState([]);
  const [drivePool, setDrivePool] = useState([]);
  const [dirtyIds, setDirtyIds] = useState({});
  const [savingId, setSavingId] = useState(null);
  const [itemStatus, setItemStatus] = useState({});
  const [editingId, setEditingId] = useState(null);
  const [isDrawerExpanded, setIsDrawerExpanded] = useState(false);
  const [previewImage, setPreviewImage] = useState(null);
  const [dragOverTarget, setDragOverTarget] = useState(null);

  const [queueProgress, setQueueProgress] = useState({
    running: false,
    current: 0,
    total: 0,
    currentName: ''
  });

  const [isLoading, setIsLoading] = useState(Boolean(fkEvaluacion));
  const [isGenerating, setIsGenerating] = useState(false);
  const [equipoAEliminar, setEquipoAEliminar] = useState(null);
  const [eliminando, setEliminando] = useState(false);
  const { toast, showToast, closeToast } = useNotification();

  useAtajosPanel({ editingId, previewImage, setEditingId, setPreviewImage });
  useCargaEquipos({ fkEvaluacion, setEquipos, setDrivePool, setIsLoading, showToast });

  const sincronizarImagenesEnStorageLocal = useSincronizarImagenesStorage({
    setEquipos,
    setDrivePool,
    setPreviewImage
  });

  const borradores = equipos.filter((eq) => eq.status !== EQUIPO_STATUS.COMPLETADO);
  const completados = equipos.filter((eq) => eq.status === EQUIPO_STATUS.COMPLETADO);

  const asignacionPorImagenId = new Map();
  borradores.forEach((eq, idx) => {
    (eq.imagenes_detalle || []).forEach((img) => {
      const clave = claveUnicaImagen(img);
      if (clave && !asignacionPorImagenId.has(clave)) {
        asignacionPorImagenId.set(clave, `Grupo #${idx + 1}`);
      }
    });
  });
  completados.forEach((eq) => {
    (eq.imagenes_detalle || []).forEach((img) => {
      const clave = claveUnicaImagen(img);
      if (clave && !asignacionPorImagenId.has(clave)) {
        asignacionPorImagenId.set(clave, 'Completado');
      }
    });
  });

  const disponiblesEnDrive = drivePool.filter(
    (img) => !asignacionPorImagenId.has(claveUnicaImagen(img))
  ).length;
  const equipoEnEdicion = equipos.find((eq) => eq.id === editingId) || null;
  const indiceEnEdicion = equipoEnEdicion
    ? borradores.findIndex((eq) => eq.id === equipoEnEdicion.id)
    : -1;

  const {
    handleDevolverImagenADrive,
    handleDragStart,
    handleDropEnGrupo,
    handleDropEnBandejaDrive
  } = useArrastrarImagenes({
    fkEvaluacion,
    equipos,
    setEquipos,
    setDrivePool,
    setDragOverTarget
  });

  const {
    handleCrearGrupoVacio,
    actualizarCampoLocal,
    handleGuardarBorrador,
    handleEliminar,
    confirmarEliminacion
  } = useEdicionGrupos({
    fkEvaluacion,
    equipos,
    setEquipos,
    editingId,
    setEditingId,
    setDirtyIds,
    setSavingId,
    equipoAEliminar,
    setEquipoAEliminar,
    setEliminando,
    showToast
  });

  const { handleAnalizarTodos, handleAnalizarUno, handlePausarCola } = useColaAnalisis({
    userId,
    borradores,
    setEquipos,
    setDirtyIds,
    setItemStatus,
    setQueueProgress,
    sincronizarImagenesEnStorageLocal,
    showToast
  });

  const { handleGenerarDocumento } = useExportarWord({
    fkEvaluacion,
    userId,
    completados,
    setEquipos,
    setIsGenerating,
    sincronizarImagenesEnStorageLocal,
    showToast
  });

  return (
    <div className="relative isolate min-h-screen overflow-x-hidden font-body text-slate-800">
      {/* Fondo decorativo */}
      <div aria-hidden="true" className="fixed inset-0 -z-10 bg-linear-to-br from-slate-50 via-blue-50/70 to-indigo-100/60" />
      <div aria-hidden="true" className="fixed -top-24 -left-24 -z-10 w-96 h-96 rounded-full bg-[#002060]/15 blur-3xl" />
      <div aria-hidden="true" className="fixed top-1/3 -right-28 -z-10 w-[28rem] h-[28rem] rounded-full bg-sky-400/25 blur-3xl" />
      <div aria-hidden="true" className="fixed bottom-0 left-1/4 -z-10 w-96 h-96 rounded-full bg-indigo-400/20 blur-3xl" />

      <NotificationToast toast={toast} onClose={closeToast} />
      <ModalGenerandoWord visible={isGenerating} />
      <VisorImagenAmpliada imagen={previewImage} onCerrar={() => setPreviewImage(null)} />

      <ModalConfirmarEliminacion
        equipo={equipoAEliminar}
        eliminando={eliminando}
        onCancelar={() => setEquipoAEliminar(null)}
        onConfirmar={confirmarEliminacion}
      />

      <BarraLateralDeslizable
        equipoEnEdicion={equipoEnEdicion}
        indiceEnEdicion={indiceEnEdicion}
        isExpanded={isDrawerExpanded}
        onToggleExpand={() => setIsDrawerExpanded((prev) => !prev)}
        onCerrar={() => setEditingId(null)}
        onActualizarCampo={actualizarCampoLocal}
        onGuardar={handleGuardarBorrador}
        onVerImagen={setPreviewImage}
        queueRunning={queueProgress.running}
        savingId={savingId}
      />

      <EncabezadoMisEquipos
        proyecto={proyecto}
        totalBorradores={borradores.length}
        totalCompletados={completados.length}
        queueProgress={queueProgress}
        isGenerating={isGenerating}
        onAnalizarTodos={handleAnalizarTodos}
        onGenerarDocumento={handleGenerarDocumento}
      />

      {/* Layout en 2 columnas: Panel Drive (izquierda) + Grupos y Completados (derecha) */}
      <div className="max-w-[90rem] mx-auto px-4 sm:px-6 pb-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <PanelImagenesDrive
            drivePool={drivePool}
            disponiblesEnDrive={disponiblesEnDrive}
            asignacionPorImagenId={asignacionPorImagenId}
            isLoading={isLoading}
            dragOverTarget={dragOverTarget}
            onSetDragOverTarget={setDragOverTarget}
            onDropEnBandeja={handleDropEnBandejaDrive}
            onDragStart={handleDragStart}
            onVerImagen={setPreviewImage}
          />

          <div className="lg:col-span-7 xl:col-span-8 space-y-6">
            <BarraProgresoCola queueProgress={queueProgress} onPausar={handlePausarCola} />

            {!fkEvaluacion ? (
              <SinEstudioActivo />
            ) : isLoading ? (
              <GruposBorradorSkeleton />
            ) : (
              <div className="space-y-6">
                <ZonaGruposBorrador
                  borradores={borradores}
                  itemStatus={itemStatus}
                  dirtyIds={dirtyIds}
                  queueRunning={queueProgress.running}
                  savingId={savingId}
                  dragOverTarget={dragOverTarget}
                  onCrearGrupoVacio={handleCrearGrupoVacio}
                  onSetDragOverTarget={setDragOverTarget}
                  onDragStart={handleDragStart}
                  onDropEnGrupo={handleDropEnGrupo}
                  onDevolverImagenADrive={handleDevolverImagenADrive}
                  onVerImagen={setPreviewImage}
                  onEliminar={handleEliminar}
                  onEditar={setEditingId}
                  onAnalizarUno={handleAnalizarUno}
                />

                {/* Separador sutil */}
                <div className="flex items-center gap-4 px-4" aria-hidden="true">
                  <span className="flex-1 h-px bg-linear-to-r from-transparent via-slate-300/70 to-slate-300/70" />
                  <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">NOM-004</span>
                  <span className="flex-1 h-px bg-linear-to-l from-transparent via-slate-300/70 to-slate-300/70" />
                </div>

                <ListaEquiposCompletados
                  completados={completados}
                  queueRunning={queueProgress.running}
                  onVerImagen={setPreviewImage}
                  onEditar={setEditingId}
                  onEliminar={handleEliminar}
                />
              </div>
            )}

            <PieNavegacionMisEquipos
              totalBorradores={borradores.length}
              totalCompletados={completados.length}
              queueRunning={queueProgress.running}
              isGenerating={isGenerating}
              onAnalizarTodos={handleAnalizarTodos}
              onGenerarDocumento={handleGenerarDocumento}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
