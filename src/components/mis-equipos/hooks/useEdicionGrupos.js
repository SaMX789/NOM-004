import { dbService } from '../../../services/dbService';
import { ALERTAS } from '../../../constants/alertas';

/**
 * Agrupa la creación de grupos vacíos, edición manual y eliminación de equipos.
 */
export function useEdicionGrupos({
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
}) {
  const handleCrearGrupoVacio = async () => {
    if (!fkEvaluacion) {
      showToast(ALERTAS.comunes.sinEstudioActivo, 'error');
      return;
    }
    try {
      const creado = await dbService.crearGrupoVacio(fkEvaluacion, 'Nuevo grupo');
      setEquipos((prev) => [{ ...creado, imagenes_detalle: [], imagenes_urls: [] }, ...prev]);
      showToast(ALERTAS.equipos.grupoVacioCreado, 'success');
    } catch (error) {
      showToast(error.message, 'error');
    }
  };

  const actualizarCampoLocal = (id, campo, valor) => {
    setEquipos((prev) => prev.map((eq) => (eq.id === id ? { ...eq, [campo]: valor } : eq)));
    setDirtyIds((prev) => ({ ...prev, [id]: true }));
  };

  const handleGuardarBorrador = async (equipo, cerrarAlGuardar = false) => {
    if (equipo.esLocal) {
      setDirtyIds((prev) => {
        const copia = { ...prev };
        delete copia[equipo.id];
        return copia;
      });
      showToast(ALERTAS.equipos.borradorLocalGuardado(equipo.equipo), 'success');
      if (cerrarAlGuardar) setEditingId(null);
      return equipo;
    }

    setSavingId(equipo.id);
    try {
      const actualizado = await dbService.guardarBorrador(equipo);
      setEquipos((prev) =>
        prev.map((eq) =>
          eq.id === equipo.id
            ? {
                ...actualizado,
                imagenes_detalle: eq.imagenes_detalle,
                imagenes_urls: (eq.imagenes_detalle || []).map((i) => i.url)
              }
            : eq
        )
      );
      setDirtyIds((prev) => {
        const copia = { ...prev };
        delete copia[equipo.id];
        return copia;
      });
      showToast(ALERTAS.equipos.cambiosGuardados(actualizado.equipo), 'success');
      if (cerrarAlGuardar) setEditingId(null);
      return actualizado;
    } catch (error) {
      showToast(error.message, 'error');
      throw error;
    } finally {
      setSavingId(null);
    }
  };

  const handleEliminar = (id) => {
    const objetivo = equipos.find((eq) => eq.id === id);
    if (objetivo) setEquipoAEliminar(objetivo);
  };

  const confirmarEliminacion = async () => {
    if (!equipoAEliminar) return;
    const { id, esLocal } = equipoAEliminar;

    if (esLocal) {
      setEquipos((prev) => prev.filter((eq) => eq.id !== id));
      if (editingId === id) setEditingId(null);
      setEquipoAEliminar(null);
      showToast(ALERTAS.equipos.grupoEliminado, 'success');
      return;
    }

    setEliminando(true);
    try {
      await dbService.eliminarEquipo(id);
      setEquipos((prev) => prev.filter((eq) => eq.id !== id));
      if (editingId === id) setEditingId(null);
      setEquipoAEliminar(null);
      showToast(ALERTAS.equipos.grupoEliminado, 'success');
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setEliminando(false);
    }
  };

  return {
    handleCrearGrupoVacio,
    actualizarCampoLocal,
    handleGuardarBorrador,
    handleEliminar,
    confirmarEliminacion
  };
}
