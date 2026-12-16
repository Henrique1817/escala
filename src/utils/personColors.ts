export interface PersonColor {
  bg: string;
  fg: string;
  soft: string;
  border: string;
}

const PALETTE: PersonColor[] = [
  { bg: '#F59E0B', fg: '#78350F', soft: '#FEF3C7', border: '#D97706' },
  { bg: '#2563EB', fg: '#1E3A8A', soft: '#DBEAFE', border: '#1D4ED8' },
  { bg: '#059669', fg: '#064E3B', soft: '#D1FAE5', border: '#047857' },
  { bg: '#DB2777', fg: '#831843', soft: '#FCE7F3', border: '#BE185D' },
  { bg: '#7C3AED', fg: '#4C1D95', soft: '#EDE9FE', border: '#6D28D9' },
  { bg: '#EA580C', fg: '#7C2D12', soft: '#FFEDD5', border: '#C2410C' },
  { bg: '#0891B2', fg: '#164E63', soft: '#CFFAFE', border: '#0E7490' },
  { bg: '#65A30D', fg: '#365314', soft: '#ECFCCB', border: '#4D7C0F' },
  { bg: '#4F46E5', fg: '#312E81', soft: '#E0E7FF', border: '#4338CA' },
  { bg: '#C026D3', fg: '#701A75', soft: '#FAE8FF', border: '#A21CAF' },
  { bg: '#0D9488', fg: '#134E4A', soft: '#CCFBF1', border: '#0F766E' },
  { bg: '#CA8A04', fg: '#713F12', soft: '#FEF9C3', border: '#A16207' },
  { bg: '#E11D48', fg: '#881337', soft: '#FFE4E6', border: '#BE123C' },
  { bg: '#0284C7', fg: '#0C4A6E', soft: '#E0F2FE', border: '#0369A1' },
  { bg: '#16A34A', fg: '#14532D', soft: '#DCFCE7', border: '#15803D' },
  { bg: '#9333EA', fg: '#581C87', soft: '#F3E8FF', border: '#7E22CE' },
  { bg: '#B45309', fg: '#7C2D12', soft: '#FED7AA', border: '#9A3412' },
  { bg: '#1E40AF', fg: '#1E3A8A', soft: '#BFDBFE', border: '#1E3A8A' },
  { bg: '#9D174D', fg: '#831843', soft: '#FBCFE8', border: '#9D174D' },
  { bg: '#115E59', fg: '#134E4A', soft: '#99F6E4', border: '#115E59' },
  { bg: '#9A3412', fg: '#7C2D12', soft: '#FDBA74', border: '#9A3412' },
  { bg: '#3730A3', fg: '#312E81', soft: '#C7D2FE', border: '#3730A3' },
  { bg: '#166534', fg: '#14532D', soft: '#BBF7D0', border: '#166534' },
  { bg: '#86198F', fg: '#701A75', soft: '#F5D0FE', border: '#86198F' },
  { bg: '#854D0E', fg: '#713F12', soft: '#FDE68A', border: '#854D0E' },
  { bg: '#075985', fg: '#0C4A6E', soft: '#BAE6FD', border: '#075985' },
  { bg: '#3F6212', fg: '#365314', soft: '#D9F99D', border: '#3F6212' },
  { bg: '#9F1239', fg: '#881337', soft: '#FECDD3', border: '#9F1239' },
];

export function personColor(
  employeeId: string,
  rosterIds: readonly string[]
): PersonColor {
  const ordered = [...new Set(rosterIds)].sort((a, b) => a.localeCompare(b));
  const index = ordered.indexOf(employeeId);
  const slot = index >= 0 ? index : hashId(employeeId);
  return PALETTE[slot % PALETTE.length];
}

export function personStripeBackground(
  colors: PersonColor[],
  tone: 'bg' | 'soft' = 'bg'
): string {
  if (colors.length === 0) return '#E2E8F0';
  const paint = (color: PersonColor) => color[tone];
  if (colors.length === 1) return paint(colors[0]);
  const step = 100 / colors.length;
  const stops = colors.flatMap((color, i) => {
    const start = (i * step).toFixed(2);
    const end = ((i + 1) * step).toFixed(2);
    const fill = paint(color);
    return [`${fill} ${start}%`, `${fill} ${end}%`];
  });
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

function hashId(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return hash;
}
