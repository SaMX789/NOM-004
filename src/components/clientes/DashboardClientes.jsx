import TarjetaCliente, { SkeletonTarjeta } from './TarjetaCliente';

export default function DashboardClientes({
  clientes,
  loading,
  errorCarga,
  anadiendoA,
  onNuevo,
  onEditar,
  onEntrarEstudio,
  onAnadirEstudio,
  onReintentar
}) {
  return (
    <div className="max-w-6xl mx-auto px-4 py-12">
      {/* Encabezado + acción principal */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-8">
        <div>
          <h1 className="font-title text-3xl md:text-4xl font-black text-[#002060] uppercase tracking-wide mb-2">
            Datos Empresariales
          </h1>
          <p className="text-slate-600 max-w-2xl">
            Administre sus clientes y los estudios de la NOM-004-STPS-1999 de cada uno.
          </p>
        </div>
        <button
          type="button"
          onClick={onNuevo}
          className="self-start sm:self-auto bg-[#002060] hover:bg-[#003087] text-white font-bold text-sm py-3 px-5 rounded-lg shadow-md hover:shadow-lg transition flex items-center gap-2 whitespace-nowrap"
        >
          <span className="text-lg leading-none">+</span>
          Nuevo Cliente
        </button>
      </div>

      {loading ? (
        <div
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6"
          aria-busy="true"
          aria-label="Cargando clientes"
        >
          <SkeletonTarjeta />
          <SkeletonTarjeta />
          <SkeletonTarjeta />
        </div>
      ) : errorCarga ? (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 p-4 bg-red-50 border-l-4 border-red-500 rounded-r-md text-red-700 text-sm font-medium"
        >
          <span className="flex-1">{`No se pudieron cargar tus clientes: ${errorCarga}`}</span>
          {onReintentar && (
            <button type="button" onClick={onReintentar} className="font-bold underline hover:text-red-900">
              Reintentar
            </button>
          )}
        </div>
      ) : clientes.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-12 text-center text-slate-500">
          <p className="font-semibold text-slate-600 mb-1">Aún no tienes clientes registrados</p>
          <p className="text-sm">
            Presiona <strong>+ Nuevo Cliente</strong> para comenzar.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {clientes.map((cliente) => (
            <TarjetaCliente
              key={cliente.id}
              cliente={cliente}
              anadiendo={anadiendoA === cliente.id}
              onEditar={onEditar}
              onEntrarEstudio={onEntrarEstudio}
              onAnadirEstudio={onAnadirEstudio}
            />
          ))}
        </div>
      )}
    </div>
  );
}
