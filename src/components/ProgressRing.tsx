import { useId, type ReactNode } from 'react';

interface ProgressRingProps {
  progress: number;
  size?: number;
  stroke?: number;
  children?: ReactNode;
  label?: string;
  tone?: 'accent' | 'danger' | 'sky';
}

const TONES: Record<string, [string, string, string]> = {
  accent: ['#5eead4', '#34d399', '#10b981'],
  danger: ['#fda4af', '#fb7185', '#f97316'],
  sky: ['#7dd3fc', '#38bdf8', '#6366f1'],
};

export function ProgressRing({ progress, size = 216, stroke = 14, children, label, tone = 'accent' }: ProgressRingProps) {
  const id = useId().replace(/:/g, '');
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  const colors = TONES[tone] ?? TONES.accent;

  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label ?? `${Math.round(clamped * 100)}% complete`}>
        <defs>
          <linearGradient id={`ring-${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={colors[0]} />
            <stop offset="55%" stopColor={colors[1]} />
            <stop offset="100%" stopColor={colors[2]} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--ring-track)" strokeWidth={stroke} />
        <circle
          className="ring-value"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#ring-${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ opacity: clamped > 0.002 ? 1 : 0 }}
        />
      </svg>
      <div className="ring-center">{children}</div>
    </div>
  );
}
