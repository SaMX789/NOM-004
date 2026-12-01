import { useEffect, useRef, useState } from 'react';

export default function ModalNuevoEstudio({ cliente, guardando, onCerrar, onConfirmar }) {
  const [titulo, setTitulo] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [cliente?.id]);

  useEffect(() => {
    if (!cliente) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !guardando) onCerrar();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cliente, guardando, onCerrar]);

  if (!cliente) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (guardando) return;

    const limpio = titulo.trim();
    if (!limpio) {
      setError('El título del proyecto no puede estar vacío.');
      inputRef.current?.focus();
      return;
    }

    onConfirmar(limpio);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
      onClick={() => !guardando && onCerrar()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-nuevo-estudio-titulo"
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5 border-b border-slate-100 flex items-start justify-between gap-4">
          <div>
            <h2 id="modal-nuevo-estudio-titulo" className="text-lg font-bold text-[#002060]">
              Nuevo Estudio NOM-004
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{cliente.razon_social}</p>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            disabled={guardando}
            aria-label="Cerrar modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition disabled:opacity-40"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div>
            <label
              htmlFor="titulo-nuevo-estudio"
              className="block text-sm font-bold text-slate-800 mb-1.5"
            >
              Título del Proyecto / Estudio <span className="text-red-500">*</span>
            </label>
            <input
              id="titulo-nuevo-estudio"
              ref={inputRef}
              type="text"
              value={titulo}
              disabled={guardando}
              onChange={(e) => {
                setTitulo(e.target.value);
                if (error) setError('');
              }}
              placeholder="Ej. Evaluación Planta Guadalajara 2026"
              className={`w-full p-3 border rounded-lg text-sm focus:ring-2 focus:ring-[#002060] outline-none transition ${
                error ? 'border-red-500 bg-red-50/30' : 'border-slate-300'
              }`}
            />
            {error && <p className="text-xs text-red-600 font-medium mt-1.5">{error}</p>}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onCerrar}
              disabled={guardando}
              className="px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="px-5 py-2.5 rounded-lg bg-[#002060] hover:bg-[#003087] text-white text-sm font-bold shadow-sm transition flex items-center gap-2 disabled:opacity-70 disabled:cursor-wait"
            >
              {guardando && (
                <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              )}
              {guardando ? 'Creando...' : 'Crear estudio'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
