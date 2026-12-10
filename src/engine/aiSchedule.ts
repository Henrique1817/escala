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
  enforceSetorSecondRestSpacing,
  getWorkedMinutes,
  SECOND_REST_SETOR_GAP,
  SATURDAY_WORK_MINUTES,
} from './scheduleEngine';

export type AiBand = 'morning' | 'afternoon' | 'mid';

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

/** Almoço: manhã/intermediário 1h20 · tarde 1h */
export const LUNCH_MIN_BY_BAND: Record<AiBand, number> = {
  morning: 80,
  mid: 80,
  afternoon: 60,
};

/** Janela preferida do intermediário (referência 6x1 10h–19h). */
export const MID_WINDOW = {
  preferredStart: '10:00',
  /** Almoço fora do pico da manhã (12–13:20) e da tarde (16–17) */
  preferredLunchStart: '14:00',
  startMinAllowed: 9 * 60 + 20,
  startMaxAllowed: 10 * 60 + 40,
  endMinAllowed: 18 * 60 + 30,
  endMaxAllowed: 20 * 60 + 30,
};

export function bandFromTurno(turno?: WorkTurno): AiBand {
  if (turno === 'tarde') return 'afternoon';
  if (turno === 'intermediario') return 'mid';
  return 'morning';
}

export function turnoFromBand(band: AiBand): WorkTurno {
  if (band === 'afternoon') return 'tarde';
  if (band === 'mid') return 'intermediario';
  return 'manha';
}

export function inferTurnoFromShift(
  start: string,
  store: StoreConfig
): WorkTurno {
  const startMin = parseTimeToMinutes(start);
  const open = parseTimeToMinutes(store.openTime);
  // ~09:30–10:40 → intermediário (ex.: 10:00 da 6x1)
  if (startMin >= 9 * 60 + 30 && startMin < 11 * 60) return 'intermediario';
  const mid = (open + parseTimeToMinutes(store.closeTime)) / 2;
  return startMin < mid - 60 ? 'manha' : 'tarde';
}

