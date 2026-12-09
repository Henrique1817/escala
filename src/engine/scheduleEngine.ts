import {
  Cargo,
  DayAnalysis,
  DayEmployeeSchedule,
  DayOverridesMap,
  Employee,
  GapInterval,
  ScenarioCostSummary,
  ScenarioType,
  ScheduleMode,
  Setor,
  ShiftWindow,
  StoreConfig,
} from '../types/schedule';
import {
  formatMinutesToTime,
  getDayOfWeek,
  getDaysInMonth,
  parseTimeToMinutes,
} from '../utils/time';

export function getWorkedMinutes(shift: ShiftWindow | null): number {
  if (!shift) return 0;
  const start = parseTimeToMinutes(shift.start);
  const end = parseTimeToMinutes(shift.end);
  const lStart = shift.lunchStart ? parseTimeToMinutes(shift.lunchStart) : 0;
  const lEnd = shift.lunchEnd ? parseTimeToMinutes(shift.lunchEnd) : 0;
  const lunch = lEnd > lStart ? lEnd - lStart : 0;
  return Math.max(0, end - start - lunch);
}

/**
 * Converte o horário atual 6x1 (ex: 7h20/dia = 44h/sem) para 5x2 (ex: 8h24/dia = 42h/sem ou 8h/dia = 40h/sem)
 */
export function convert6x1To5x2Shift(
  emp: Employee,
  store: StoreConfig
): ShiftWindow {
  if (emp.optimizedShift5x2) {
    return emp.optimizedShift5x2;
  }
  const s6 = emp.current6x1;
  const storeOpen = parseTimeToMinutes(store.openTime);
  const storeClose = parseTimeToMinutes(store.closeTime);

  const targetDailyWorkMin = Math.round((store.targetWeeklyHours5x2 * 60) / 5); // 504 min (8h24) for 42h
  const origLunchDur =
    s6.lunchStart && s6.lunchEnd
      ? Math.max(30, parseTimeToMinutes(s6.lunchEnd) - parseTimeToMinutes(s6.lunchStart))
      : 60;

  const origStart = parseTimeToMinutes(s6.start);
  const origEnd = parseTimeToMinutes(s6.end);

  const totalSpan = targetDailyWorkMin + origLunchDur;

  // Decide se ancora na abertura ou no fechamento
  const distToOpen = Math.abs(origStart - storeOpen);
  const distToClose = Math.abs(storeClose - origEnd);

  let newStart: number;
  let newEnd: number;

  if (distToOpen <= distToClose) {
    newStart = Math.max(storeOpen, origStart);
    newEnd = Math.min(storeClose, newStart + totalSpan);
    if (newEnd - newStart < totalSpan) {
      newStart = Math.max(storeOpen, newEnd - totalSpan);
    }
  } else {
    newEnd = Math.min(storeClose, origEnd);
    newStart = Math.max(storeOpen, newEnd - totalSpan);
    if (newEnd - newStart < totalSpan) {
      newEnd = Math.min(storeClose, newStart + totalSpan);
    }
  }

  let lunchStart: number;
  let lunchEnd: number;

  if (s6.lunchStart && s6.lunchEnd) {
    const origLStart = parseTimeToMinutes(s6.lunchStart);
    const origLEnd = parseTimeToMinutes(s6.lunchEnd);
    if (origLStart >= newStart + 60 && origLEnd <= newEnd - 60) {
      // Respeita exatamente o horário de almoço definido pelo usuário
      lunchStart = origLStart;
      lunchEnd = origLEnd;
    } else {
      // Ajusta apenas se sair dos limites do novo turno
      lunchStart = Math.max(
        newStart + 60,
        Math.min(newEnd - origLunchDur - 60, origLStart)
      );
      lunchEnd = lunchStart + origLunchDur;
    }
  } else {
    lunchStart =
      newStart + Math.floor((newEnd - newStart - origLunchDur) / 2);
    lunchEnd = lunchStart + origLunchDur;
  }

  return {
    start: formatMinutesToTime(newStart),
    lunchStart: formatMinutesToTime(lunchStart),
    lunchEnd: formatMinutesToTime(lunchEnd),
    end: formatMinutesToTime(newEnd),
  };
}

/**
 * Retorna os funcionários reais da equipe (sem injetar linhas fantasma "Nova Contratação" na grade)
 */
