const base = { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true };
const stroke = { stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' };

export const IconLocate = () => (
  <svg {...base}><g {...stroke}><circle cx="12" cy="12" r="7" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></g></svg>
);

export const IconLocateFollow = () => (
  <svg {...base}>
    <g {...stroke}><circle cx="12" cy="12" r="7" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></g>
    <circle cx="12" cy="12" r="3.5" fill="currentColor" />
  </svg>
);

export const IconNavigate = () => (
  <svg {...base}><path d="M12 2.5 19.5 20 12 16.2 4.5 20Z" fill="currentColor" /></svg>
);

export const IconCompassNeedle = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2 15.5 12h-7Z" fill="#d93025" />
    <path d="M12 22 8.5 12h7Z" fill="#9aa0a6" />
  </svg>
);

export const IconPlus = () => (
  <svg {...base}><path d="M12 5v14M5 12h14" {...stroke} /></svg>
);

export const IconMinus = () => (
  <svg {...base}><path d="M5 12h14" {...stroke} /></svg>
);

export const IconBack = () => (
  <svg {...base}><path d="M15 5l-7 7 7 7" {...stroke} /></svg>
);

export const IconPlay = () => (
  <svg {...base}><path d="M8 5.5v13l10.5-6.5Z" fill="currentColor" /></svg>
);

export const IconStop = () => (
  <svg {...base}><rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" /></svg>
);

export const IconEye = ({ off }) => (
  <svg {...base} width="20" height="20">
    <g {...stroke}>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M3 3l18 18" />}
    </g>
  </svg>
);

export const IconPencil = () => (
  <svg {...base} width="18" height="18"><path d="M4 20h4L19 9l-4-4L4 16v4Z" {...stroke} /></svg>
);

export const IconTrash = () => (
  <svg {...base} width="18" height="18"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" {...stroke} /></svg>
);

export const IconRoute = () => (
  <svg {...base} width="40" height="40">
    <g {...stroke} strokeWidth="1.6">
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="5" r="2" />
      <path d="M8 19h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16" />
    </g>
  </svg>
);
