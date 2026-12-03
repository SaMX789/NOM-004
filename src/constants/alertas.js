/**
 * ============================================================================
 * Catálogo centralizado de alertas (NotificationToast / showToast)
 * ============================================================================
 * Cómo agregar y centralizar nuevas alertas aquí:
 *  1. Agrega tu texto dentro de la sección correspondiente (`comunes`, `clientes`,
 *     `analisis` o `equipos`), o crea una nueva sección si añades otra pantalla.
 *  2. Si el mensaje lleva datos dinámicos (nombre, cantidad, error), usa una
 *     función flecha, por ejemplo: `miAlerta: (nombre) => \`Listo: \${nombre}\``.
 *  3. Impórtalo en tu componente: `import { ALERTAS } from '../constants/alertas';`
 *     y úsalo con `showToast(ALERTAS.seccion.tuClave, 'success' | 'error' | 'warning')`.
 * ============================================================================
 */

export const ALERTAS = {
  comunes: {
    sinEstudioActivo: 'Selecciona primero un estudio en Datos Empresariales.',
    errorInesperado: 'Ocurrió un error inesperado.'
  },

  clientes: {
    registrado: 'Cliente registrado correctamente.',
    actualizado: 'Cliente actualizado correctamente.',
    logoMuyGrande: 'Por favor selecciona un logotipo menor a 2MB.',
    estudioCreado: (titulo) => `Estudio "${titulo}" creado.`,
    estudioError: (detalle) => `No se pudo crear el estudio: ${detalle}`
  },

  analisis: {
    formatoImagenInvalido: 'Solo se permiten formatos JPG, JPEG o PNG.',
    dosImagenesOptimizadas: 'Imágenes optimizadas',
    imagenCargada: (titulo) => `${titulo} cargada`,
    errorProcesarImagen: 'Error al procesar la imagen seleccionada.',
    formularioListo: 'Formulario listo para un nuevo equipo',
    equipoAnalizado: (nombre) => `"${nombre}" analizado y guardado en Completados.`,
    enlaceDriveInvalido: 'El enlace no parece ser una carpeta válida de Google Drive.',
    driveSinNovedades: 'La carpeta de Drive no contiene imágenes nuevas o no tiene permisos de lectura.',
    driveEscaneado: (totalGrupos, nuevosRegistrados) =>
      `¡Revisión exitosa! ${totalGrupos} grupo(s) detectados (${nuevosRegistrados} nuevos registrados).`,
    driveError: 'No se pudo escanear la carpeta de Drive.'
  },

  equipos: {
    grupoVacioCreado: 'Grupo vacío creado arriba. Arrastra imágenes para asignarlo.',
    borradorLocalGuardado: (nombre) => `Datos guardados en "${nombre || 'Nuevo grupo'}"`,
    cambiosGuardados: (nombre) => `Cambios guardados en "${nombre || 'Equipo'}"`,
    grupoEliminado: 'Grupo eliminado',
    sinBorradoresPendientes: 'No hay grupos en borrador pendientes de analizar.',
    sinImagenesParaAnalizar: 'Agrega al menos 1 imagen a los grupos antes de analizar.',
    colaPausadaRed: (exitosos, total) =>
      `Se completaron ${exitosos} de ${total} equipo(s). La cola se pausó por fallo de conexión.`,
    colaPausadaUsuario: (exitosos) => `Cola pausada (${exitosos} completado(s)).`,
    colaConObservaciones: (exitosos, fallidos) =>
      `Proceso finalizado: ${exitosos} completado(s) y ${fallidos} con observaciones.`,
    colaCompletada: (exitosos) => `¡Análisis completado para ${exitosos} equipo(s)!`,
    sinCompletadosParaWord: 'No hay equipos con análisis completo para generar el reporte.',
    procesandoWord: 'Generando reporte Word en el servidor...',
    wordGenerado: 'Documento Word generado y equipos marcados como aprobados',
    wordError: (detalle) => `Error al generar el archivo: ${detalle}`
  }
};
