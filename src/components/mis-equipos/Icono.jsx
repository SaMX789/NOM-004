/**
 * Ícono de trazo estilo Heroicons outline reutilizable en Mis Equipos.
 */
export default function Icono({ d, className = 'w-5 h-5', strokeWidth = 1.75 }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}
