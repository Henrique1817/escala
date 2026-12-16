import {
  Cargo,
  Employee,
  ScheduleMode,
  Setor,
  ShiftWindow,
  StoreConfig,
  WorkTurno,
  isNineHourFiveByTwo,
} from '../types/schedule';
import { formatMinutesToTime, parseTimeToMinutes } from '../utils/time';
import {
  buildSaturdayBandShift,
  clampSecondRestDay,
  enforceSetorSecondRestSpacing,
  getSecondRestDayPool,
  getWorkedMinutes,
  resolveSaturdayShift,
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

/** 8h24 úteis por dia → 42h/semana em 5 dias (modo 5x2 clássico) */
export const TARGET_DAILY_WORK_MIN = 8 * 60 + 24; // 504

/** 9h úteis por dia → 42h/semana com 4 dias + sábado 6h (modo 5x2_9h) */
export const TARGET_DAILY_WORK_MIN_9H = 9 * 60; // 540

export function dailyWorkMinutesForMode(mode: ScheduleMode = '5x2'): number {
  return isNineHourFiveByTwo(mode)
    ? TARGET_DAILY_WORK_MIN_9H
    : TARGET_DAILY_WORK_MIN;
}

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
  forSaturday = false,
  dailyWorkMin: number = TARGET_DAILY_WORK_MIN
): ShiftWindow {
  if (forSaturday) {
    return buildSaturdayBandShift(band, store);
  }

  const open = parseTimeToMinutes(store.openTime);
  const close = parseTimeToMinutes(store.closeTime);
  const lunchDur = LUNCH_MIN_BY_BAND[band];
  const span = dailyWorkMin + lunchDur;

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
  store: StoreConfig,
  dailyWorkMin: number = TARGET_DAILY_WORK_MIN
): ShiftWindow {
  const canonical = buildBandShift('mid', store, false, dailyWorkMin);
  if (!aiShift?.start || !aiShift?.end) return canonical;

  const start = parseTimeToMinutes(aiShift.start);
  const end = parseTimeToMinutes(aiShift.end);
  const lunchDur = LUNCH_MIN_BY_BAND.mid;
  const endMinAllowed =
    dailyWorkMin >= TARGET_DAILY_WORK_MIN_9H
      ? 19 * 60
      : MID_WINDOW.endMinAllowed;
  const endMaxAllowed =
    dailyWorkMin >= TARGET_DAILY_WORK_MIN_9H
      ? 21 * 60 + 30
      : MID_WINDOW.endMaxAllowed;
  const inWindow =
    start >= MID_WINDOW.startMinAllowed &&
    start <= MID_WINDOW.startMaxAllowed &&
    end >= endMinAllowed &&
    end <= endMaxAllowed;

  if (!inWindow) return canonical;

  // Mantém entrada da IA e força jornada diária + almoço 1h20
  const open = parseTimeToMinutes(store.openTime);
  const close = parseTimeToMinutes(store.closeTime);
  const clampedStart = Math.max(
    open,
    Math.min(start, close - (dailyWorkMin + lunchDur))
  );
  const clampedEnd = Math.min(
    close,
    clampedStart + dailyWorkMin + lunchDur
  );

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

/** Sempre força o bloco canônico do turno (8h24 ou 9h + almoço correto). */
export function normalizeShiftTo42hDay(
  _shift: ShiftWindow,
  band: AiBand,
  store: StoreConfig,
  forSaturday = false,
  dailyWorkMin: number = TARGET_DAILY_WORK_MIN
): ShiftWindow {
  return buildBandShift(band, store, forSaturday, dailyWorkMin);
}

/**
 * Ajusta a jornada para N minutos úteis preservando entrada e almoço cadastrados.
 * Só recalcula a saída (e desloca almoço se ficar inválido).
 */
export function adaptShiftToDailyWorkMin(
  prev: ShiftWindow,
  store: StoreConfig,
  dailyWorkMin: number,
  band: AiBand = 'morning'
): ShiftWindow {
  const open = parseTimeToMinutes(store.openTime);
  const close = parseTimeToMinutes(store.closeTime);
  const lunchDur = LUNCH_MIN_BY_BAND[band];

  let start = parseTimeToMinutes(prev.start || store.openTime);
  start = Math.max(open, Math.min(start, close - 60));

  let lunchStart = prev.lunchStart
    ? parseTimeToMinutes(prev.lunchStart)
    : -1;
  let lunchEnd = prev.lunchEnd ? parseTimeToMinutes(prev.lunchEnd) : -1;
  const hasLunch = lunchEnd > lunchStart && lunchStart > 0;
  const useLunchDur = hasLunch ? lunchEnd - lunchStart : lunchDur;

  let end = start + dailyWorkMin + (hasLunch || lunchDur > 0 ? useLunchDur : 0);
  if (end > close) {
    end = close;
    start = Math.max(open, end - dailyWorkMin - useLunchDur);
  }

  if (hasLunch) {
    if (lunchStart <= start + 30 || lunchEnd >= end - 30) {
      lunchStart = start + Math.floor((end - start - useLunchDur) / 2);
      lunchEnd = lunchStart + useLunchDur;
    }
    return {
      start: formatMinutesToTime(start),
      lunchStart: formatMinutesToTime(lunchStart),
      lunchEnd: formatMinutesToTime(lunchEnd),
      end: formatMinutesToTime(end),
    };
  }

  // Sem almoço no cadastro: usa almoço canônico do turno
  const canonical = buildBandShift(band, store, false, dailyWorkMin);
  return {
    start: formatMinutesToTime(start),
    lunchStart: canonical.lunchStart,
    lunchEnd: canonical.lunchEnd,
    end: formatMinutesToTime(
      Math.min(
        close,
        start +
          dailyWorkMin +
          (parseTimeToMinutes(canonical.lunchEnd) -
            parseTimeToMinutes(canonical.lunchStart))
      )
    ),
  };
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
  store: StoreConfig,
  mode: ScheduleMode = '5x2'
): Employee[] {
  const byId = new Map(plan.assignments.map((a) => [a.employeeId, a]));
  const pool = getSecondRestDayPool(mode);
  const dailyWorkMin = dailyWorkMinutesForMode(mode);
  const poolLen = pool.length;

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
    ? clampSecondRestDay(Math.round(a1Assignment.secondRestDay), mode)
    : undefined;

  const preferredSeconds = new Map<string, number>();
  const mapped = employees.map((emp) => {
    // PJ: horário/almoço vêm do cadastro ou overrides — IA nunca mexe
    if (emp.contractType === 'PJ') return emp;

    const a = byId.get(emp.id);
    if (!a) return emp;

    let second = clampSecondRestDay(Math.round(a.secondRestDay), mode);
    // Turno cadastrado é lei: IA não troca manhã/intermediário/tarde
    const band: AiBand = emp.turno
      ? bandFromTurno(emp.turno)
      : a.band === 'mid' || a.band === 'morning' || a.band === 'afternoon'
        ? a.band
        : bandFromTurno(inferTurnoFromShift(emp.current6x1.start, store));

    if (band === 'mid' && a1Second != null && second === a1Second) {
      // Empurra gap dias no pool para cobrir a folga do Atendente 1
      const idx = Math.max(0, pool.indexOf(a1Second));
      second = pool[(idx + SECOND_REST_SETOR_GAP) % poolLen] ?? second;
    }

    preferredSeconds.set(emp.id, second);

    // Horário canônico do turno; preserva almoço já cadastrado se couber na jornada
    const weekday = buildBandShift(band, store, false, dailyWorkMin);
    const prevShift = emp.optimizedShift5x2 ?? emp.current6x1;
    if (prevShift?.lunchStart && prevShift?.lunchEnd) {
      const ls = parseTimeToMinutes(prevShift.lunchStart);
      const le = parseTimeToMinutes(prevShift.lunchEnd);
      const s = parseTimeToMinutes(weekday.start);
      const e = parseTimeToMinutes(weekday.end);
      if (ls > s + 30 && le < e - 30 && le > ls) {
        weekday.lunchStart = prevShift.lunchStart;
        weekday.lunchEnd = prevShift.lunchEnd;
      }
    }
    const turno = emp.turno ?? turnoFromBand(band);
    const saturday = resolveSaturdayShift({ ...emp, turno }, store);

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
      isSimulatedHire: emp.isSimulatedHire,
      turno,
      restDays5x2: [0, second] as [number, number],
      // Folgas 5x2 sempre rotativas (mesma semente/espaçamento em 8h24 e 9h)
      restMode: 'rotativa' as const,
      shiftCode: emp.shiftCode || shiftCodeForBand(band),
      // 5x2 fica só em optimizedShift5x2 — NÃO apaga o horário 6x1 cadastrado
      optimizedShift5x2: weekday,
      current6x1: {
        ...emp.current6x1,
        saturday,
      },
    };
  });

  return enforceSetorSecondRestSpacing(mapped, preferredSeconds, mode);
}

