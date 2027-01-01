import Link from "next/link";

/** Selective pixel-grid shield emblem derived from pixelarticons/svg/shield.svg. */
export function PixelShieldIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      <path d="M4 2h16v2H4zM2 4h2v10H2zm18 0h2v10h-2zM4 14h2v2H4zm2 2h2v2H6zm4 4h4v2h-4zm10-6h-2v2h2zm-2 2h-2v2h2zm-2 2h-2v2h2zm-6 0H8v2h2z" />
      <rect x="8" y="9" width="2" height="4" />
      <rect x="11" y="7" width="2" height="8" />
      <rect x="14" y="10" width="2" height="3" />
    </svg>
  );
}

export default function BrandMark({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="brand-link" aria-label="VoxShield AI home">
      <span className="brand-mark">
        <PixelShieldIcon size={compact ? 18 : 20} />
      </span>
      <span className="brand-name">
        <span className="brand-name-word">VoxShield</span>
        <span className="brand-name-ai">AI</span>
      </span>
    </Link>
  );
}
