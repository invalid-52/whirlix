export function WhirlixMark({ size = 28, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect x="1.5" y="1.5" width="61" height="61" rx="15.5" fill="var(--bg-surface)" stroke="var(--border-default)" strokeWidth="2" />
      <g transform="translate(7 11)">
        <path
          d="M5 8 L15 31 L25 15 L35 31 L45 8"
          fill="none"
          stroke="var(--accent-primary)"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="25" cy="5" r="2.4" fill="var(--accent-secondary)" />
      </g>
    </svg>
  )
}

export function IconSvg({ name, size = 16, className = '' }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    className,
    'aria-hidden': true,
  }

  switch (name) {
    case 'wheel':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="2.5" />
          <path d="M12 3v6.5M19.8 7.5l-5.6 3.2M19.8 16.5l-5.6-3.2M12 21v-6.5M4.2 16.5l5.6-3.2M4.2 7.5l5.6 3.2" />
        </svg>
      )
    case 'duel':
      return (
        <svg {...common}>
          <path d="M4 5h8v5h5v4h-5v5H4M17 12h4" />
          <path d="M4 3v4M4 17v4" />
        </svg>
      )
    case 'zap':
      return (
        <svg {...common}>
          <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" />
        </svg>
      )
    case 'coin':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v10M9.5 9.5h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4" />
        </svg>
      )
    case 'dice':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <circle cx="9" cy="9" r="0.9" fill="currentColor" />
          <circle cx="15" cy="9" r="0.9" fill="currentColor" />
          <circle cx="12" cy="12" r="0.9" fill="currentColor" />
          <circle cx="9" cy="15" r="0.9" fill="currentColor" />
          <circle cx="15" cy="15" r="0.9" fill="currentColor" />
        </svg>
      )
    case 'numbers':
      return (
        <svg {...common}>
          <path d="M8 4 6 20M17 4l-2 16M4 9h16M3 15h16" />
        </svg>
      )
    case 'cards':
      return (
        <svg {...common}>
          <rect x="7" y="4" width="12" height="16" rx="2" />
          <path d="M4 7v11a2 2 0 0 0 2 2h9" />
        </svg>
      )
    case 'shuffle':
      return (
        <svg {...common}>
          <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
        </svg>
      )
    case 'teams':
      return (
        <svg {...common}>
          <circle cx="9" cy="7" r="3" />
          <path d="M3 20v-1a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v1" />
          <circle cx="17" cy="8" r="2.5" />
          <path d="M17 14a4 4 0 0 1 4 4v2" />
        </svg>
      )
    case 'matrix':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
        </svg>
      )
    case 'palette':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <circle cx="9" cy="9" r="1.2" fill="currentColor" />
          <circle cx="14.5" cy="9" r="1.2" fill="currentColor" />
          <circle cx="8.5" cy="14" r="1.2" fill="currentColor" />
          <path d="M14 14.5a2 2 0 0 1 2-2h2" />
        </svg>
      )
    case 'command':
      return (
        <svg {...common}>
          <path d="M9 9h6v6H9zM9 9V6a2 2 0 1 0-2 2h2M15 9V6a2 2 0 1 1 2 2h-2M15 15v3a2 2 0 1 0 2-2h-2M9 15v3a2 2 0 1 1-2-2h2" />
        </svg>
      )
    case 'star':
      return (
        <svg {...common}>
          <polygon points="12 3 14.9 8.9 21.4 9.8 16.7 14.4 17.8 20.9 12 17.8 6.2 20.9 7.3 14.4 2.6 9.8 9.1 8.9 12 3" />
        </svg>
      )
    case 'plus':
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      )
    case 'trash':
      return (
        <svg {...common}>
          <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
        </svg>
      )
    case 'copy':
      return (
        <svg {...common}>
          <rect x="9" y="9" width="12" height="12" rx="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      )
    case 'undo':
      return (
        <svg {...common}>
          <path d="M9 14 4 9l5-5" />
          <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
        </svg>
      )
    case 'redo':
      return (
        <svg {...common}>
          <path d="m15 14 5-5-5-5" />
          <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
        </svg>
      )
    case 'share':
      return (
        <svg {...common}>
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="M8.6 13.5 15.4 17.5M15.4 6.5 8.6 10.5" />
        </svg>
      )
    case 'expand':
      return (
        <svg {...common}>
          <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
        </svg>
      )
    case 'close':
      return (
        <svg {...common}>
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      )
    case 'up':
      return (
        <svg {...common}>
          <path d="m18 15-6-6-6 6" />
        </svg>
      )
    case 'down':
      return (
        <svg {...common}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      )
    case 'chart':
      return (
        <svg {...common}>
          <path d="M3 3v18h18" />
          <path d="M7 16v-5M12 16V7M17 16v-8" />
        </svg>
      )
    case 'download':
      return (
        <svg {...common}>
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
        </svg>
      )
    case 'upload':
      return (
        <svg {...common}>
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />
        </svg>
      )
    case 'menu':
      return (
        <svg {...common}>
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      )
    case 'workout':
      return (
        <svg {...common}>
          <path d="M5 9v6M3 11v2M9 7v10M15 7v10M19 9v6M21 11v2M9 12h6" />
        </svg>
      )
    case 'sliders':
      return (
        <svg {...common}>
          <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
        </svg>
      )
    case 'save':
      return (
        <svg {...common}>
          <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z" />
          <path d="M17 21v-8H7v8M7 3v5h8" />
        </svg>
      )
    case 'keyboard':
      return (
        <svg {...common}>
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M8 16h8" />
        </svg>
      )
    default:
      return null
  }
}