export function buildAiSchedulePromptPayload(params: {
  year: number;
  monthIndex: number;
  store: StoreConfig;
  cargos: Cargo[];
  setores: Setor[];
  employees: Employee[];
  mode?: ScheduleMode;
}) {
  const {
    year,
    monthIndex,
    store,
    cargos,
    setores,
    employees,
    mode = '5x2',
  } = params;
  const fixed = employees.filter(
    (e) => !(e.contractType === 'PJ' && e.pjNoFixedSchedule)
  );
  const dailyWorkMin = dailyWorkMinutesForMode(mode);
  const nineHour = isNineHourFiveByTwo(mode);
  const dailyLabel = nineHour ? '9h' : '8h24';
  // Folgas iguais nos dois modos: 2ª folga só Seg–Sex, rotativa semanalmente

  const morningExample = buildBandShift('morning', store, false, dailyWorkMin);
  const midExample = buildBandShift('mid', store, false, dailyWorkMin);
  const afternoonExample = buildBandShift(
    'afternoon',
    store,
    false,
    dailyWorkMin
  );
  const fourMed =
    store.id === 'fourmed-store-1' || store.id.startsWith('fourmed-');
  const saturdayMorning = buildBandShift('morning', store, true, dailyWorkMin);
  // Interativa: intermediário também entra no bloco da tarde (14–20)
  const saturdayMid = fourMed
    ? buildBandShift('mid', store, true, dailyWorkMin)
    : buildBandShift('afternoon', store, true, dailyWorkMin);
  const saturdayAfternoon = buildBandShift(
    'afternoon',
    store,
    true,
    dailyWorkMin
  );

  const atendente1Ids = fixed
    .filter((e) => {
      const name = cargos.find((c) => c.id === e.cargoId)?.name ?? '';
      return /atendente\s*1?$/i.test(name.trim()) || /^atendente$/i.test(name.trim());
    })
    .map((e) => e.id);

  const weeklyGoals = nineHour
    ? [
        `Cada funcionário trabalha exatamente ${dailyLabel} úteis (${dailyWorkMin} min) nos dias de semana.`,
        'Carga semanal: 4 dias × 9h + sábado 6h = 42h (a 2ª folga é um dia Seg–Sex).',
        'PROIBIDO folgar no sábado: secondRestDay só pode ser 1–5 (Seg–Sex). Sábado sempre trabalha 6h.',
      ]
    : [
        `Cada funcionário trabalha exatamente ${dailyLabel} úteis por dia (42h/semana em 5 dias).`,
        'A 2ª folga é Seg–Sex (1–5) — igual ao modo 9h, para as folgas serem as mesmas nas duas escalas.',
      ];

  return {
    rules: {
      scheduleMode: mode,
      weeklyHoursTarget: 42,
      dailyWorkedMinutesTarget: dailyWorkMin,
      dailyWorkedLabel: dailyLabel,
      saturdayWorkedMinutes: SATURDAY_WORK_MINUTES,
      saturdayWorkedLabel: '6h',
      saturdayAlwaysWork: nineHour,
      storeOpen: store.openTime,
      storeClose: store.closeTime,
      saturdayOpen: store.saturdayOpenTime ?? '08:00',
      saturdayClose: store.saturdayCloseTime ?? '20:00',
      sundayAlwaysOff: true,
      secondRestDayMin: 1,
      secondRestDayMax: 5,
      secondRestIsRotating: true,
      secondRestDayMustBeMondayToFriday: true,
      secondRestDayMustBeMondayToSaturday: false,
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
        windowHint: nineHour
          ? 'perto de 10:00–20:20 (9h úteis + almoço 1h20)'
          : 'perto de 10:00–19:00 (referência 6x1)',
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
        ...weeklyGoals,
        'Manhã: almoço 1h20; cobre a abertura.',
        `Intermediário (band=mid): almoço 1h20; ${dailyLabel} úteis.`,
        'Tarde: almoço 1h00; cobre o fechamento.',
        'Use os exampleShift fornecidos (ou equivalentes com os mesmos minutos úteis/almoço).',
        'OBRIGATÓRIO: se turnoPreferido existir, band DEVE ser exatamente bandHint (manha→morning, intermediario→mid, tarde→afternoon). NÃO troque o turno.',
        'INTERMEDIÁRIO: quem tem turnoPreferido=intermediario DEVE receber band=mid.',
        'INTERMEDIÁRIO: a 2ª folga NÃO pode ser no mesmo dia do Atendente 1 — ele cobre a lacuna do Atendente 1.',
        `Defina a 2ª folga SEED (seg–sex, 1–5) com espaçamento de pelo menos ${SECOND_REST_SETOR_GAP} dias entre pessoas do MESMO SETOR. Essa semente ROTACIONA a cada semana (não é folga fixa).`,
        'PROIBIDO: duas pessoas do MESMO CARGO (ex.: 2 balconistas) com o mesmo secondRestDay — nunca folgam no mesmo dia.',
        'ALMOÇO: use o almoço canônico do turno (manhã ~12h, intermediário ~14h, tarde ~16h). Não invente almoço fora da banda.',
        'PROIBIDO: alterar ou inventar horário de funcionários PJ — eles não entram nesta otimização.',
        'Domingo é sempre folga. Sábado NÃO é 2ª folga (nos dois modos 5x2).',
        'As folgas devem ser as mesmas no modo 8h24 e no modo 9h (mesma semente Seg–Sex + rotação).',
        'PROIBIDO: alterar cargo, setor, nome, contrato ou turno cadastrado; inventar ou remover funcionários; devolver IDs que não estão na lista.',
        'Só escolha band (travado ao turnoPreferido), secondRestDay e horários canônicos do turno para os employeeId CLT já existentes.',
        `SÁBADO: jornada de exatamente ${SATURDAY_WORK_MINUTES} min (6h), sem almoço${nineHour ? ' — e nunca é dia de folga' : ''}.`,
        fourMed
          ? 'SÁBADO FourMed: plantão único na rotação cadastrada.'
          : 'SÁBADO/FERIADO Interativa: manhã 08:00–14:00; tarde e intermediário 14:00–20:00. Farmacêutico inverte em relação à semana.',
        'REGRA CRÍTICA: farmacêutico no turno cobre vários cargos ao mesmo tempo (balconista, atendente 1/2, caixa e demais essenciais).',
      ],
      atendente1EmployeeIds: atendente1Ids,
      lockedFields: {
        cargoId: 'imutável',
        setorId: 'imutável',
        turno: 'imutável se turnoPreferido existir',
        employeeList: 'imutável — não adicionar nem remover',
        pjEmployees: 'fora do escopo — não alterar',
        saturdayHours: fourMed
          ? 'respeitar 6h cadastradas por pessoa'
          : 'manhã 08:00–14:00; tarde/intermediário 14:00–20:00',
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
    employees: fixed
      .filter((e) => e.contractType !== 'PJ')
      .map((e) => {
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
          bandLocked: true,
          currentStart: e.current6x1.start,
          currentEnd: e.current6x1.end,
        };
      }),
  };
}
