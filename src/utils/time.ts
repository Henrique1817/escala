export function parseTimeToMinutes(time: string): number {
  if (!time || !time.includes(':')) return 0;
  const [h, m] = time.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function formatMinutesToTime(minutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(minutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatMinutesToDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return `${h}h${String(m).padStart(2, '0')}`;
}

/** Entrada · almoço · saída para exibição (respeita o horário cadastrado). */
export function formatShiftParts(shift: {
  start?: string;
  lunchStart?: string;
  lunchEnd?: string;
  end?: string;
} | null | undefined): {
  entrada: string;
  almoco: string | null;
  saida: string;
  short: string;
  full: string;
} | null {
  if (!shift?.start || !shift?.end) return null;
  const hasLunch = Boolean(
    shift.lunchStart &&
      shift.lunchEnd &&
      parseTimeToMinutes(shift.lunchEnd) > parseTimeToMinutes(shift.lunchStart)
  );
  const almoco = hasLunch
    ? `${shift.lunchStart}–${shift.lunchEnd}`
    : null;
  return {
    entrada: shift.start,
    almoco,
    saida: shift.end,
    short: almoco
      ? `${shift.start} · ${almoco} · ${shift.end}`
      : `${shift.start}–${shift.end}`,
    full: almoco
      ? `Entrada ${shift.start} · Almoço ${almoco} · Saída ${shift.end}`
      : `Entrada ${shift.start} · Saída ${shift.end}`,
  };
}

export function formatMinutesToColonDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return `${h}:${String(m).padStart(2, '0')}`;
}

export function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(value);
}

export const WEEKDAY_INITIALS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
export const WEEKDAY_NAMES = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
];

export const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export function getDaysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

/**
 * Dia em que a escala do mês começa a ser gerada/exibida.
 * Dezembro (mês 11) inicia no dia 16; demais meses começam no dia 1.
 */
export function getScheduleStartDay(_year: number, monthIndex: number): number {
  return monthIndex === 11 ? 16 : 1;
}

/** Lista dos dias do mês incluídos na escala (ex.: dez → 16..31). */
export function getScheduleDays(
  year: number,
  monthIndex: number
): number[] {
  const start = getScheduleStartDay(year, monthIndex);
  const end = getDaysInMonth(year, monthIndex);
  const days: number[] = [];
  for (let d = start; d <= end; d++) days.push(d);
  return days;
}

export function getDayOfWeek(year: number, monthIndex: number, day: number): number {
  return new Date(year, monthIndex, day).getDay();
}

/**
 * Índice da semana domingo→sábado (0 = semana que contém o dia 1 do mês).
 * Assim a 2ª folga rotativa só muda no domingo seguinte — nunca no meio da semana.
 */
export function getSundayWeekIndexInMonth(
  year: number,
  monthIndex: number,
  day: number
): number {
  const dow = getDayOfWeek(year, monthIndex, day); // 0=Dom … 6=Sáb
  // Dia do mês do domingo desta semana (pode ser ≤ 0 se a semana começou no mês anterior)
  const sundayOfWeek = day - dow;
  const firstDow = getDayOfWeek(year, monthIndex, 1);
  const firstSunday = 1 - firstDow; // domingo da semana do dia 1
  return Math.floor((sundayOfWeek - firstSunday) / 7);
}