export function getEffectiveEmployees(
  employees: Employee[],
  _cargos: Cargo[],
  _mode: ScheduleMode,
  _scenario: ScenarioType
): Employee[] {
  return employees;
}

function isEmployeeWorkingAtMinute(
  shift: ShiftWindow | null,
  minute: number
): boolean {
  if (!shift) return false;
  const start = parseTimeToMinutes(shift.start);
  const end = parseTimeToMinutes(shift.end);
  if (minute < start || minute >= end) return false;
  if (shift.lunchStart && shift.lunchEnd) {
    const lStart = parseTimeToMinutes(shift.lunchStart);
    const lEnd = parseTimeToMinutes(shift.lunchEnd);
    if (minute >= lStart && minute < lEnd) return false;
  }
  return true;
}

function mergeMinuteGaps(minutes: number[], step: number): GapInterval[] {
  if (minutes.length === 0) return [];
  const intervals: GapInterval[] = [];
  let start = minutes[0];
  let prev = minutes[0];

  for (let i = 1; i < minutes.length; i++) {
    if (minutes[i] === prev + step) {
      prev = minutes[i];
    } else {
      intervals.push({
        startMin: start,
        endMin: prev + step,
        label: `${formatMinutesToTime(start)}–${formatMinutesToTime(prev + step)}`,
      });
      start = minutes[i];
      prev = minutes[i];
    }
  }
  intervals.push({
    startMin: start,
    endMin: prev + step,
    label: `${formatMinutesToTime(start)}–${formatMinutesToTime(prev + step)}`,
  });
  return intervals;
}

