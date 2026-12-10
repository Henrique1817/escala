import {
  Cargo,
  Employee,
  Setor,
  ShiftWindow,
  StoreConfig,
  WorkTurno,
} from '../types/schedule';
import { formatMinutesToTime, parseTimeToMinutes } from '../utils/time';
import {
  buildSaturdayBandShift,
  getWorkedMinutes,
  SATURDAY_WORK_MINUTES,
} from './scheduleEngine';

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
 * - Sábado: só 6h (manhã 08:00–14:00 · tarde 14:00–20:00), sem almoço
 */
export function buildBandShift(
  band: AiBand,
  store: StoreConfig,
  forSaturday = false
): ShiftWindow {
  if (forSaturday) {
    return buildSaturdayBandShift(band, store);
  }

  const open = parseTimeToMinutes(store.openTime);
  const close = parseTimeToMinutes(store.closeTime);
  const lunchDur = LUNCH_MIN_BY_BAND[band];
  const span = TARGET_DAILY_WORK_MIN + lunchDur;

  if (band === 'morning') {
    const start = open;
    const end = Math.min(close, start + span);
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

/**
 * Aplica só turno / folgas / horários da IA.
 * Nunca muda cargo, setor, nome, contrato nem a lista de funcionários.
 */
export function applyAiSchedulePlan(
  employees: Employee[],
  plan: AiSchedulePlan,
  store: StoreConfig
): Employee[] {
  const byId = new Map(plan.assignments.map((a) => [a.employeeId, a]));

  return employees.map((emp) => {
    // PJ flexível: horário vem dos overrides do dia — IA não mexe
    if (emp.contractType === 'PJ' && emp.pjNoFixedSchedule) return emp;

    const a = byId.get(emp.id);
    if (!a) return emp;

    const second = Math.min(6, Math.max(1, Math.round(a.secondRestDay)));
    const band = a.band;
    const weekday = buildBandShift(band, store, false);
    // Mantém sábado cadastrado (6h); se não houver, aplica o bloco canônico do turno
    const saturday =
      emp.current6x1.saturday?.start && emp.current6x1.saturday?.end
        ? {
            start: emp.current6x1.saturday.start,
            lunchStart: emp.current6x1.saturday.lunchStart || '',
            lunchEnd: emp.current6x1.saturday.lunchEnd || '',
            end: emp.current6x1.saturday.end,
          }
        : buildBandShift(band, store, true);
    const turno = turnoFromBand(band);

    return {
      ...emp,
      // Identidade travada (mesmo se o spread viesse alterado no futuro)
      id: emp.id,
      name: emp.name,
      cargoId: emp.cargoId,
      setorId: emp.setorId,
      contractType: emp.contractType,
      salary: emp.salary,
      cltChargesPct: emp.cltChargesPct,
      pjCanCoverCargoIds: emp.pjCanCoverCargoIds,
      pjNoFixedSchedule: emp.pjNoFixedSchedule,
      pjAvailability: emp.pjAvailability,
      pjHourlyRate: emp.pjHourlyRate,
      allowOvertime: emp.allowOvertime,
      turno,
      restDays5x2: [0, second] as [number, number],
      restMode: 'fixa' as const,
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
  const saturdayMorning = buildBandShift('morning', store, true);
  const saturdayAfternoon = buildBandShift('afternoon', store, true);

  return {
    rules: {
      weeklyHoursTarget: 42,
      dailyWorkedMinutesTarget: TARGET_DAILY_WORK_MIN,
      dailyWorkedLabel: '8h24',
      saturdayWorkedMinutes: SATURDAY_WORK_MINUTES,
      saturdayWorkedLabel: '6h',
      storeOpen: store.openTime,
      storeClose: store.closeTime,
      saturdayOpen: store.saturdayOpenTime ?? '08:00',
      saturdayClose: store.saturdayCloseTime ?? '20:00',
      sundayAlwaysOff: true,
      secondRestDayMustBeMondayToSaturday: true,
      morning: {
        band: 'morning',
        lunchMinutes: LUNCH_MIN_BY_BAND.morning,
        lunchLabel: '1h20',
        mustCoverOpening: true,
        exampleShift: morningExample,
        saturdayExampleShift: saturdayMorning,
        workedCheck: getWorkedMinutes(morningExample),
      },
      afternoon: {
        band: 'afternoon',
        lunchMinutes: LUNCH_MIN_BY_BAND.afternoon,
        lunchLabel: '1h00',
        mustCoverClosing: true,
        exampleShift: afternoonExample,
        saturdayExampleShift: saturdayAfternoon,
        workedCheck: getWorkedMinutes(afternoonExample),
      },
      goals: [
        'Cada funcionário trabalha exatamente 8h24 úteis por dia (42h/semana em 5 dias).',
        'Manhã: almoço 1h20; cobre a abertura (07:50).',
        'Tarde: almoço 1h00; cobre o fechamento (21:00).',
        'Use os exampleShift fornecidos (ou equivalentes com os mesmos minutos úteis/almoço).',
        'Respeite o campo turno preferido do funcionário quando existir; só mude se for necessário para cobertura.',
        'Defina a melhor 2ª folga (seg–sáb), espalhando por cargo (sem mudar o cargo de ninguém).',
        'Domingo é sempre folga.',
        'PROIBIDO: alterar cargo, setor, nome ou contrato; inventar ou remover funcionários; devolver IDs que não estão na lista.',
        'Só escolha band (morning/afternoon), secondRestDay e horários canônicos para os employeeId já existentes.',
        `SÁBADO: jornada de exatamente ${SATURDAY_WORK_MINUTES} min (6h), sem almoço — manhã tipicamente 08:00–14:00, tarde 14:00–20:00. Não use 8h24 no sábado.`,
        'REGRA CRÍTICA: farmacêutico no turno cobre vários cargos ao mesmo tempo (balconista, atendente 1/2, caixa e demais essenciais). Com farmacêutico presente, não trate falta desses cargos como lacuna crítica — priorize manter farmacêutico na loja o dia todo (exceto domingo).',
      ],
      lockedFields: {
        cargoId: 'imutável',
        setorId: 'imutável',
        employeeList: 'imutável — não adicionar nem remover',
        saturdayHours: 'respeitar 6h cadastradas por pessoa',
      },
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
