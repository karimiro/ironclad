import { useId } from 'react';

export function LogoMark({ size = 38 }: { size?: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="logo-mark">
      <defs>
        <linearGradient id={`lg-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7ff0dd" />
          <stop offset="0.5" stopColor="#34d399" />
          <stop offset="1" stopColor="#0d9488" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill="#0a1626" />
      <circle cx="32" cy="30" r="26" fill="#34d399" opacity="0.12" />
      <path d="M32 11 L50 18 V34 C50 45 42 51 32 55 C22 51 14 45 14 34 V18 Z" fill={`url(#lg-${id})`} />
      <path
        d="M24 33 L30 39 L41 26.5"
        fill="none"
        stroke="#04231b"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Brand({ subtitle = true }: { subtitle?: boolean }) {
  return (
    <span className="brand">
      <LogoMark size={40} />
      <span className="brand-text">
        <span className="brand-name">Ironclad</span>
        {subtitle && <span className="brand-sub">NoFap Tracker</span>}
      </span>
    </span>
  );
}