export function analyzeDay(params: {
  year: number;
  monthIndex: number;
  day: number;
  store: StoreConfig;
  setores: Setor[];
  cargos: Cargo[];
  employees: Employee[];
  mode: ScheduleMode;
  scenario: ScenarioType;
  overrides: DayOverridesMap;
}): DayAnalysis {
  const {
    year,
    monthIndex,
    day,
    store,
    setores,
    cargos,
    employees,
    mode,
    scenario,
    overrides,
  } = params;

  const dayOfWeek = getDayOfWeek(year, monthIndex, day);
  const isHoliday = store.holidays.includes(day);
  const isSatOrHoliday = dayOfWeek === 6 || isHoliday;
  const effectiveOpenTime = isSatOrHoliday
    ? store.saturdayOpenTime ?? '09:00'
    : store.openTime;
  const effectiveCloseTime = isSatOrHoliday
    ? store.saturdayCloseTime ?? '20:00'
    : store.closeTime;
  const openMin = parseTimeToMinutes(effectiveOpenTime);
  const closeMin = parseTimeToMinutes(effectiveCloseTime);

  const cargoMap = new Map(cargos.map((c) => [c.id, c]));
  const setorMap = new Map(setores.map((s) => [s.id, s]));

  const effectiveEmployees = getEffectiveEmployees(
    employees,
    cargos,
    mode,
    scenario
  );

  const fallbackCargo: Cargo = cargos[0] ?? {
    id: 'cargo-none',
    setorId: 'setor-none',
    name: 'Sem cargo',
    color: '#94A3B8',
    requiredWhileOpen: false,
    minPerHour: 0,
  };
  const fallbackSetor: Setor = setores[0] ?? {
    id: 'setor-none',
    name: 'Sem setor',
    color: '#94A3B8',
  };

  const schedules: DayEmployeeSchedule[] = effectiveEmployees.map((emp) => {
    const cargo = cargoMap.get(emp.cargoId) ?? fallbackCargo;
    const setor = setorMap.get(emp.setorId) ?? fallbackSetor;
    const override = overrides[emp.id]?.[day];

    // PJ sem horário fixo
    if (emp.contractType === 'PJ' && emp.pjNoFixedSchedule) {
      if (override?.customShift && !override.isOff) {
        let pjShift = override.customShift;
        if (isSatOrHoliday) {
          const sM = Math.max(openMin, parseTimeToMinutes(pjShift.start));
          const eM = Math.min(closeMin, parseTimeToMinutes(pjShift.end));
          if (eM > sM) {
            pjShift = {
              ...pjShift,
              start: formatMinutesToTime(sM),
              end: formatMinutesToTime(eM),
            };
          }
        }
        return {
          employee: emp,
          cargo,
          setor,
          isOff: false,
          isPjFlexible: true,
          isOvertime: false,
          shift: pjShift,
          workedMinutes: getWorkedMinutes(pjShift),
          shiftLabel: 'PJ',
        };
      }
      return {
        employee: emp,
        cargo,
        setor,
        isOff: override?.isOff ?? false,
        isPjFlexible: true,
        isOvertime: false,
        shift: null,
        workedMinutes: 0,
        shiftLabel: override?.isOff ? 'F' : 'PJ',
      };
    }

    // CLT (ou PJ com horário fixo)
    const weekIndex = Math.floor((day - 1) / 7);
    const isRotating = emp.restMode !== 'fixa';

    let isOff = false;
    if (override?.isOff !== undefined) {
      isOff = override.isOff;
    } else if (mode === '6x1') {
      const effectiveRest6x1 = isRotating
        ? (emp.current6x1.restDayOfWeek + weekIndex) % 7
        : emp.current6x1.restDayOfWeek;
      isOff = dayOfWeek === effectiveRest6x1;
    } else {
      const d1 = isRotating
        ? (emp.restDays5x2[0] + weekIndex) % 7
        : emp.restDays5x2[0];
      let d2 = isRotating
        ? (emp.restDays5x2[1] + weekIndex) % 7
        : emp.restDays5x2[1];
      if (d2 === d1) d2 = (d1 + 3) % 7;
      isOff = dayOfWeek === d1 || dayOfWeek === d2;
    }

    // No cenário hora_extra ou contratacao_hora_extra, se for dia crítico, reduz folgas ou estende turno
    let isOvertime = override?.isOvertime ?? false;
    const canDoOvertime =
      emp.allowOvertime !== undefined ? emp.allowOvertime : emp.contractType === 'CLT';
    if (
      mode === '5x2' &&
      canDoOvertime &&
      (scenario === 'hora_extra' || scenario === 'contratacao_hora_extra') &&
      isOff &&
      cargo?.requiredWhileOpen &&
      dayOfWeek !== 0
    ) {
      // Convoca para hora extra parcial no dia sem cobertura
      isOff = false;
      isOvertime = true;
    }

    if (isOff) {
      return {
        employee: emp,
        cargo,
        setor,
        isOff: true,
        isPjFlexible: false,
        isOvertime: false,
        shift: null,
        workedMinutes: 0,
        shiftLabel: 'F',
      };
    }

    let shift: ShiftWindow;
    if (override?.customShift) {
      shift = override.customShift;
    } else if (mode === '6x1') {
      const satShift = emp.current6x1.saturday;
      if (dayOfWeek === 6 && satShift) {
        shift = { ...satShift };
      } else {
        shift = {
          start: emp.current6x1.start,
          lunchStart: emp.current6x1.lunchStart,
          lunchEnd: emp.current6x1.lunchEnd,
          end: emp.current6x1.end,
        };
      }
    } else {
      shift = convert6x1To5x2Shift(emp, store);
    }

    // Em sábados e feriados, ajusta turnos não-customizados ao horário da loja.
    // Se o sábado 6x1 já tem horário próprio, só limita entrada/saída à abertura/fechamento.
    if (!override?.customShift && isSatOrHoliday) {
      const sM = Math.max(openMin, parseTimeToMinutes(shift.start));
      const eM = Math.min(closeMin, parseTimeToMinutes(shift.end));
      if (eM > sM) {
        shift = {
          ...shift,
          start: formatMinutesToTime(sM),
          end: formatMinutesToTime(eM),
        };
      }
    }

    // Se hora extra estendida no cenário
    const maxExtraMin = (store.maxOvertimeHoursPerDay ?? 2) * 60;
    if (
      mode === '5x2' &&
      canDoOvertime &&
      (scenario === 'hora_extra' || scenario === 'contratacao_hora_extra') &&
      !isOvertime &&
      cargo?.requiredWhileOpen
    ) {
      const storeOpen = parseTimeToMinutes(store.openTime);
      const storeClose = parseTimeToMinutes(store.closeTime);
      const sMin = parseTimeToMinutes(shift.start);
      const eMin = parseTimeToMinutes(shift.end);
      if (sMin > storeOpen && sMin - storeOpen <= maxExtraMin) {
        shift = { ...shift, start: formatMinutesToTime(storeOpen) };
        isOvertime = true;
      } else if (eMin < storeClose && storeClose - eMin <= maxExtraMin) {
        shift = { ...shift, end: formatMinutesToTime(storeClose) };
        isOvertime = true;
      }
    }

    const workedMinutes = getWorkedMinutes(shift);
    const shiftLabel =
      dayOfWeek === 6 ? `S${emp.shiftCode}` : emp.shiftCode || '1';

    return {
      employee: emp,
      cargo,
      setor,
      isOff: false,
      isPjFlexible: false,
      isOvertime,
      shift,
      workedMinutes,
      shiftLabel: isOvertime ? `${shiftLabel}+` : shiftLabel,
    };
  });

  // Análise minuto a minuto (passo de 10 min) durante horário efetivo da loja
  const step = 10;

  const criticalGapsMap: Record<string, number[]> = {};
  const lunchAloneMap: Record<string, number[]> = {};
  const belowMinMinutes: number[] = [];

  cargos.forEach((c) => {
    if (c.requiredWhileOpen) criticalGapsMap[c.id] = [];
    if (c.alertLunchWithoutCover) lunchAloneMap[c.id] = [];
  });

  // Se loja fecha no domingo? (Opcional: mantemos loja aberta todos os dias exceto se user configurar, igual farmácia nas imagens)
  let peakPeople = 0;

  for (let m = openMin; m < closeMin; m += step) {
    let totalAtM = 0;
    const byCargoAtM: Record<string, number> = {};

    for (const s of schedules) {
      if (s.isOff || !s.shift) continue;
      if (isEmployeeWorkingAtMinute(s.shift, m)) {
        totalAtM++;
        byCargoAtM[s.cargo.id] = (byCargoAtM[s.cargo.id] || 0) + 1;
      }
    }

    if (totalAtM > peakPeople) peakPeople = totalAtM;
    if (totalAtM < store.minPeople) {
      belowMinMinutes.push(m);
    }

    for (const c of cargos) {
      const count = byCargoAtM[c.id] || 0;
      if (c.requiredWhileOpen && count < Math.max(1, c.minPerHour)) {
        // Verifica se é horário de almoço de alguém desse cargo
        const someoneAtLunch = schedules.some((s) => {
          if (s.cargo.id !== c.id || s.isOff || !s.shift) return false;
          if (!s.shift.lunchStart || !s.shift.lunchEnd) return false;
          const ls = parseTimeToMinutes(s.shift.lunchStart);
          const le = parseTimeToMinutes(s.shift.lunchEnd);
          return m >= ls && m < le;
        });

        if (c.alertLunchWithoutCover && someoneAtLunch) {
          lunchAloneMap[c.id].push(m);
        } else {
          criticalGapsMap[c.id].push(m);
        }
      }
    }
  }

  const criticalGaps = cargos
    .filter((c) => c.requiredWhileOpen && criticalGapsMap[c.id]?.length > 0)
    .map((c) => ({
      cargoName: c.name,
      intervals: mergeMinuteGaps(criticalGapsMap[c.id], step),
    }));

  const lunchAloneAlerts = cargos
    .filter((c) => c.alertLunchWithoutCover && lunchAloneMap[c.id]?.length > 0)
    .map((c) => ({
      cargoName: c.name,
      intervals: mergeMinuteGaps(lunchAloneMap[c.id], step),
    }));

  const belowMinIntervals = mergeMinuteGaps(belowMinMinutes, step);

  // Cobertura por hora (07h às 22h) para o gráfico
  const hourlyCoverage: {
    hour: number;
    total: number;
    byCargo: Record<string, number>;
  }[] = [];

  for (let h = 7; h <= 22; h++) {
    const m = h * 60 + 15;
    let total = 0;
    const byCargo: Record<string, number> = {};
    for (const s of schedules) {
      if (s.isOff || !s.shift) continue;
      if (isEmployeeWorkingAtMinute(s.shift, m)) {
        total++;
        byCargo[s.cargo.id] = (byCargo[s.cargo.id] || 0) + 1;
      }
    }
    hourlyCoverage.push({ hour: h, total, byCargo });
  }

  const alertCount =
    criticalGaps.reduce((acc, g) => acc + (g.intervals.length > 0 ? 1 : 0), 0);

  return {
    day,
    dayOfWeek,
    isHoliday,
    effectiveOpenTime,
    effectiveCloseTime,
    schedules,
    hourlyCoverage,
    criticalGaps,
    belowMinIntervals,
    lunchAloneAlerts,
    alertCount,
    peakPeople,
  };
}

