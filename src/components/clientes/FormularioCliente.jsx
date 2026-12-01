import { useEffect, useState } from 'react';
import { ALERTAS } from '../../constants/alertas';
import {
  CAMPOS_FORMULARIO,
  DATOS_CONSULTORIA,
  FORM_VACIO,
  MAX_LOGO_BYTES
} from './clientesHelpers';

function CampoFormulario({ campo, value, error, onChange }) {
  const inputClass = `w-full p-3 border rounded-lg focus:ring-2 focus:ring-[#002060] outline-none transition ${
    campo.extraClass ?? ''
  } ${error ? 'border-red-500 bg-red-50/30' : 'border-slate-300'}`;

  return (
    <div className={campo.span2 ? 'md:col-span-2' : undefined}>
      <label className="text-slate-800 font-bold text-sm mb-1 flex items-center justify-between gap-2">
        <span>
          {campo.label}
          {campo.required && <span className="text-red-500"> *</span>}
        </span>
        {campo.badge && (
          <span className="text-xs bg-slate-100 text-slate-500 px-2 py-0.5 rounded border border-slate-200 font-normal">
            {campo.badge}
          </span>
        )}
      </label>

      {campo.readOnly ? (
        <textarea
          readOnly
          value={value}
          rows={campo.rows ?? 2}
          className="w-full p-3 bg-slate-100 text-slate-700 border border-slate-300 rounded-lg cursor-not-allowed resize-none outline-none font-medium select-none"
        />
      ) : campo.type === 'textarea' ? (
        <textarea
          name={campo.name}
          rows={campo.rows ?? 2}
          value={value}
          onChange={onChange}
          placeholder={campo.placeholder}
          className={inputClass}
        />
      ) : (
        <input
          type={campo.type}
          name={campo.name}
          min={campo.min}
          step={campo.step}
          value={value}
          onChange={onChange}
          placeholder={campo.placeholder}
          className={inputClass}
        />
      )}

      {campo.ejemplo && <p className="text-xs text-slate-500 mt-1.5 italic">{campo.ejemplo}</p>}
      {error && <span className="text-xs text-red-500 mt-1 block font-medium">{error}</span>}
    </div>
  );
}

