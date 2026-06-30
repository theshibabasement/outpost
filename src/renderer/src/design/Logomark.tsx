/** Marca do Outpost (anel-farol). Usa currentColor para herdar o token de cor. */
export function Logomark({
  size = 20,
  className = "",
}: {
  size?: number;
  className?: string;
}): JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <g fill="none" stroke="currentColor" strokeLinecap="round">
        <circle cx="27" cy="37" r="14" strokeWidth="4" />
        <circle cx="27" cy="37" r="3.6" fill="currentColor" stroke="none" />
        <path d="M34.18 17.27 A21 21 0 0 1 47.19 31.21" strokeWidth="4" />
        <path d="M35.5 10.85 A27.5 27.5 0 0 1 53.68 30.35" strokeWidth="3.4" />
      </g>
    </svg>
  );
}