export function calculateEmployeeMonthlyCost(emp: Employee): number {
  if (emp.contractType === 'PJ') {
    return emp.salary;
  }
  return emp.salary * (1 + (emp.cltChargesPct ?? 70) / 100);
}

export function calculateScenarioSummaries(params: {
  year: number;
  monthIndex: number;
  store: StoreConfig;
  setores: Setor[];
  cargos: Cargo[];
  employees: Employee[];
  overrides: DayOverridesMap;
}): ScenarioCostSummary[] {
  const { year, monthIndex, store, setores, cargos, employees, overrides } =
    params;
  const daysInMonth = getDaysInMonth(year, monthIndex);

  const currentMonthlyCost6x1 = employees.reduce(
    (sum, emp) => sum + calculateEmployeeMonthlyCost(emp),
    0
  );

  const scenarios: { id: ScenarioType; label: string; recommended?: boolean }[] = [
    { id: 'contratacao', label: 'Contratação' },
    { id: 'hora_extra', label: 'Hora extra' },
    { id: 'contratacao_hora_extra', label: 'Contratação + hora extra', recommended: true },
    { id: 'menos_horario', label: 'Menos horário' },
  ];

  return scenarios.map((sc) => {
    const eff = getEffectiveEmployees(employees, cargos, '5x2', sc.id);
    const newHires = eff.filter((e) => e.isSimulatedHire);
    const newHiresCostMonth = newHires.reduce(
      (sum, e) => sum + calculateEmployeeMonthlyCost(e),
      0
    );

    let totalAlertsMonth = 0;
    let overtimeMinutesMonth = 0;
    let coveredSlots = 0;
    let totalSlots = 0;

    for (let d = 1; d <= daysInMonth; d++) {
      const analysis = analyzeDay({
        year,
        monthIndex,
        day: d,
        store,
        setores,
        cargos,
        employees,
        mode: '5x2',
        scenario: sc.id,
        overrides,
      });
      totalAlertsMonth += analysis.alertCount;

      analysis.schedules.forEach((s) => {
        if (s.isOvertime && s.shift) {
          const baseMin = Math.round((store.targetWeeklyHours5x2 * 60) / 5);
          const extra = Math.max(120, s.workedMinutes - baseMin);
          overtimeMinutesMonth += extra;
        }
      });

      const openHour = Math.floor(parseTimeToMinutes(store.openTime) / 60);
      const closeHour = Math.ceil(parseTimeToMinutes(store.closeTime) / 60);
      analysis.hourlyCoverage.forEach((hc) => {
        if (hc.hour >= openHour && hc.hour < closeHour) {
          totalSlots++;
          if (hc.total >= store.minPeople) coveredSlots++;
        }
      });
    }

    const overtimeHoursMonth = Math.round(overtimeMinutesMonth / 60);
    const avgHourlyCost =
      employees.length > 0
        ? currentMonthlyCost6x1 / (employees.length * 220)
        : 20;
    const overtimeCostMonth = Math.round(
      overtimeHoursMonth * avgHourlyCost * store.overtimeHourlyMultiplier
    );

    const simulatedMonthlyCost5x2 =
      currentMonthlyCost6x1 + newHiresCostMonth + overtimeCostMonth;

    return {
      scenario: sc.id,
      label: sc.label,
      recommended: sc.recommended,
      currentMonthlyCost6x1,
      simulatedMonthlyCost5x2,
      extraHiresNeeded: newHires.length,
      overtimeHoursMonth,
      overtimeCostMonth,
      newHiresCostMonth,
      totalAlertsMonth,
      coveragePct: totalSlots > 0 ? Math.round((coveredSlots / totalSlots) * 100) : 100,
    };
  });
}