/**
 * Turno canônico 5x2 (8h24 úteis):
 * - Manhã: abertura 07:50 + almoço 1h20 → ~17:34
 * - Intermediário: ~10:00 + almoço 1h20 (14:00–15:20) → ~19:44
 * - Tarde: fecha 21:00 + almoço 1h → entra ~11:36
 * - Sábado: 6h sem almoço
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

  if (band === 'mid') {
    let start = parseTimeToMinutes(MID_WINDOW.preferredStart);
    start = Math.max(open, Math.min(start, close - span));
    const end = Math.min(close, start + span);
    // Almoço intermediário: 14:00–15:20 (não coincide com manhã nem tarde)
    let lunchStart = parseTimeToMinutes(MID_WINDOW.preferredLunchStart);
    if (lunchStart <= start + 60 || lunchStart + lunchDur >= end - 60) {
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

/** Aceita horário da IA no intermediário se permanecer perto da janela 10h–19h. */
export function resolveMidWeekdayShift(
  aiShift: ShiftWindow | undefined,
  store: StoreConfig
): ShiftWindow {
  const canonical = buildBandShift('mid', store, false);
  if (!aiShift?.start || !aiShift?.end) return canonical;

  const start = parseTimeToMinutes(aiShift.start);
  const end = parseTimeToMinutes(aiShift.end);
  const lunchDur = LUNCH_MIN_BY_BAND.mid;
  const inWindow =
    start >= MID_WINDOW.startMinAllowed &&
    start <= MID_WINDOW.startMaxAllowed &&
    end >= MID_WINDOW.endMinAllowed &&
    end <= MID_WINDOW.endMaxAllowed;

  if (!inWindow) return canonical;

  // Mantém entrada da IA e força 8h24 + almoço 1h20
  const open = parseTimeToMinutes(store.openTime);
  const close = parseTimeToMinutes(store.closeTime);
  const clampedStart = Math.max(open, Math.min(start, close - (TARGET_DAILY_WORK_MIN + lunchDur)));
  const clampedEnd = Math.min(close, clampedStart + TARGET_DAILY_WORK_MIN + lunchDur);

  let lunchStart = aiShift.lunchStart
    ? parseTimeToMinutes(aiShift.lunchStart)
    : parseTimeToMinutes(MID_WINDOW.preferredLunchStart);
  // Evita almoço no mesmo bloco da manhã (12–13:20) se possível
  const morningLunch = parseTimeToMinutes('12:00');
  if (Math.abs(lunchStart - morningLunch) < 40) {
    lunchStart = parseTimeToMinutes(MID_WINDOW.preferredLunchStart);
  }
  if (lunchStart <= clampedStart + 45 || lunchStart + lunchDur >= clampedEnd - 45) {
    lunchStart = clampedStart + Math.floor((clampedEnd - clampedStart - lunchDur) / 2);
  }

  return {
    start: formatMinutesToTime(clampedStart),
    lunchStart: formatMinutesToTime(lunchStart),
    lunchEnd: formatMinutesToTime(lunchStart + lunchDur),
    end: formatMinutesToTime(clampedEnd),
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

function shiftCodeForBand(band: AiBand): string {
  if (band === 'morning') return '1';
  if (band === 'mid') return '3';
  return '2';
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

  // Preferência: intermediário não folga no mesmo dia do Atendente 1 (cobre a lacuna)
  const atendente1 = employees.find((e) => {
    const id = e.cargoId.toLowerCase();
    return (
      id === 'cargo-atendente' ||
      (/atendente/i.test(id) && !/atendente[-_ ]?[2-9]/i.test(id))
    );
  });
  const a1Assignment = atendente1 ? byId.get(atendente1.id) : undefined;
  const a1Second = a1Assignment
    ? Math.min(6, Math.max(1, Math.round(a1Assignment.secondRestDay)))
    : undefined;

  const preferredSeconds = new Map<string, number>();
  const mapped = employees.map((emp) => {
    // PJ flexível: horário vem dos overrides do dia — IA não mexe
    if (emp.contractType === 'PJ' && emp.pjNoFixedSchedule) return emp;

    const a = byId.get(emp.id);
    if (!a) return emp;

    let second = Math.min(6, Math.max(1, Math.round(a.secondRestDay)));
    // Respeita turno preferido intermediário mesmo se a IA mandar morning/afternoon
    const preferredBand = emp.turno
      ? bandFromTurno(emp.turno)
      : (a.band as AiBand);
    const band: AiBand =
      emp.turno === 'intermediario'
        ? 'mid'
        : a.band === 'mid' || a.band === 'morning' || a.band === 'afternoon'
          ? a.band
          : preferredBand;

    if (band === 'mid' && a1Second != null && second === a1Second) {
      // Empurra 2 dias para cobrir a folga do Atendente 1
      second = ((a1Second - 1 + SECOND_REST_SETOR_GAP) % 6) + 1;
    }

    preferredSeconds.set(emp.id, second);

    const weekday =
      band === 'mid'
        ? resolveMidWeekdayShift(a.weekdayShift, store)
        : buildBandShift(band, store, false);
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
      // Identidade 100% travada — IA nunca muda cargo/setor/nome/contrato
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
      shiftCode: shiftCodeForBand(band),
      // 5x2 fica só em optimizedShift5x2 — NÃO apaga o horário 6x1 cadastrado
      optimizedShift5x2: weekday,
      current6x1: {
        ...emp.current6x1,
        saturday: emp.current6x1.saturday ?? saturday,
      },
    };
  });

  return enforceSetorSecondRestSpacing(mapped, preferredSeconds);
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
  const midExample = buildBandShift('mid', store, false);
  const afternoonExample = buildBandShift('afternoon', store, false);
  const saturdayMorning = buildBandShift('morning', store, true);
  const saturdayMid = buildBandShift('mid', store, true);
  const saturdayAfternoon = buildBandShift('afternoon', store, true);

  const atendente1Ids = fixed
    .filter((e) => {
      const name = cargos.find((c) => c.id === e.cargoId)?.name ?? '';
      return /atendente\s*1?$/i.test(name.trim()) || /^atendente$/i.test(name.trim());
    })
    .map((e) => e.id);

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
      mid: {
        band: 'mid',
        lunchMinutes: LUNCH_MIN_BY_BAND.mid,
        lunchLabel: '1h20',
        windowHint: 'perto de 10:00–19:00 (referência 6x1)',
        exampleShift: midExample,
        saturdayExampleShift: saturdayMid,
        workedCheck: getWorkedMinutes(midExample),
        role: 'Cobre lacunas do Atendente 1 (trabalha no dia em que o Atendente 1 folga).',
        lunchHint:
          'Almoço ~14:00–15:20 para não coincidir com manhã (12:00–13:20) nem tarde (16:00–17:00) — sempre haver atendente na farmácia.',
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
        'Intermediário (band=mid): janela perto de 10:00–19:00, almoço 1h20 (~14:00–15:20); 8h24 úteis.',
        'Tarde: almoço 1h00; cobre o fechamento (21:00).',
        'Use os exampleShift fornecidos (ou equivalentes com os mesmos minutos úteis/almoço).',
        'Respeite o campo turno preferido do funcionário quando existir; só mude se for necessário para cobertura.',
        'INTERMEDIÁRIO: quem tem turnoPreferido=intermediario DEVE receber band=mid. Adeque o horário sem fugir da janela ~10h–19h.',
        'INTERMEDIÁRIO: a 2ª folga NÃO pode ser no mesmo dia do Atendente 1 — ele cobre a lacuna do Atendente 1.',
        `Defina a 2ª folga (seg–sáb) com espaçamento de pelo menos ${SECOND_REST_SETOR_GAP} dias entre pessoas do MESMO SETOR. Domingo continua fixo.`,
        'Domingo é sempre folga.',
        'PROIBIDO: alterar cargo, setor, nome ou contrato; inventar ou remover funcionários; devolver IDs que não estão na lista.',
        'Só escolha band (morning/mid/afternoon), secondRestDay e horários canônicos para os employeeId já existentes.',
        `SÁBADO: jornada de exatamente ${SATURDAY_WORK_MINUTES} min (6h), sem almoço.`,
        'REGRA CRÍTICA: farmacêutico no turno cobre vários cargos ao mesmo tempo (balconista, atendente 1/2, caixa e demais essenciais).',
      ],
      atendente1EmployeeIds: atendente1Ids,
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
