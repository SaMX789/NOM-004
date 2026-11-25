/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../services/supabaseClient';

const AuthContext = createContext(null);

const ACTIVE_USER_KEY = 'asci_active_user_id';
const SESSION_STORAGE_KEYS = [
  'proyecto_activo',
  'programa_seguridad_todos_datos',
  'company_name',
  'company_address',
  'company_logo',
  'asci_equipos_meta_v1',
  'asci_drive_lote_v1'
];

export const limpiarCacheProyectoLocal = () => {
  try {
    SESSION_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Ignorar errores de acceso a localStorage
  }
};

const sincronizarUsuarioEnCache = (newSession) => {
  try {
    const newUserId = newSession?.user?.id ?? null;
    const prevUserId = localStorage.getItem(ACTIVE_USER_KEY);

    if (!newUserId) {
      limpiarCacheProyectoLocal();
      localStorage.removeItem(ACTIVE_USER_KEY);
      return;
    }

    // Si cambió de cuenta o el proyecto activo pertenece a otro user_id, limpiar caché local
    const rawProyecto = localStorage.getItem('proyecto_activo');
    const proyecto = rawProyecto ? JSON.parse(rawProyecto) : null;
    if (
      (prevUserId && prevUserId !== newUserId) ||
      (proyecto && (!proyecto.user_id || proyecto.user_id !== newUserId))
    ) {
      limpiarCacheProyectoLocal();
    }

    localStorage.setItem(ACTIVE_USER_KEY, newUserId);
  } catch {
    limpiarCacheProyectoLocal();
  }
};

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // 1. Recuperar la sesión existente al cargar la app
    supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
      sincronizarUsuarioEnCache(initialSession);
      setSession(initialSession);
      setLoading(false);
    });

    // 2. Escuchar login, logout y cambios de cuenta
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (event === 'SIGNED_OUT') {
        limpiarCacheProyectoLocal();
        localStorage.removeItem(ACTIVE_USER_KEY);
      } else {
        sincronizarUsuarioEnCache(newSession);
      }
      setSession(newSession);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const loginWithGoogle = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        // Regresa a la misma página desde la que se inició sesión
        redirectTo: window.location.origin + window.location.pathname
      }
    });
    if (error) {
      console.error('Error al iniciar sesión con Google:', error);
      throw error;
    }
  };

  const logout = async () => {
    limpiarCacheProyectoLocal();
    localStorage.removeItem(ACTIVE_USER_KEY);
    const { error } = await supabase.auth.signOut();
    if (error) console.error('Error al cerrar sesión:', error);
  };

  const value = {
    session,
    user: session?.user ?? null,
    userId: session?.user?.id ?? null,
    loading,
    loginWithGoogle,
    logout
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return ctx;
}

