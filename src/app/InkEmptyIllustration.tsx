interface InkEmptyIllustrationProps {
  variant: 'trash' | 'codex' | 'inbox' | 'location';
  className?: string;
}

/**
 * 莫兰迪墨线极简空状态插画（全部使用 CSS 主题变量，自适应 8 套主题）
 */
export function InkEmptyIllustration({
  variant,
  className = 'h-16 w-20',
}: InkEmptyIllustrationProps) {
  if (variant === 'trash') {
    return (
      <svg
        viewBox="0 0 96 76"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <ellipse
          cx="48"
          cy="66"
          rx="26"
          ry="4"
          fill="var(--bg-subtle)"
        />
        <path
          d="M31 24 H65 L61 61 C60.7 63 59 64.5 57 64.5 H39 C37 64.5 35.3 63 35 61 Z"
          stroke="var(--text-muted)"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M27 24 H69 M41 24 V19 C41 17.5 42.2 16.5 43.8 16.5 H52.2 C53.8 16.5 55 17.5 55 19 V24"
          stroke="var(--text-muted)"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M42 34 V54 M48 34 V54 M54 34 V54"
          stroke="var(--border-strong)"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
        <path
          d="M68 14 C72 11 76 13 75 17 C74 20 70 20 68 18"
          stroke="var(--color-loc)"
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity="0.7"
        />
      </svg>
    );
  }

  if (variant === 'inbox') {
    return (
      <svg
        viewBox="0 0 96 76"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <ellipse cx="48" cy="65" rx="28" ry="4" fill="var(--bg-subtle)" />
        <path
          d="M22 40 L30 22 H66 L74 40 V58 C74 60.2 72.2 62 70 62 H26 C23.8 62 22 60.2 22 58 Z"
          stroke="var(--text-muted)"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M22 40 H36 L40 47 H56 L60 40 H74"
          stroke="var(--text-muted)"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M43 29 L47 33 L55 24"
          stroke="var(--color-loc)"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (variant === 'location') {
    return (
      <svg
        viewBox="0 0 96 76"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <path
          d="M14 58 Q30 48 48 56 T82 54"
          stroke="var(--border-strong)"
          strokeWidth="1.4"
          strokeDasharray="3 4"
        />
        <path
          d="M48 16 C39 16 32 23 32 32 C32 43 48 56 48 56 C48 56 64 43 64 32 C64 23 57 16 48 16 Z"
          stroke="var(--color-loc)"
          strokeWidth="1.6"
          fill="var(--color-loc-bg)"
        />
        <circle
          cx="48"
          cy="32"
          r="5"
          stroke="var(--color-loc)"
          strokeWidth="1.5"
        />
      </svg>
    );
  }

  // codex
  return (
    <svg
      viewBox="0 0 96 76"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <ellipse cx="48" cy="65" rx="28" ry="4" fill="var(--bg-subtle)" />
      <path
        d="M24 20 C24 18 26 16 28 16 H47 V58 H28 C26 58 24 56 24 54 Z"
        stroke="var(--text-muted)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M72 20 C72 18 70 16 68 16 H49 V58 H68 C70 58 72 56 72 54 Z"
        stroke="var(--text-muted)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M31 27 H41 M31 34 H41 M31 41 H38 M55 27 H65 M55 34 H65"
        stroke="var(--border-strong)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <circle cx="62" cy="44" r="3" fill="var(--color-fs)" opacity="0.7" />
    </svg>
  );
}
