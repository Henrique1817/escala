import {
  Cargo,
  Employee,
  Setor,
  ShiftWindow,
  StoreConfig,
  WorkTurno,
} from '../types/schedule';
import { formatMinutesToTime, parseTimeToMinutes } from '../utils/time';
import { getWorkedMinutes } from './scheduleEngine';

export type AiBand = 'morning' | 'afternoon';

export interface AiEmployeeAssignment {
  employeeId: string;
  band: AiBand;
  /** Segunda folga 5x2 (1=Seg … 6=Sáb). Domingo (0) é sempre folga. */
  secondRestDay: number;
  weekdayShift: ShiftWindow;
  saturdayShift?: ShiftWindow;
}

export interface AiSchedulePlan {
  rationale: string;
  assignments: AiEmployeeAssignment[];
}

/** 8h24 úteis por dia → 42h/semana em 5 dias */
export const TARGET_DAILY_WORK_MIN = 8 * 60 + 24; // 504

/** Almoço: manhã 1h20 · tarde 1h */
export const LUNCH_MIN_BY_BAND: Record<AiBand, number> = {
  morning: 80,
  afternoon: 60,
};

export function bandFromTurno(turno?: WorkTurno): AiBand {
  return turno === 'tarde' ? 'afternoon' : 'morning';
}

export function turnoFromBand(band: AiBand): WorkTurno {
  return band === 'afternoon' ? 'tarde' : 'manha';
}

export function inferTurnoFromShift(
  start: string,
  store: StoreConfig
): WorkTurno {
  const startMin = parseTimeToMinutes(start);
  const open = parseTimeToMinutes(store.openTime);
  const mid = (open + parseTimeToMinutes(store.closeTime)) / 2;
  return startMin < mid - 60 ? 'manha' : 'tarde';
}

/**
 * Turno canônico:
 * - Manhã: abre às 07:50, 8h24 úteis + 1h20 almoço → sai 17:34
 * - Tarde: fecha às 21:00, 8h24 úteis + 1h almoço → entra 11:36
 */
export function buildBandShift(
  band: AiBand,
  store: StoreConfig,
  forSaturday = false
): ShiftWindow {
  const open = parseTimeToMinutes(
    forSaturday ? store.saturdayOpenTime ?? '09:00' : store.openTime
  );
  const close = parseTimeToMinutes(
    forSaturday ? store.saturdayCloseTime ?? '20:00' : store.closeTime
  );
  const lunchDur = forSaturday ? 0 : LUNCH_MIN_BY_BAND[band];
  const span = TARGET_DAILY_WORK_MIN + lunchDur;

  if (band === 'morning') {
    const start = open;
    const end = Math.min(close, start + span);
    if (lunchDur <= 0) {
      return {
        start: formatMinutesToTime(start),
        lunchStart: '',
        lunchEnd: '',
        end: formatMinutesToTime(end),
      };
    }
    // Almoço manhã centrado: preferência 12:00–13:20 quando cabe
    let lunchStart = parseTimeToMinutes('12:00');
    if (lunchStart <= start || lunchStart + lunchDur >= end) {
      lunchStart = start + Math.floor((end - start - lunchDur) / 2);
    }
    return {
      start: formatMinutesToTime(start),
      lunchStart: formatMinutesToTime(lunchStart),
      lunchEnd: formatMinutesToTime(lunchStart + lunchDur),
      end: formatMinutesToTime(end),
    };
  }

  const end = close;
  const start = Math.max(open, end - span);
  if (lunchDur <= 0) {
    return {
      start: formatMinutesToTime(start),
      lunchStart: '',
      lunchEnd: '',
      end: formatMinutesToTime(end),
    };
  }
  // Almoço tarde: preferência 16:00–17:00 quando cabe
  let lunchStart = parseTimeToMinutes('16:00');
  if (lunchStart <= start || lunchStart + lunchDur >= end) {
    lunchStart = start + Math.floor((end - start - lunchDur) / 2);
  }
  return {
    start: formatMinutesToTime(start),
    lunchStart: formatMinutesToTime(lunchStart),
    lunchEnd: formatMinutesToTime(lunchStart + lunchDur),
    end: formatMinutesToTime(end),
  };
}

/** Sempre força o bloco canônico do turno (8h24 + almoço correto). */
export function normalizeShiftTo42hDay(
  _shift: ShiftWindow,
  band: AiBand,
  store: StoreConfig,
  forSaturday = false
): ShiftWindow {
  return buildBandShift(band, store, forSaturday);
}