export interface OptimizationResult {
  employees: Employee[];
  overrides: DayOverridesMap;
  alertsBefore: number;
  alertsAfter: number;
  pjAllocationsCount: number;
}

/**
 * Otimizador inteligente:
 * 1) Distribui as 2 folgas semanais (5x2) dos CLTs para evitar buracos no mesmo cargo/dia.
 * 2) Alterna turnos de abertura e fechamento + desencontra horários de almoço no mesmo cargo.
 * 3) Aloca PJs flexíveis automaticamente nos dias/horários com lacunas de mínimo ou cargo obrigatório.
 */
export function optimizeSchedule(params: {
  year: number;
  monthIndex: number;
  store: StoreConfig;
  setores: Setor[];
  cargos: Cargo[];
  employees: Employee[];
  mode: ScheduleMode;
  scenario: ScenarioType;
  overrides: DayOverridesMap;
}): OptimizationResult {
  const {
    year,
    monthIndex,
    store,
    setores,
    cargos,
    employees,
    mode,
    scenario,
    overrides,
  } = params;

  const daysInMonth = getDaysInMonth(year, monthIndex);

  // Medir alertas antes
  let alertsBefore = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    alertsBefore += analyzeDay({
      year,
      monthIndex,
      day: d,
      store,
      setores,
      cargos,
      employees,
      mode,
      scenario,
      overrides,
    }).alertCount;
  }

  const storeOpen = parseTimeToMinutes(store.openTime);
  const storeClose = parseTimeToMinutes(store.closeTime);
  const satOpen = parseTimeToMinutes(store.saturdayOpenTime ?? '09:00');
  const satClose = parseTimeToMinutes(store.saturdayCloseTime ?? '20:00');

  const globalOffCount = [0, 0, 0, 0, 0, 0, 0];
  const cargoOffCount: Record<string, number[]> = {};

  const optimizedEmployees = employees.map((emp) => {
    if (emp.contractType === 'PJ' && emp.pjNoFixedSchedule) {
      return emp;
    }

    const cId = emp.cargoId;
    if (!cargoOffCount[cId]) cargoOffCount[cId] = [0, 0, 0, 0, 0, 0, 0];

    // Escolhe 2 dias iniciais de folga com menor sobrecarga no cargo e na loja
    // Preserva exatamente o horário de entrada e almoço definidos pelo usuário!
    const daysOrder = [0, 1, 2, 3, 4, 5, 6].sort((a, b) => {
      const scoreA = cargoOffCount[cId][a] * 100 + globalOffCount[a];
      const scoreB = cargoOffCount[cId][b] * 100 + globalOffCount[b];
      return scoreA - scoreB;
    });

    const d1 = daysOrder[0];
    const d2 =
      daysOrder.find((d) => d !== d1 && Math.abs(d - d1) >= 2) ?? daysOrder[1];

    cargoOffCount[cId][d1]++;
    cargoOffCount[cId][d2]++;
    globalOffCount[d1]++;
    globalOffCount[d2]++;

    return {
      ...emp,
      restDays5x2: [d1, d2] as [number, number],
      optimizedShift5x2: undefined,
    };
  });

  // Passo 2: Alocar nossos PJs flexíveis automaticamente nos horários necessários
  const newOverrides: DayOverridesMap = {};
  const flexPjs = optimizedEmployees.filter(
    (e) => e.contractType === 'PJ' && e.pjNoFixedSchedule
  );
  let pjAllocationsCount = 0;

  if (flexPjs.length > 0) {
    // 2A) Cargos obrigatórios com PJs flexíveis (ex: Farmacêutico PJ) cobrem 100% do horário da loja
    const requiredCargos = cargos.filter((c) => c.requiredWhileOpen);
    for (const reqCargo of requiredCargos) {
      const cargoPjs = flexPjs.filter((p) => p.cargoId === reqCargo.id);
      if (cargoPjs.length < 2) continue;

      for (let d = 1; d <= daysInMonth; d++) {
        const dow = getDayOfWeek(year, monthIndex, d);
        const isHol = store.holidays.includes(d);
        const dOpen = dow === 6 || isHol ? satOpen : storeOpen;
        const dClose = dow === 6 || isHol ? satClose : storeClose;
        const midMin = dOpen + Math.floor((dClose - dOpen) / 2);

        newOverrides[cargoPjs[0].id] = {
          ...(newOverrides[cargoPjs[0].id] || {}),
          [d]: {
            isOff: false,
            customShift: {
              start: formatMinutesToTime(dOpen),
              lunchStart: '',
              lunchEnd: '',
              end: formatMinutesToTime(midMin),
            },
          },
        };
        newOverrides[cargoPjs[1].id] = {
          ...(newOverrides[cargoPjs[1].id] || {}),
          [d]: {
            isOff: false,
            customShift: {
              start: formatMinutesToTime(midMin),
              lunchStart: '',
              lunchEnd: '',
              end: formatMinutesToTime(dClose),
            },
          },
        };
        pjAllocationsCount += 2;
      }
    }

    // 2B) Para cada dia do mês, aloca PJs disponíveis nas lacunas de cargo obrigatório ou mínimo de pessoas
    for (let d = 1; d <= daysInMonth; d++) {
      const dow = getDayOfWeek(year, monthIndex, d);
      const isHol = store.holidays.includes(d);
      const dOpen = dow === 6 || isHol ? satOpen : storeOpen;
      const dClose = dow === 6 || isHol ? satClose : storeClose;

      const dayAnalysis = analyzeDay({
        year,
        monthIndex,
        day: d,
        store,
        setores,
        cargos,
        employees: optimizedEmployees,
        mode,
        scenario,
        overrides: newOverrides,
      });

      const usedPjIds = new Set<string>(
        Object.keys(newOverrides).filter((id) => Boolean(newOverrides[id]?.[d]))
      );

      // Cobre lacunas de cargos obrigatórios com PJ do mesmo cargo (ou qualquer PJ livre)
      for (const cg of dayAnalysis.criticalGaps) {
        const cargoObj = cargos.find((c) => c.name === cg.cargoName);
        if (!cargoObj || cg.intervals.length === 0) continue;
        const availPj =
          flexPjs.find(
            (p) => p.cargoId === cargoObj.id && !usedPjIds.has(p.id)
          ) ?? flexPjs.find((p) => !usedPjIds.has(p.id));

        if (availPj) {
          const firstStart = cg.intervals[0].startMin;
          const lastEnd = cg.intervals[cg.intervals.length - 1].endMin;
          const shiftStart = Math.max(dOpen, firstStart);
          const shiftEnd = Math.min(dClose, Math.max(shiftStart + 240, lastEnd));
          const needsLunch = shiftEnd - shiftStart > 360;
          const lStart = shiftStart + Math.floor((shiftEnd - shiftStart - 60) / 2);

          newOverrides[availPj.id] = {
            ...(newOverrides[availPj.id] || {}),
            [d]: {
              isOff: false,
              customShift: {
                start: formatMinutesToTime(shiftStart),
                lunchStart: needsLunch ? formatMinutesToTime(lStart) : '',
                lunchEnd: needsLunch ? formatMinutesToTime(lStart + 60) : '',
                end: formatMinutesToTime(shiftEnd),
              },
            },
          };
          usedPjIds.add(availPj.id);
          pjAllocationsCount++;
        }
      }

      // Depois tenta cobrir horários abaixo do mínimo geral com PJs restantes
      if (dayAnalysis.belowMinIntervals.length > 0) {
        const availPj = flexPjs.find((p) => !usedPjIds.has(p.id));
        if (availPj) {
          const firstStart = dayAnalysis.belowMinIntervals[0].startMin;
          const lastEnd =
            dayAnalysis.belowMinIntervals[
              dayAnalysis.belowMinIntervals.length - 1
            ].endMin;
          const shiftStart = Math.max(dOpen, firstStart);
          const shiftEnd = Math.min(
            dClose,
            Math.min(shiftStart + 480, Math.max(shiftStart + 240, lastEnd))
          );
          const needsLunch = shiftEnd - shiftStart > 360;
          const lStart = shiftStart + Math.floor((shiftEnd - shiftStart - 60) / 2);

          newOverrides[availPj.id] = {
            ...(newOverrides[availPj.id] || {}),
            [d]: {
              isOff: false,
              customShift: {
                start: formatMinutesToTime(shiftStart),
                lunchStart: needsLunch ? formatMinutesToTime(lStart) : '',
                lunchEnd: needsLunch ? formatMinutesToTime(lStart + 60) : '',
                end: formatMinutesToTime(shiftEnd),
              },
            },
          };
          usedPjIds.add(availPj.id);
          pjAllocationsCount++;
        }
      }
    }
  }

  let alertsAfter = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    alertsAfter += analyzeDay({
      year,
      monthIndex,
      day: d,
      store,
      setores,
      cargos,
      employees: optimizedEmployees,
      mode,
      scenario,
      overrides: newOverrides,
    }).alertCount;
  }

  return {
    employees: optimizedEmployees,
    overrides: newOverrides,
    alertsBefore,
    alertsAfter,
    pjAllocationsCount,
  };
}