export default function FormularioCliente({
  clienteInicial,
  guardando,
  errorServidor,
  onCancelar,
  onGuardar,
  onNotificar
}) {
  const esEdicion = Boolean(clienteInicial);

  const [formData, setFormData] = useState(() => ({
    ...FORM_VACIO,
    ...(clienteInicial || {}),
    num_trabajadores: clienteInicial?.num_trabajadores?.toString() ?? '',
    elaborado_por: DATOS_CONSULTORIA
  }));
  // Logotipo recién seleccionado (aún no subido): archivo + ObjectURL liviano
  const [logoLocal, setLogoLocal] = useState(null);
  const [errors, setErrors] = useState({});

  const logoPreviewUrl = logoLocal?.preview ?? null;
  const logoVisible = logoPreviewUrl ?? formData.logo_url;

  // Libera automáticamente la URL en memoria al reemplazar, quitar o desmontar
  useEffect(() => {
    if (!logoPreviewUrl) return;
    return () => URL.revokeObjectURL(logoPreviewUrl);
  }, [logoPreviewUrl]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));

    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: null }));
    }
  };

  const handleLogoChange = (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_LOGO_BYTES) {
      onNotificar?.(ALERTAS.clientes.logoMuyGrande, 'error');
      return;
    }

    setLogoLocal({ file, preview: URL.createObjectURL(file) });
  };

  const handleRemoveLogo = () => {
    setLogoLocal(null);
    setFormData((prev) => ({ ...prev, logo_url: null }));
  };

  const validateForm = () => {
    const newErrors = {};
    const trabajadores = formData.num_trabajadores.toString().trim();

    if (!formData.razon_social.trim()) newErrors.razon_social = 'La razón social es obligatoria';
    if (!formData.domicilio.trim()) newErrors.domicilio = 'El domicilio completo es obligatorio';
    if (!formData.rfc.trim()) newErrors.rfc = 'El RFC es obligatorio';
    if (!formData.rama_industrial.trim()) newErrors.rama_industrial = 'La actividad económica es obligatoria';
    if (!trabajadores) newErrors.num_trabajadores = 'Especifique el número de trabajadores';
    else if (!/^\d+$/.test(trabajadores)) newErrors.num_trabajadores = 'Debe ser un número entero';
    if (!formData.turnos_horarios.trim()) newErrors.turnos_horarios = 'Indique la cantidad y horarios de trabajo';
    if (!formData.especialista_ing.trim()) newErrors.especialista_ing = 'El nombre del especialista es obligatorio';
    if (!formData.registro_stps.trim()) newErrors.registro_stps = 'El registro STPS es obligatorio';

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (guardando) return;

    if (!validateForm()) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    onGuardar(formData, logoLocal?.file ?? null);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-12">
      {/* Volver al dashboard */}
      <button
        type="button"
        onClick={onCancelar}
        disabled={guardando}
        className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-[#002060] transition disabled:opacity-50"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
        </svg>
        Volver al Dashboard
      </button>

      {/* Encabezado Principal */}
      <div className="mb-10 text-center">
        <h1 className="font-title text-3xl md:text-4xl font-black text-[#002060] uppercase tracking-wide mb-3">
          {esEdicion ? 'Editar Cliente' : 'Nuevo Cliente'}
        </h1>
        <p className="text-slate-600 max-w-2xl mx-auto">
          Ingrese la información general de la empresa requerida para la carátula y expediente técnico de la NOM-004-STPS-1999.
        </p>
      </div>

      {/* Alerta de errores de validación */}
      {Object.values(errors).some(Boolean) && (
        <div className="mb-8 p-4 bg-red-50 border-l-4 border-red-500 rounded-r-md text-red-700 text-sm font-medium">
          Por favor complete todos los campos obligatorios marcados en rojo antes de continuar.
        </div>
      )}

      {/* Error devuelto por Supabase (RFC duplicado, permisos, red, etc.) */}
      {errorServidor && (
        <div role="alert" className="mb-8 p-4 bg-red-50 border-l-4 border-red-500 rounded-r-md text-red-700 text-sm font-semibold">
          {errorServidor}
        </div>
      )}

      {/* Formulario */}
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 md:p-10 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* CARGA DEL LOGOTIPO DE LA EMPRESA */}
          <div className="md:col-span-2 bg-slate-50 p-6 rounded-xl border border-slate-200">
            <label className="block text-slate-800 font-bold text-sm mb-2">
              Logotipo de la Empresa (Opcional)
            </label>

            {logoVisible ? (
              <div className="flex items-center gap-6 bg-white p-4 rounded-lg border border-slate-300 w-fit">
                <img
                  src={logoVisible}
                  alt="Logo de la empresa"
                  className="h-20 max-w-[200px] object-contain rounded border border-slate-100 p-1 bg-white"
                />
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-semibold text-green-600 flex items-center gap-1">
                    {logoLocal ? '✓ Se subirá al guardar' : '✓ Logotipo cargado'}
                  </span>
                  <button
                    type="button"
                    onClick={handleRemoveLogo}
                    disabled={guardando}
                    className="text-xs text-red-600 hover:text-red-800 font-bold underline text-left disabled:opacity-50"
                  >
                    Eliminar logotipo
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-4">
                <label className="cursor-pointer bg-[#002060] hover:bg-[#003087] text-white text-sm font-bold py-2.5 px-5 rounded-lg transition shadow-sm flex items-center gap-2">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                    />
                  </svg>
                  <span>Seleccionar logotipo</span>
                  <input
                    type="file"
                    accept="image/png, image/jpeg, image/webp"
                    onChange={handleLogoChange}
                    className="hidden"
                  />
                </label>
                <span className="text-xs text-slate-500">Ningún archivo seleccionado</span>
              </div>
            )}

            <p className="text-xs text-slate-500 mt-2 italic">
              Ejemplo: Imagen en formato PNG o JPG con fondo transparente. Este logotipo aparecerá impreso en la esquina superior de los reportes Word generados.
            </p>
          </div>

          {CAMPOS_FORMULARIO.map((campo) => (
            <CampoFormulario
              key={campo.name}
              campo={campo}
              value={formData[campo.name] ?? ''}
              error={errors[campo.name]}
              onChange={handleChange}
            />
          ))}
        </div>

        {/* Acciones del formulario */}
        <div className="pt-6 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          <button
            type="button"
            onClick={onCancelar}
            disabled={guardando}
            className="bg-white hover:bg-slate-50 text-slate-700 font-bold text-base py-3.5 px-8 rounded-lg border border-slate-300 transition disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="bg-[#002060] hover:bg-[#003087] text-white font-bold text-base py-3.5 px-8 rounded-lg shadow-md hover:shadow-lg transition-all transform hover:-translate-y-0.5 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-wait disabled:transform-none"
          >
            {guardando && (
              <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
            )}
            <span>{guardando ? 'Guardando...' : esEdicion ? 'Guardar Cambios' : 'Guardar Cliente'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