export function applyAiSchedulePlan(
  employees: Employee[],
  plan: AiSchedulePlan,
  store: StoreConfig
): Employee[] {
  const byId = new Map(plan.assignments.map((a) => [a.employeeId, a]));

  return employees.map((emp) => {
    const a = byId.get(emp.id);
    if (!a) return emp;

    const second = Math.min(6, Math.max(1, Math.round(a.secondRestDay)));
    const band = a.band;
    const weekday = buildBandShift(band, store, false);
    const saturday = buildBandShift(band, store, true);
    const turno = turnoFromBand(band);

    return {
      ...emp,
      turno,
      restDays5x2: [0, second] as [number, number],
      restMode: 'fixa',
      shiftCode: band === 'morning' ? '1' : '2',
      optimizedShift5x2: weekday,
      current6x1: {
        ...weekday,
        weeklyHours: 42,
        restDayOfWeek: second,
        saturday,
      },
    };
  });
}

export function buildAiSchedulePromptPayload(params: {
  year: number;
  monthIndex: number;
  store: StoreConfig;
  cargos: Cargo[];
  setores: Setor[];
  employees: Employee[];
}) {
  const { year, monthIndex, store, cargos, setores, employees } = params;
  const fixed = employees.filter(
    (e) => !(e.contractType === 'PJ' && e.pjNoFixedSchedule)
  );

  const morningExample = buildBandShift('morning', store, false);
  const afternoonExample = buildBandShift('afternoon', store, false);

  return {
    rules: {
      weeklyHoursTarget: 42,
      dailyWorkedMinutesTarget: TARGET_DAILY_WORK_MIN,
      dailyWorkedLabel: '8h24',
      storeOpen: store.openTime,
      storeClose: store.closeTime,
      sundayAlwaysOff: true,
      secondRestDayMustBeMondayToSaturday: true,
      morning: {
        band: 'morning',
        lunchMinutes: LUNCH_MIN_BY_BAND.morning,
        lunchLabel: '1h20',
        mustCoverOpening: true,
        exampleShift: morningExample,
        workedCheck: getWorkedMinutes(morningExample),
      },
      afternoon: {
        band: 'afternoon',
        lunchMinutes: LUNCH_MIN_BY_BAND.afternoon,
        lunchLabel: '1h00',
        mustCoverClosing: true,
        exampleShift: afternoonExample,
        workedCheck: getWorkedMinutes(afternoonExample),
      },
      goals: [
        'Cada funcionário trabalha exatamente 8h24 úteis por dia (42h/semana em 5 dias).',
        'Manhã: almoço 1h20; cobre a abertura (07:50).',
        'Tarde: almoço 1h00; cobre o fechamento (21:00).',
        'Use os exampleShift fornecidos (ou equivalentes com os mesmos minutos úteis/almoço).',
        'Respeite o campo turno preferido do funcionário quando existir; só mude se for necessário para cobertura.',
        'Defina a melhor 2ª folga (seg–sáb), espalhando por cargo.',
        'Domingo é sempre folga.',
        'REGRA CRÍTICA: farmacêutico no turno cobre vários cargos ao mesmo tempo (balconista, atendente 1/2, caixa e demais essenciais). Com farmacêutico presente, não trate falta desses cargos como lacuna crítica — priorize manter farmacêutico na loja o dia todo (exceto domingo).',
      ],
    },
    month: { year, monthIndex },
    cargos: cargos.map((c) => ({
      id: c.id,
      name: c.name,
      requiredWhileOpen: c.requiredWhileOpen,
      requiredDailyMin: c.requiredDailyMin ?? 0,
      setor: setores.find((s) => s.id === c.setorId)?.name ?? '',
    })),
    employees: fixed.map((e) => {
      const inferred =
        e.turno ?? inferTurnoFromShift(e.current6x1.start, store);
      return {
        id: e.id,
        name: e.name,
        cargoId: e.cargoId,
        cargoName: cargos.find((c) => c.id === e.cargoId)?.name ?? '',
        contractType: e.contractType,
        turnoPreferido: inferred,
        bandHint: bandFromTurno(inferred),
        currentStart: e.current6x1.start,
        currentEnd: e.current6x1.end,
      };
    }),
  };
}
