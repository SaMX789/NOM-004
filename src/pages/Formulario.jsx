import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../services/supabaseClient';
import { useAuth } from '../context/AuthContext';
import NotificationToast, { useNotification } from '../components/NotificationToast';
import { ALERTAS } from '../constants/alertas';
import DashboardClientes from '../components/clientes/DashboardClientes';
import FormularioCliente from '../components/clientes/FormularioCliente';
import ModalNuevoEstudio from '../components/clientes/ModalNuevoEstudio';
import {
  DATOS_CONSULTORIA,
  SELECT_CLIENTES,
  eliminarLogoStorage,
  mensajeError,
  subirLogo
} from '../components/clientes/clientesHelpers';

const ordenarEstudiosCliente = (cliente) => ({
  ...cliente,
  evaluaciones_norma04: [...(cliente.evaluaciones_norma04 ?? [])].sort(
    (a, b) => new Date(a.fecha_creacion) - new Date(b.fecha_creacion)
  )
});

export default function Formulario() {
  const navigate = useNavigate();
  const { userId, loading: authLoading } = useAuth();

  const [clientes, setClientes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorCarga, setErrorCarga] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [vista, setVista] = useState('dashboard'); // 'dashboard' | 'formulario'
  const [clienteEnEdicion, setClienteEnEdicion] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [errorGuardado, setErrorGuardado] = useState(null);

  const [clienteParaEstudio, setClienteParaEstudio] = useState(null);
  const [anadiendoA, setAnadiendoA] = useState(null);
  const { toast, showToast, closeToast } = useNotification();

  // Carga clientes del usuario autenticado + estudios y progreso de equipos en una sola consulta
  useEffect(() => {
    if (authLoading || !userId) return;

    let cancelado = false;

    (async () => {
      try {
        const { data, error } = await supabase
          .from('clientes')
          .select(SELECT_CLIENTES)
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .order('fecha_creacion', { referencedTable: 'evaluaciones_norma04', ascending: true });

        if (error) throw error;
        if (cancelado) return;

        setClientes(data ?? []);
        setErrorCarga(null);
      } catch (error) {
        console.error('Error al cargar clientes:', error);
        if (!cancelado) setErrorCarga(mensajeError(error));
      } finally {
        if (!cancelado) setLoading(false);
      }
    })();

    return () => {
      cancelado = true;
    };
  }, [authLoading, userId, reloadKey]);

  const recargar = () => {
    setLoading(true);
    setReloadKey((k) => k + 1);
  };

  const abrirNuevo = () => {
    setClienteEnEdicion(null);
    setErrorGuardado(null);
    setVista('formulario');
  };

  const abrirEdicion = (cliente) => {
    setClienteEnEdicion(cliente);
    setErrorGuardado(null);
    setVista('formulario');
  };

  const volverAlDashboard = () => {
    setClienteEnEdicion(null);
    setErrorGuardado(null);
    setVista('dashboard');
  };

  // INSERT / UPDATE en `clientes`, actualizando el estado local sin re-descargar todo el dashboard
  const guardarCliente = async (datos, logoFile) => {
    setGuardando(true);
    setErrorGuardado(null);
    let logoSubidoUrl = null;

    try {
      if (!userId) {
        throw new Error('Tu sesión no es válida. Vuelve a iniciar sesión.');
      }

      const logoAnterior = clienteEnEdicion?.logo_url ?? null;
      let logoUrl = datos.logo_url ?? null;

      if (logoFile) {
        logoSubidoUrl = await subirLogo(logoFile, userId);
        logoUrl = logoSubidoUrl;
      }

      const payload = {
        logo_url: logoUrl,
        razon_social: datos.razon_social.trim(),
        domicilio: datos.domicilio.trim(),
        rfc: datos.rfc.trim().toUpperCase(),
        rama_industrial: datos.rama_industrial.trim(),
        num_trabajadores: parseInt(datos.num_trabajadores, 10),
        turnos_horarios: datos.turnos_horarios.trim(),
        elaborado_por: DATOS_CONSULTORIA,
        especialista_ing: datos.especialista_ing.trim(),
        registro_stps: datos.registro_stps.trim()
      };

      let clienteActualizado;
      if (clienteEnEdicion) {
        const { data, error } = await supabase
          .from('clientes')
          .update({ ...payload, updated_at: new Date().toISOString() })
          .eq('id', clienteEnEdicion.id)
          .eq('user_id', userId)
          .select(SELECT_CLIENTES)
          .single();
        if (error) throw error;
        clienteActualizado = ordenarEstudiosCliente(data);
      } else {
        const { data, error } = await supabase
          .from('clientes')
          .insert({ ...payload, user_id: userId })
          .select(SELECT_CLIENTES)
          .single();
        if (error) throw error;
        clienteActualizado = ordenarEstudiosCliente(data);
      }

      if (logoAnterior && logoAnterior !== logoUrl) {
        void eliminarLogoStorage(logoAnterior);
      }

      setClientes((prev) =>
        clienteEnEdicion
          ? prev.map((c) => (c.id === clienteActualizado.id ? clienteActualizado : c))
          : [clienteActualizado, ...prev]
      );

      volverAlDashboard();
      showToast(
        clienteEnEdicion ? ALERTAS.clientes.actualizado : ALERTAS.clientes.registrado,
        'success'
      );
    } catch (error) {
      if (logoSubidoUrl) {
        void eliminarLogoStorage(logoSubidoUrl);
      }
      console.error('Error al guardar el cliente:', error);
      const msg = mensajeError(error);
      setErrorGuardado(msg);
      showToast(msg, 'error');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setGuardando(false);
    }
  };

  // INSERT en `evaluaciones_norma04` desde el modal, agregando el estudio en memoria
  const confirmarNuevoEstudio = async (tituloLimpio) => {
    if (!clienteParaEstudio) return;
    const clienteId = clienteParaEstudio.id;
    setAnadiendoA(clienteId);

    try {
      const { data: nuevoEstudio, error } = await supabase
        .from('evaluaciones_norma04')
        .insert({ fk_cliente: clienteId, titulo_proyecto: tituloLimpio })
        .select()
        .single();
      if (error) throw error;

      const estudioConEquipos = { ...nuevoEstudio, equipos: [] };
      setClientes((prev) =>
        prev.map((c) =>
          c.id === clienteId
            ? { ...c, evaluaciones_norma04: [...(c.evaluaciones_norma04 ?? []), estudioConEquipos] }
            : c
        )
      );

      setClienteParaEstudio(null);
      showToast(ALERTAS.clientes.estudioCreado(tituloLimpio), 'success');
    } catch (error) {
      console.error('Error al crear el estudio:', error);
      showToast(ALERTAS.clientes.estudioError(mensajeError(error)), 'error');
    } finally {
      setAnadiendoA(null);
    }
  };

  // Guarda el proyecto activo (vinculado al user_id del cliente) y pasa al Análisis de Riesgo de Maquinaria
  const entrarAEstudio = (cliente, estudio) => {
    localStorage.setItem(
      'proyecto_activo',
      JSON.stringify({
        user_id: cliente.user_id,
        cliente_id: cliente.id,
        evaluacion_id: estudio.id,
        titulo_proyecto: estudio.titulo_proyecto,
        razon_social: cliente.razon_social
      })
    );

    // Puente temporal: el exportador Word de "Mis Equipos" aún lee estas llaves antiguas
    localStorage.setItem(
      'programa_seguridad_todos_datos',
      JSON.stringify({
        company_name: cliente.razon_social,
        company_address: cliente.domicilio,
        company_rfc: cliente.rfc,
        company_activity: cliente.rama_industrial,
        total_workers: cliente.num_trabajadores,
        work_schedule: cliente.turnos_horarios,
        elaborated_by: cliente.elaborado_por,
        specialist_name: cliente.especialista_ing,
        stps_register: cliente.registro_stps
      })
    );
    localStorage.setItem('company_name', cliente.razon_social);
    localStorage.setItem('company_address', cliente.domicilio);
    localStorage.setItem('company_logo', cliente.logo_url || '');

    navigate('/analisis-datos');
  };

  if (vista === 'formulario') {
    return (
      <>
        <NotificationToast toast={toast} onClose={closeToast} />
        <FormularioCliente
          key={clienteEnEdicion?.id ?? 'nuevo'}
          clienteInicial={clienteEnEdicion}
          guardando={guardando}
          errorServidor={errorGuardado}
          onCancelar={volverAlDashboard}
          onGuardar={guardarCliente}
          onNotificar={showToast}
        />
      </>
    );
  }

  return (
    <>
      <NotificationToast toast={toast} onClose={closeToast} />
      <DashboardClientes
        clientes={userId ? clientes : []}
        loading={authLoading || (Boolean(userId) && loading)}
        errorCarga={!authLoading && !userId ? 'Tu sesión no es válida. Vuelve a iniciar sesión.' : errorCarga}
        anadiendoA={anadiendoA}
        onNuevo={abrirNuevo}
        onEditar={abrirEdicion}
        onEntrarEstudio={entrarAEstudio}
        onAnadirEstudio={(cliente) => setClienteParaEstudio(cliente)}
        onReintentar={recargar}
      />
      {clienteParaEstudio && (
        <ModalNuevoEstudio
          key={clienteParaEstudio.id}
          cliente={clienteParaEstudio}
          guardando={anadiendoA === clienteParaEstudio.id}
          onCerrar={() => setClienteParaEstudio(null)}
          onConfirmar={confirmarNuevoEstudio}
        />
      )}
    </>
  );
}
