import {
  Cargo,
  DayAnalysis,
  DayEmployeeSchedule,
  DayOverridesMap,
  Employee,
  GapInterval,
  LunchCoverageReport,
  LunchCoverageRisk,
  LunchOverlapInterval,
  ScenarioCostSummary,
  ScenarioType,
  ScheduleMode,
  Setor,
  ShiftWindow,
  StoreConfig,
  isFiveByTwoMode,
  isNineHourFiveByTwo,
} from '../types/schedule';
import {
  formatMinutesToTime,
  getDayOfWeek,
  getDaysInMonth,
  getScheduleDays,
  getScheduleStartDay,
  getSundayWeekIndexInMonth,
  parseTimeToMinutes,
} from '../utils/time';

/** Semana domingo→sábado que contém o 1º dia da escala do mês (ex. 16/dez). */
export function isFirstScheduleWeek(
  year: number,
  monthIndex: number,
  day: number
): boolean {
  const start = getScheduleStartDay(year, monthIndex);
  return (
    getSundayWeekIndexInMonth(year, monthIndex, day) ===
    getSundayWeekIndexInMonth(year, monthIndex, start)
  );
}

/** Semana 28–31/dez: 2ª folga só no dia 1º (escala de janeiro). */
export function isDecemberYearEndWorkDays(
  monthIndex: number,
  day: number
): boolean {
  return monthIndex === 11 && day >= 28 && day <= 31;
}

export function isNewYearClosedDay(monthIndex: number, day: number): boolean {
  return monthIndex === 0 && day === 1;
}

export function isChristmasClosedDay(monthIndex: number, day: number): boolean {
  return monthIndex === 11 && day === 25;
}

function isFourMedStoreId(store: StoreConfig): boolean {
  return store.id === 'fourmed-store-1' || store.id.startsWith('fourmed-');
}

/** Natal (dez) e Ano Novo (jan) fecham a loja. FourMed também fecha nos demais feriados listados. */
export function isClosedHolidayDay(
  store: StoreConfig,
  monthIndex: number,
  day: number
): boolean {
  if (
    isNewYearClosedDay(monthIndex, day) ||
    isChristmasClosedDay(monthIndex, day)
  ) {
    return true;
  }
  if (!isFourMedStoreId(store)) return false;
  if (day === CHRISTMAS_DAY && monthIndex !== 11) return false;
  if (day === 1 && monthIndex !== 0) return false;
  const listed = store.teamWideOffDays ?? store.holidays ?? [];
  return listed.includes(day) || (store.holidays ?? []).includes(day);
}

/** Feriado em que a farmácia abre (horário de sábado). Natal e Ano Novo ficam de fora. */
export function isOpenHolidayDay(
  store: StoreConfig,
  monthIndex: number,
  day: number
): boolean {
  if (isClosedHolidayDay(store, monthIndex, day)) return false;
  if (!(store.holidays ?? []).includes(day)) return false;
  if (day === CHRISTMAS_DAY && monthIndex !== 11) return false;
  if (day === 1 && monthIndex !== 0) return false;
  return true;
}

export function getWorkedMinutes(shift: ShiftWindow | null): number {
  if (!shift) return 0;
  const start = parseTimeToMinutes(shift.start);
  const end = parseTimeToMinutes(shift.end);
  const lStart = shift.lunchStart ? parseTimeToMinutes(shift.lunchStart) : 0;
  const lEnd = shift.lunchEnd ? parseTimeToMinutes(shift.lunchEnd) : 0;
  const lunch = lEnd > lStart ? lEnd - lStart : 0;
  return Math.max(0, end - start - lunch);
}

const ESSENTIAL_DAILY_NAME_RE =
  /(balconista|atendente|farmac)/i;

/** Segunda–sábado (a 2ª folga rotaciona só nesses dias; domingo é sempre folga). */
export const MON_SAT_DAYS = [1, 2, 3, 4, 5, 6] as const;

/** Segunda–sexta: pool da 2ª folga no modo 5x2_9h (sábado nunca é folga). */
export const MON_FRI_DAYS = [1, 2, 3, 4, 5] as const;

/** Distância mínima (circular) entre 2ªs folgas no mesmo setor. */
export const SECOND_REST_SETOR_GAP = 2;

/**
 * Pool da 2ª folga 5x2: sempre Seg–Sex.
 * Assim 8h24 e 9h compartilham as mesmas folgas rotativas;
 * sábado nunca é 2ª folga (no 9h o sábado trabalha 6h; no 8h24 também não folga).
 */
export function getSecondRestDayPool(
  _mode?: ScheduleMode
): readonly number[] {
  return MON_FRI_DAYS;
}

/** Distância circular entre dois dias no pool (ex.: Seg↔Qua = 2). */
export function circularMonSatDistance(
  a: number,
  b: number,
  pool: readonly number[] = MON_SAT_DAYS
): number {
  const ia = pool.indexOf(a);
  const ib = pool.indexOf(b);
  if (ia < 0 || ib < 0) return 0;
  const n = pool.length;
  const d = Math.abs(ia - ib);
  return Math.min(d, n - d);
}

/** Folga sábado+domingo ([0,6]) — não entra na rotação Seg–Sex. */
export function hasWeekendRestPattern(emp: Pick<Employee, 'restDays5x2'>): boolean {
  const r = emp.restDays5x2;
  return Array.isArray(r) && (r[1] === 6 || r[0] === 6);
}

function eligibleForSecondRest(emp: Employee): boolean {
  // Farmacêutico trabalha todos os dias abertos (sem 2ª folga)
  if (/farma/i.test(emp.cargoId)) return false;
  if (hasWeekendRestPattern(emp)) return false;
  return !(emp.contractType === 'PJ' && emp.pjNoFixedSchedule);
}

/** Mínimo de pessoas: sábado pode ser menor (ex. plantão único). */
export function effectiveMinPeople(
  store: StoreConfig,
  dayOfWeek: number
): number {
  if (dayOfWeek === 6 && store.saturdayMinPeople != null) {
    return store.saturdayMinPeople;
  }
  return store.minPeople;
}

/** Quem cobre o sábado nesta semana (rotação circular do pool da loja). */
export function getSaturdayRotationWorkerId(
  store: StoreConfig,
  weekIndex: number
): string | null {
  const pool = store.saturdayRotationEmployeeIds ?? [];
  if (!pool.length) return null;
  const idx = ((weekIndex % pool.length) + pool.length) % pool.length;
  return pool[idx] ?? null;
}

/**
 * Atribui 2ªs folgas a um grupo com dias únicos (hard) e preferência de gap.
 */
function assignUniqueSecondRestsInGroup(
  group: Employee[],
  preferredById: Map<string, number> | undefined,
  mode: ScheduleMode,
  assigned: Map<string, number>,
  options: { hardUnique: boolean; preferGap: number }
): void {
  const pool = getSecondRestDayPool(mode);
  if (group.length === 0) return;

  if (group.length === 1) {
    const only = group[0];
    const pref = clampSecondRestDay(
      preferredById?.get(only.id) ??
        normalizeRestDays5x2(only.restDays5x2, mode)[1],
      mode
    );
    assigned.set(only.id, pref);
    return;
  }

  const sorted = [...group].sort((a, b) =>
    a.name.localeCompare(b.name, 'pt-BR')
  );
  const used: number[] = [];

  for (const emp of sorted) {
    const preferredRaw =
      preferredById?.get(emp.id) ??
      normalizeRestDays5x2(emp.restDays5x2, mode)[1];
    const preferred = pool.includes(preferredRaw)
      ? preferredRaw
      : (pool[1] ?? 2);

    let best = preferred;
    let bestScore = -Infinity;

    for (const day of pool) {
      const sameDay = used.includes(day);
      if (options.hardUnique && sameDay) continue;

      const gaps = used.map((u) => circularMonSatDistance(day, u, pool));
      const minGap = gaps.length ? Math.min(...gaps) : options.preferGap;
      const preferredBonus = day === preferred ? 3 : 0;
      const score =
        (sameDay ? -5000 : 0) +
        (minGap >= options.preferGap ? 1000 : 0) +
        minGap * 20 +
        preferredBonus;
      if (score > bestScore) {
        bestScore = score;
        best = day;
      }
    }

    used.push(best);
    assigned.set(emp.id, best);
  }
}

/**
 * Reposiciona a 2ª folga (domingo fixo):
 * 1) MESMO CARGO — dias distintos (hard). Balconistas nunca folgam no mesmo dia.
 * 2) MESMO SETOR — espaçamento preferencial ≥ 2 dias, sem quebrar a unicidade do cargo.
 * Não altera cargo/equipe.
 */
export function enforceSetorSecondRestSpacing(
  employees: Employee[],
  preferredById?: Map<string, number>,
  mode: ScheduleMode = '5x2'
): Employee[] {
  const pool = getSecondRestDayPool(mode);
  const assigned = new Map<string, number>();

  const byCargo = new Map<string, Employee[]>();
  for (const emp of employees) {
    if (!eligibleForSecondRest(emp)) continue;
    const list = byCargo.get(emp.cargoId) ?? [];
    list.push(emp);
    byCargo.set(emp.cargoId, list);
  }

  // 1) Cargo: nunca o mesmo dia (ex.: 2 balconistas)
  for (const [, group] of byCargo) {
    assignUniqueSecondRestsInGroup(group, preferredById, mode, assigned, {
      hardUnique: true,
      preferGap: SECOND_REST_SETOR_GAP,
    });
  }

  // 2) Setor: tenta gap ≥ 2 sem colidir com colegas do mesmo cargo
  const bySetor = new Map<string, Employee[]>();
  for (const emp of employees) {
    if (!eligibleForSecondRest(emp)) continue;
    const list = bySetor.get(emp.setorId) ?? [];
    list.push(emp);
    bySetor.set(emp.setorId, list);
  }

  for (const [, group] of bySetor) {
    if (group.length <= 1) continue;
    const sorted = [...group].sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR')
    );

    for (const emp of sorted) {
      const current = assigned.get(emp.id);
      if (current == null) continue;

      const cargoMates = new Set(
        (byCargo.get(emp.cargoId) ?? [])
          .filter((e) => e.id !== emp.id)
          .map((e) => assigned.get(e.id))
          .filter((d): d is number => d != null)
      );
      const setorOthers = sorted
        .filter((e) => e.id !== emp.id)
        .map((e) => assigned.get(e.id))
        .filter((d): d is number => d != null);

      const preferredRaw =
        preferredById?.get(emp.id) ??
        normalizeRestDays5x2(emp.restDays5x2, mode)[1];
      const preferred = pool.includes(preferredRaw)
        ? preferredRaw
        : (pool[1] ?? 2);

      let best = current;
      let bestScore = -Infinity;

      for (const day of pool) {
        if (cargoMates.has(day)) continue; // hard: não igualar cargo
        const gaps = setorOthers.map((u) =>
          circularMonSatDistance(day, u, pool)
        );
        const minGap = gaps.length
          ? Math.min(...gaps)
          : SECOND_REST_SETOR_GAP;
        const score =
          (minGap >= SECOND_REST_SETOR_GAP ? 1000 : 0) +
          minGap * 20 +
          (day === preferred ? 3 : 0) +
          (day === current ? 1 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = day;
        }
      }

      assigned.set(emp.id, best);
    }
  }

  return employees.map((emp) => {
    const day = assigned.get(emp.id);
    if (day == null) return emp;
    return {
      ...emp,
      id: emp.id,
      name: emp.name,
      cargoId: emp.cargoId,
      setorId: emp.setorId,
      restDays5x2: [0, day] as [number, number],
      restMode: 'rotativa' as const,
      current6x1: { ...emp.current6x1 },
    };
  });
}

/** Cargos que precisam ter pelo menos N pessoas no dia (padrão: balconista, atendente, farmacêutico). */
export function getRequiredDailyMin(cargo: Cargo): number {
  // Opcional: a empresa não depende deste cargo, então não há mínimo diário.
  if (!cargo.requiredWhileOpen) return 0;
  if (typeof cargo.requiredDailyMin === 'number') {
    return Math.max(0, cargo.requiredDailyMin);
  }
  return ESSENTIAL_DAILY_NAME_RE.test(cargo.name) ? 1 : 0;
}

/** Cargo exigido neste minuto? (respeita requiredFrom/Until do cargo). */
export function isCargoRequiredAtMinute(
  cargo: Cargo,
  minute: number,
  openMin: number,
  closeMin: number
): boolean {
  // Só cargo obrigatório gera exigência de cobertura. Opcional não alerta.
  if (!cargo.requiredWhileOpen) return false;
  const from = cargo.requiredFrom
    ? parseTimeToMinutes(cargo.requiredFrom)
    : openMin;
  const until = cargo.requiredUntil
    ? parseTimeToMinutes(cargo.requiredUntil)
    : closeMin;
  if (!(until > from)) return false;
  return minute >= from && minute < until;
}

export function isStoreClosedOnWeekday(
  dayOfWeek: number,
  store: StoreConfig
): boolean {
  const closed = store.closedWeekdays ?? [0];
  return closed.includes(dayOfWeek);
}

/**
 * Minutos que entram no total mensal. Domingo / Natal / loja fechada
 * nunca contam como horas trabalhadas.
 */
export function workedMinutesForTotals(
  dayOfWeek: number,
  day: number,
  store: StoreConfig,
  sched: { isOff: boolean; shift: unknown; workedMinutes: number } | undefined
): number {
  if (!sched || sched.isOff || !sched.shift) return 0;
  if (isStoreClosedOnWeekday(dayOfWeek, store)) return 0;
  if (isTeamWideHoliday(store, day)) return 0;
  return Math.max(0, sched.workedMinutes || 0);
}

/** Legado: Natal costuma ser folga coletiva quando listado em holidays. */
export const CHRISTMAS_DAY = 25;

function resolveTeamWideOffDays(store: StoreConfig): number[] {
  if (store.teamWideOffDays) return store.teamWideOffDays;
  // Legado farmácia: 25 em holidays → folga coletiva
  return (store.holidays ?? []).includes(CHRISTMAS_DAY) ? [CHRISTMAS_DAY] : [];
}

/** Folga coletiva configurável por loja (teamWideOffDays / legado Natal). */
export function isTeamWideHoliday(store: StoreConfig, day: number): boolean {
  return resolveTeamWideOffDays(store).includes(day);
}

/**
 * Na semana domingo→sábado, 2ª folga coletiva nos dias team-wide daquela semana.
 */
export function getTeamHolidaysInSundayWeek(
  year: number,
  monthIndex: number,
  day: number,
  store: StoreConfig
): number[] {
  const dow = getDayOfWeek(year, monthIndex, day);
  const sunday = day - dow;
  const daysInMonth = getDaysInMonth(year, monthIndex);
  const inWeek: number[] = [];
  for (let i = 0; i < 7; i++) {
    const d = sunday + i;
    if (d >= 1 && d <= daysInMonth) inWeek.push(d);
  }
  return inWeek.filter((d) => isClosedHolidayDay(store, monthIndex, d));
}

export function clampSecondRestDay(
  day: number,
  mode: ScheduleMode = '5x2'
): number {
  const pool = getSecondRestDayPool(mode);
  if (pool.includes(day)) return day;
  // Sábado (6) → sexta (mesma regra nos dois modos 5x2)
  if (day === 6) return 5;
  return pool[1] ?? 2;
}

/** Normaliza para [0=domingo, segundaFolga∈pool]. [0,0] = sem 2ª folga (farmacêutico). [0,6] = sáb+dom. */
export function normalizeRestDays5x2(
  rest: [number, number],
  mode: ScheduleMode = '5x2'
): [number, number] {
  // Sem 2ª folga explícita (farmacêutico / todos os dias)
  if (rest[0] === 0 && rest[1] === 0) return [0, 0];
  // Folga sábado (FourMed / escritório): não converter 6→5
  if (rest[1] === 6 || rest[0] === 6) return [0, 6];
  const pool = getSecondRestDayPool(mode);
  const rotatingRaw = rest.find((d) => d !== 0) ?? rest[1] ?? 2;
  const rotating =
    rotatingRaw === 0 ? pool[1] ?? 2 : clampSecondRestDay(rotatingRaw, mode);
  return [0, rotating];
}

/** Segunda folga da semana, com rotação semanal se restMode !== 'fixa'. */
export function getRotatingSecondRestDay(
  emp: Employee,
  weekIndex: number,
  mode: ScheduleMode = '5x2'
): number {
  const [, seed] = normalizeRestDays5x2(emp.restDays5x2, mode);
  if (seed === 6) return 6;
  const pool = getSecondRestDayPool(mode);
  const startIdx = Math.max(0, pool.indexOf(seed));
  if (emp.restMode === 'fixa') {
    return pool[startIdx] ?? seed;
  }
  return pool[(startIdx + weekIndex) % pool.length] ?? seed;
}

export function isEmployeePresentOnDay(s: DayEmployeeSchedule): boolean {
  return !s.isOff && (!s.isPjFlexible || s.shift !== null);
}

/** Sábado/feriado: jornada de 6h sem almoço (manhã 08–14 · tarde 14–20). */
export const SATURDAY_WORK_MINUTES = 6 * 60;

export function buildSaturdayBandShift(
  band: 'morning' | 'afternoon' | 'mid',
  store: StoreConfig
): ShiftWindow {
  const open = parseTimeToMinutes(store.saturdayOpenTime ?? '08:00');
  const close = parseTimeToMinutes(store.saturdayCloseTime ?? '20:00');
  const span = Math.min(SATURDAY_WORK_MINUTES, Math.max(60, close - open));

  if (band === 'morning') {
    const start = open;
    const end = Math.min(close, start + span);
    return {
      start: formatMinutesToTime(start),
      lunchStart: '',
      lunchEnd: '',
      end: formatMinutesToTime(end),
    };
  }

  if (band === 'mid') {
    // Sábado intermediário: 6h no meio da janela (ex.: 11:00–17:00)
    const mid = open + Math.floor((close - open) / 2);
    const start = Math.max(open, mid - Math.floor(span / 2));
    const end = Math.min(close, start + span);
    return {
      start: formatMinutesToTime(start),
      lunchStart: '',
      lunchEnd: '',
      end: formatMinutesToTime(end),
    };
  }

  const end = close;
  const start = Math.max(open, end - span);
  return {
    start: formatMinutesToTime(start),
    lunchStart: '',
    lunchEnd: '',
    end: formatMinutesToTime(end),
  };
}

function saturdayBandForEmployee(
  emp: Employee
): 'morning' | 'afternoon' | 'mid' {
  if (emp.turno === 'tarde') return 'afternoon';
  if (emp.turno === 'intermediario') return 'mid';
  if (emp.turno === 'manha') return 'morning';
  const start = parseTimeToMinutes(emp.current6x1.start);
  if (start >= 9 * 60 + 30 && start < 11 * 60) return 'mid';
  return start >= 11 * 60 ? 'afternoon' : 'morning';
}

/** Turno de sábado/feriado: Interativa 08–14 (manhã) ou 14–20 (tarde). */
export function resolveSaturdayShift(
  emp: Employee,
  store: StoreConfig
): ShiftWindow {
  const fourMed = isFourMedStoreId(store);
  if (!fourMed) {
    // Farmacêuticos: sábado/feriado invertido em relação à semana
    if (/farma/i.test(emp.cargoId) || /farmac/i.test(emp.cargoId)) {
      // Semana manhã → sábado/feriado tarde; semana tarde → sábado/feriado manhã
      const afternoonWeek =
        emp.turno === 'tarde' ||
        parseTimeToMinutes(emp.current6x1.start) >= 12 * 60;
      return buildSaturdayBandShift(
        afternoonWeek ? 'morning' : 'afternoon',
        store
      );
    }
    // Demais: manhã na semana → 08–14; tarde/intermediário → 14–20
    const band =
      emp.turno === 'tarde' || emp.turno === 'intermediario'
        ? 'afternoon'
        : emp.turno === 'manha'
          ? 'morning'
          : saturdayBandForEmployee(emp);
    return buildSaturdayBandShift(
      band === 'mid' ? 'afternoon' : band,
      store
    );
  }

  const sat = emp.current6x1.saturday;
  if (sat?.start && sat?.end) {
    return {
      start: sat.start,
      lunchStart: sat.lunchStart || '',
      lunchEnd: sat.lunchEnd || '',
      end: sat.end,
    };
  }
  return buildSaturdayBandShift(saturdayBandForEmployee(emp), store);
}

function resolveBaseShift(
  emp: Employee,
  mode: ScheduleMode,
  store: StoreConfig,
  _dayOfWeek: number,
  isSatOrHoliday: boolean,
  openMin: number,
  closeMin: number,
  customShift?: ShiftWindow
): ShiftWindow {
  let shift: ShiftWindow;
  if (customShift) {
    shift = { ...customShift };
  } else if (isSatOrHoliday) {
    // 6x1 e 5x2: sábado/feriado usa o bloco de 6h (não o horário da semana)
    shift = resolveSaturdayShift(emp, store);
  } else if (mode === '6x1') {
    shift = {
      start: emp.current6x1.start,
      lunchStart: emp.current6x1.lunchStart,
      lunchEnd: emp.current6x1.lunchEnd,
      end: emp.current6x1.end,
    };
  } else {
    shift = convert6x1To5x2Shift(emp, store);
  }

  if (!customShift && isSatOrHoliday) {
    // Só encaixa na janela da loja — sem esticar para 8h24 da semana
    const sM = Math.max(openMin, parseTimeToMinutes(shift.start));
    const eM = Math.min(closeMin, parseTimeToMinutes(shift.end));
    if (eM > sM) {
      shift = {
        ...shift,
        start: formatMinutesToTime(sM),
        lunchStart: '',
        lunchEnd: '',
        end: formatMinutesToTime(eM),
      };
    }
  }
  return shift;
}

/** Cargos essenciais (mínimo diário / obrigatório enquanto aberto). */
export function getEssentialCargoIds(cargos: Cargo[]): string[] {
  return cargos.filter((c) => c.requiredWhileOpen).map((c) => c.id);
}

export function isFarmaceuticoEmployee(
  emp: Pick<Employee, 'cargoId'>,
  cargos: Cargo[]
): boolean {
  const cargo = cargos.find((c) => c.id === emp.cargoId);
  return /farmac/i.test(cargo?.name ?? '') || /farma/i.test(emp.cargoId);
}

/** Farmacêutico (CLT ou PJ) não tem 2ª folga — cobre a loja todos os dias abertos. */
export function pharmacistWorksEveryOpenDay(
  emp: Pick<Employee, 'cargoId'>,
  cargos: Cargo[]
): boolean {
  return isFarmaceuticoEmployee(emp, cargos);
}

/**
 * Funções extras que a pessoa cobre no mesmo turno.
 * Regra da farmácia: farmacêutico cobre todos os cargos essenciais
 * (balconista, atendente 1/2, caixa, etc.) além do próprio.
 */
export function getMultiCoverCargoIds(
  emp: Pick<Employee, 'cargoId' | 'contractType' | 'pjCanCoverCargoIds'>,
  cargos: Cargo[]
): string[] {
  const essential = getEssentialCargoIds(cargos).filter(
    (id) => id !== emp.cargoId
  );
  if (isFarmaceuticoEmployee(emp, cargos)) {
    return essential;
  }
  if (emp.contractType === 'PJ') {
    if (emp.pjCanCoverCargoIds && emp.pjCanCoverCargoIds.length > 0) {
      return emp.pjCanCoverCargoIds.filter((id) => id !== emp.cargoId);
    }
    return essential;
  }
  return (emp.pjCanCoverCargoIds ?? []).filter((id) => id !== emp.cargoId);
}

/** @deprecated use getMultiCoverCargoIds — mantido para UI PJ */
export function defaultPjCanCoverCargoIds(
  emp: Pick<Employee, 'cargoId' | 'contractType'>,
  cargos: Cargo[]
): string[] {
  return getMultiCoverCargoIds(emp, cargos);
}

export function employeeCanCoverCargo(
  emp: Employee,
  cargoId: string,
  cargos: Cargo[]
): boolean {
  if (emp.cargoId === cargoId) return true;
  return getMultiCoverCargoIds(emp, cargos).includes(cargoId);
}

/** Compat: PJ cobre cargo principal ou lista / farmacêutico multi-função. */
export function pjCanCoverCargo(emp: Employee, cargoId: string): boolean {
  if (emp.cargoId === cargoId) return true;
  return (emp.pjCanCoverCargoIds ?? []).includes(cargoId);
}

function countsForCargo(
  s: DayEmployeeSchedule,
  cargoId: string,
  allCargos?: Cargo[]
): boolean {
  if (s.cargo.id === cargoId || s.coversCargoId === cargoId) return true;
  if (s.isOff || !s.shift) return false;
  // Farmacêutico (e PJ com lista) conta para outras funções no mesmo turno
  if (allCargos && allCargos.length > 0) {
    return employeeCanCoverCargo(s.employee, cargoId, allCargos);
  }
  // Fallback sem lista de cargos: PJ com pjCanCoverCargoIds
  if (s.employee.contractType === 'PJ') {
    return pjCanCoverCargo(s.employee, cargoId);
  }
  return false;
}

/**
 * Turno 5x2: respeita exatamente entrada, almoço e saída do 6x1.
 * Não altera horário para “encaixar” meta semanal nem cobertura.
 */
export function convert6x1To5x2Shift(
  emp: Employee,
  _store: StoreConfig
): ShiftWindow {
  if (emp.optimizedShift5x2) {
    return { ...emp.optimizedShift5x2 };
  }
  const s6 = emp.current6x1;
  return {
    start: s6.start,
    lunchStart: s6.lunchStart,
    lunchEnd: s6.lunchEnd,
    end: s6.end,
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

function lunchWindowOf(
  shift: ShiftWindow
): { start: number; end: number; dur: number } | null {
  if (!shift.lunchStart || !shift.lunchEnd) return null;
  const start = parseTimeToMinutes(shift.lunchStart);
  const end = parseTimeToMinutes(shift.lunchEnd);
  if (end <= start) return null;
  return { start, end, dur: end - start };
}

function isAtLunchAtMinute(shift: ShiftWindow, minute: number): boolean {
  const lunch = lunchWindowOf(shift);
  if (!lunch) return false;
  return minute >= lunch.start && minute < lunch.end;
}

/** PJ flexível: 9h úteis (modo 9h) ou 8h24; almoço sempre 1h. */
export const PJ_LUNCH_MINUTES = 60;

export function pjWeekdayWorkMinutes(mode: ScheduleMode): number {
  return isNineHourFiveByTwo(mode) ? 9 * 60 : 8 * 60 + 24;
}

function snapToStep(min: number, step = 15): number {
  return Math.round(min / step) * step;
}

function pjPrefersMorning(emp: Employee): boolean {
  // Turno cadastrado manda (usuário altera no formulário)
  if (emp.turno === 'tarde') return false;
  if (emp.turno === 'manha' || emp.turno === 'intermediario') return true;
  // Fallback: texto de disponibilidade
  const hint = (emp.pjAvailability ?? '').toLowerCase();
  if (/tarde|fechamento|noite/.test(hint)) return false;
  if (/manh|abertura|open/.test(hint)) return true;
  return true;
}

/**
 * Cargos dos "requisitos mínimos" diários (ex.: balconista, atendente, farmacêutico).
 * Fallback: todos requiredWhileOpen.
 */
function minimumRequirementCargos(cargos: Cargo[]): Cargo[] {
  const required = cargos.filter((c) => c.requiredWhileOpen);
  const daily = required.filter((c) => getRequiredDailyMin(c) > 0);
  if (daily.length > 0) return daily;
  return required;
}

/**
 * Com `lunchEmpId` em almoço, a loja ainda tem ≥ minPeople trabalhando
 * e todos os requisitos mínimos de cargo cobertos.
 */
function storeMeetsMinRequirementsAt(
  schedules: DayEmployeeSchedule[],
  cargos: Cargo[],
  store: StoreConfig,
  minute: number,
  lunchEmpId: string
): boolean {
  let working = 0;
  const byCargo: Record<string, number> = {};

  for (const s of schedules) {
    if (s.isOff || !s.shift) continue;
    if (s.employee.id === lunchEmpId) continue;
    if (!isEmployeeWorkingAtMinute(s.shift, minute)) continue;
    working++;
    byCargo[s.cargo.id] = (byCargo[s.cargo.id] || 0) + 1;
    if (s.coversCargoId) {
      byCargo[s.coversCargoId] = (byCargo[s.coversCargoId] || 0) + 1;
    }
    for (const extra of getMultiCoverCargoIds(s.employee, cargos)) {
      if (extra === s.cargo.id || extra === s.coversCargoId) continue;
      byCargo[extra] = (byCargo[extra] || 0) + 1;
    }
  }

  // dayOfWeek não disponível aqui — usa mínimo geral (sábado tratado em analyzeDay)
  if (working < store.minPeople) return false;

  for (const c of minimumRequirementCargos(cargos)) {
    const need = Math.max(1, c.minPerHour || 1, getRequiredDailyMin(c));
    if ((byCargo[c.id] || 0) < need) return false;
  }
  return true;
}

function lunchWindowMeetsMinRequirements(
  schedules: DayEmployeeSchedule[],
  cargos: Cargo[],
  store: StoreConfig,
  lunchEmpId: string,
  lunchStart: number,
  lunchEnd: number,
  step = 10
): boolean {
  for (let m = lunchStart; m < lunchEnd; m += step) {
    if (
      !storeMeetsMinRequirementsAt(schedules, cargos, store, m, lunchEmpId)
    ) {
      return false;
    }
  }
  return true;
}

function findPjLunchStart(params: {
  schedules: DayEmployeeSchedule[];
  cargos: Cargo[];
  store: StoreConfig;
  empId: string;
  start: number;
  end: number;
  lunchDur: number;
  preferMorning: boolean;
}): number | null {
  const { schedules, cargos, store, empId, start, end, lunchDur, preferMorning } =
    params;
  const earliest = start + 90;
  const latest = end - 90 - lunchDur;
  if (latest < earliest) {
    // Janela apertada: tenta centro
    const mid = snapToStep(start + Math.floor((end - start - lunchDur) / 2));
    if (
      mid >= start + 45 &&
      mid + lunchDur <= end - 45 &&
      lunchWindowMeetsMinRequirements(
        schedules,
        cargos,
        store,
        empId,
        mid,
        mid + lunchDur
      )
    ) {
      return mid;
    }
    return null;
  }

  const candidates: number[] = [];
  for (let t = earliest; t <= latest; t += 15) candidates.push(t);
  // Preferência: manhã almoça mais cedo (~12h); tarde mais tarde (~16h)
  const ideal = preferMorning
    ? parseTimeToMinutes('12:00')
    : parseTimeToMinutes('16:00');
  candidates.sort(
    (a, b) => Math.abs(a - ideal) - Math.abs(b - ideal) || a - b
  );

  for (const lunchStart of candidates) {
    if (
      lunchWindowMeetsMinRequirements(
        schedules,
        cargos,
        store,
        empId,
        lunchStart,
        lunchStart + lunchDur
      )
    ) {
      return lunchStart;
    }
  }
  return null;
}

/**
 * Aloca PJ flexíveis automaticamente: jornada maleável de 9h (ou 8h24) + 1h almoço.
 * Almoço só entra se, naquele horário, a loja mantém os requisitos mínimos
 * (minPeople + cargos com requiredDailyMin) cobertos sem o PJ.
 */
function autoAllocateFlexiblePjs(params: {
  schedules: DayEmployeeSchedule[];
  cargos: Cargo[];
  store: StoreConfig;
  mode: ScheduleMode;
  openMin: number;
  closeMin: number;
  isSaturday: boolean;
  year: number;
  monthIndex: number;
  day: number;
  dayOfWeek: number;
  overrides: DayOverridesMap;
}): {
  schedules: DayEmployeeSchedule[];
  assignments: {
    empId: string;
    shift: ShiftWindow;
    coversCargoId?: string;
  }[];
} {
  const {
    cargos,
    store,
    mode,
    openMin,
    closeMin,
    isSaturday,
    year,
    monthIndex,
    day,
    dayOfWeek,
    overrides,
  } = params;
  const next = [...params.schedules];
  const assignments: {
    empId: string;
    shift: ShiftWindow;
    coversCargoId?: string;
  }[] = [];

  const weekIndex = getSundayWeekIndexInMonth(year, monthIndex, day);
  const workMin = isSaturday
    ? SATURDAY_WORK_MINUTES
    : pjWeekdayWorkMinutes(mode);
  const lunchDur = isSaturday ? 0 : PJ_LUNCH_MINUTES;
  const span = workMin + lunchDur;

  const freeIdx = next
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => {
      if (!s.isPjFlexible) return false;
      const ov = overrides[s.employee.id]?.[day];
      if (ov?.isOff === true) return false;
      // Horário manual (não auto) permanece; autoGenerated é recalculado
      if (ov?.customShift && !ov.autoGenerated) return false;
      if (s.shift) return false;
      if (s.isOff) return false;
      // Plantão de sábado: não aloca PJ fora do pool
      const satPool = store.saturdayRotationEmployeeIds ?? [];
      if (dayOfWeek === 6 && satPool.length > 0) {
        const onDuty = getSaturdayRotationWorkerId(store, weekIndex);
        if (!onDuty || s.employee.id !== onDuty) return false;
      }
      // Farmacêutico: todos os dias abertos. Outros PJ flexíveis: folga rotativa.
      if (
        isFiveByTwoMode(mode) &&
        dayOfWeek !== 0 &&
        !pharmacistWorksEveryOpenDay(s.employee, cargos) &&
        !isFirstScheduleWeek(year, monthIndex, day) &&
        !isDecemberYearEndWorkDays(monthIndex, day)
      ) {
        const rotating = getRotatingSecondRestDay(s.employee, weekIndex, mode);
        if (dayOfWeek === rotating) return false;
      }
      return true;
    })
    // Manhã/abertura primeiro; tarde/fechamento depois
    .sort((a, b) => {
      const am = pjPrefersMorning(a.s.employee) ? 0 : 1;
      const bm = pjPrefersMorning(b.s.employee) ? 0 : 1;
      return am - bm;
    });

  // Marca folga: plantão de sábado ou 2ª folga rotativa (PJ não-farmacêutico)
  const satPoolMark = store.saturdayRotationEmployeeIds ?? [];
  const satOnDuty =
    dayOfWeek === 6 && satPoolMark.length > 0
      ? getSaturdayRotationWorkerId(store, weekIndex)
      : null;
  for (let i = 0; i < next.length; i++) {
    const s = next[i];
    if (!s.isPjFlexible || s.shift || s.isOff) continue;
    if (overrides[s.employee.id]?.[day]?.isOff !== undefined) continue;
    if (overrides[s.employee.id]?.[day]?.customShift) continue;
    if (dayOfWeek === 6 && satPoolMark.length > 0) {
      if (!satOnDuty || s.employee.id !== satOnDuty) {
        next[i] = {
          ...s,
          isOff: true,
          shift: null,
          workedMinutes: 0,
          shiftLabel: 'F',
        };
      }
      continue;
    }
    if (pharmacistWorksEveryOpenDay(s.employee, cargos)) continue;
    if (!isFiveByTwoMode(mode) || dayOfWeek === 0) continue;
    if (isFirstScheduleWeek(year, monthIndex, day)) continue;
    if (isDecemberYearEndWorkDays(monthIndex, day)) continue;
    const rotating = getRotatingSecondRestDay(s.employee, weekIndex, mode);
    if (dayOfWeek === rotating) {
      next[i] = {
        ...s,
        isOff: true,
        shift: null,
        workedMinutes: 0,
        shiftLabel: 'F',
      };
    }
  }

  // 1ª passagem: encaixa jornada maleável (almoço provisório no horário ideal)
  const placedIdx: number[] = [];
  for (const { s, i } of freeIdx) {
    if (next[i].isOff) continue;

    const preferMorning = pjPrefersMorning(s.employee);
    let start: number;
    let end: number;
    if (preferMorning) {
      start = openMin;
      end = Math.min(closeMin, start + span);
      if (end - start < workMin + (lunchDur > 0 ? lunchDur : 0) - 5) {
        end = Math.min(closeMin, openMin + span);
        start = Math.max(openMin, end - span);
      }
    } else {
      end = closeMin;
      start = Math.max(openMin, end - span);
      if (end - start < workMin + (lunchDur > 0 ? lunchDur : 0) - 5) {
        start = openMin;
        end = Math.min(closeMin, start + span);
      }
    }

    start = snapToStep(start);
    end = snapToStep(end);
    if (end <= start + workMin) continue;

    let lunchStart = '';
    let lunchEnd = '';
    if (lunchDur > 0) {
      const ideal = preferMorning
        ? parseTimeToMinutes('12:00')
        : parseTimeToMinutes('16:00');
      let ls = Math.max(start + 90, Math.min(ideal, end - 90 - lunchDur));
      ls = snapToStep(ls);
      if (ls + lunchDur > end - 45) ls = end - 45 - lunchDur;
      if (ls < start + 45) ls = start + 45;
      lunchStart = formatMinutesToTime(ls);
      lunchEnd = formatMinutesToTime(ls + lunchDur);
    }

    const shift: ShiftWindow = {
      start: formatMinutesToTime(start),
      lunchStart,
      lunchEnd,
      end: formatMinutesToTime(end),
    };

    next[i] = {
      ...next[i],
      isOff: false,
      shift,
      workedMinutes: getWorkedMinutes(shift),
      shiftLabel: 'PJ',
    };
    placedIdx.push(i);
  }

  // 2ª passagem: ajusta almoço só onde os 3 requisitos mínimos continuam ok
  for (const i of placedIdx) {
    const s = next[i];
    if (!s.shift || lunchDur <= 0) {
      if (s.shift) {
        assignments.push({ empId: s.employee.id, shift: s.shift });
      }
      continue;
    }

    const preferMorning = pjPrefersMorning(s.employee);
    const start = parseTimeToMinutes(s.shift.start);
    const end = parseTimeToMinutes(s.shift.end);
    const ls = findPjLunchStart({
      schedules: next,
      cargos,
      store,
      empId: s.employee.id,
      start,
      end,
      lunchDur,
      preferMorning,
    });

    let shift = s.shift;
    if (ls != null) {
      shift = {
        ...s.shift,
        lunchStart: formatMinutesToTime(ls),
        lunchEnd: formatMinutesToTime(ls + lunchDur),
      };
    } else {
      // Sem janela segura: tenta deslocar a jornada (±1h) até achar almoço válido
      let found: ShiftWindow | null = null;
      for (const delta of [0, -60, 60, -30, 30, -90, 90]) {
        const st = snapToStep(
          Math.max(openMin, start + delta)
        );
        const en = Math.min(closeMin, st + span);
        if (en - st < workMin + lunchDur - 5) continue;
        const lunch = findPjLunchStart({
          schedules: next.map((row, idx) =>
            idx === i
              ? {
                  ...row,
                  shift: {
                    start: formatMinutesToTime(st),
                    lunchStart: '',
                    lunchEnd: '',
                    end: formatMinutesToTime(en),
                  },
                }
              : row
          ),
          cargos,
          store,
          empId: s.employee.id,
          start: st,
          end: en,
          lunchDur,
          preferMorning,
        });
        if (lunch == null) continue;
        found = {
          start: formatMinutesToTime(st),
          lunchStart: formatMinutesToTime(lunch),
          lunchEnd: formatMinutesToTime(lunch + lunchDur),
          end: formatMinutesToTime(en),
        };
        break;
      }
      if (found) shift = found;
      // Se ainda não houver janela, mantém provisório (melhor ter farmacêutico
      // na loja); o relatório de almoço aponta o risco.
    }

    next[i] = {
      ...next[i],
      shift,
      workedMinutes: getWorkedMinutes(shift),
    };
    assignments.push({ empId: s.employee.id, shift });
  }

  return { schedules: next, assignments };
}

/**
 * Relatório de almoço (somente leitura — não altera horários CLT/PJ).
 * Conta quantas pessoas almoçam juntas e se cargos obrigatórios ficam descobertos.
 */
export function buildLunchCoverageReport(params: {
  schedules: DayEmployeeSchedule[];
  cargos: Cargo[];
  openMin: number;
  closeMin: number;
}): LunchCoverageReport {
  const { schedules, cargos, openMin, closeMin } = params;
  const step = 10;

  type Bucket = { minutes: number[]; names: Set<string>; count: number };
  const concurrentBuckets: Bucket[] = [];
  let peakAtLunch = 0;

  const riskMinutes: Record<string, number[]> = {};
  const riskLunchNames: Record<string, Set<string>> = {};

  for (const c of cargos) {
    if (c.requiredWhileOpen) {
      riskMinutes[c.id] = [];
      riskLunchNames[c.id] = new Set();
    }
  }

  for (let m = openMin; m < closeMin; m += step) {
    const atLunch = schedules.filter(
      (s) => !s.isOff && s.shift && isAtLunchAtMinute(s.shift, m)
    );
    const count = atLunch.length;
    if (count > peakAtLunch) peakAtLunch = count;

    if (count >= 2) {
      const names = atLunch.map((s) => s.employee.name);
      const last = concurrentBuckets[concurrentBuckets.length - 1];
      const sameGroup =
        last &&
        last.count === count &&
        last.minutes[last.minutes.length - 1] === m - step &&
        names.every((n) => last.names.has(n)) &&
        last.names.size === names.length;
      if (sameGroup) {
        last.minutes.push(m);
      } else {
        concurrentBuckets.push({
          minutes: [m],
          names: new Set(names),
          count,
        });
      }
    }

    for (const c of cargos) {
      if (!riskMinutes[c.id]) continue;
      const need = Math.max(
        1,
        c.minPerHour || 1,
        getRequiredDailyMin(c)
      );
      let present = 0;
      const lunching: string[] = [];
      for (const s of schedules) {
        if (s.isOff || !s.shift) continue;
        if (!countsForCargo(s, c.id, cargos)) continue;
        if (isEmployeeWorkingAtMinute(s.shift, m)) {
          present++;
        } else if (isAtLunchAtMinute(s.shift, m)) {
          lunching.push(s.employee.name);
        }
      }
      if (present < need && lunching.length > 0) {
        riskMinutes[c.id].push(m);
        for (const n of lunching) riskLunchNames[c.id].add(n);
      }
    }
  }

  const concurrentLunches: LunchOverlapInterval[] = concurrentBuckets.map(
    (b) => {
      const startMin = b.minutes[0];
      const endMin = b.minutes[b.minutes.length - 1] + step;
      return {
        startMin,
        endMin,
        label: `${formatMinutesToTime(startMin)}–${formatMinutesToTime(endMin)}`,
        peopleCount: b.count,
        names: [...b.names].sort((a, c) => a.localeCompare(c, 'pt-BR')),
      };
    }
  );

  const coverageRisks: LunchCoverageRisk[] = cargos
    .filter((c) => (riskMinutes[c.id]?.length ?? 0) > 0)
    .map((c) => ({
      cargoName: c.name,
      intervals: mergeMinuteGaps(riskMinutes[c.id], step),
      atLunchNames: [...(riskLunchNames[c.id] ?? [])].sort((a, b) =>
        a.localeCompare(b, 'pt-BR')
      ),
    }));

  return {
    peakAtLunch,
    concurrentLunches,
    coverageRisks,
    hasIntercorrencia: coverageRisks.length > 0,
  };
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
  const collectiveHolidayOff = isClosedHolidayDay(store, monthIndex, day);
  const isHoliday =
    collectiveHolidayOff || isOpenHolidayDay(store, monthIndex, day);
  // Domingo fechado OU feriado coletivo (Natal / Ano Novo / FourMed: feriados).
  // Farmácia: demais feriados a loja trabalha em horário de sábado.
  const storeClosed =
    isStoreClosedOnWeekday(dayOfWeek, store) || collectiveHolidayOff;
  // Horário de sábado só em feriados em que a loja trabalha
  const isSatOrHoliday =
    dayOfWeek === 6 || (isHoliday && !collectiveHolidayOff);
  const effectiveOpenTime = storeClosed
    ? '00:00'
    : isSatOrHoliday
      ? store.saturdayOpenTime ?? '09:00'
      : store.openTime;
  const effectiveCloseTime = storeClosed
    ? '00:00'
    : isSatOrHoliday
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

  // Loja fechada (domingo / feriado coletivo): todos de folga, sem alertas
  if (storeClosed) {
    const schedules: DayEmployeeSchedule[] = effectiveEmployees.map((emp) => {
      const cargo = cargoMap.get(emp.cargoId) ?? fallbackCargo;
      const setor = setorMap.get(emp.setorId) ?? fallbackSetor;
      const onVacation = overrides[emp.id]?.[day]?.reason === 'ferias';
      return {
        employee: emp,
        cargo,
        setor,
        isOff: true,
        absenceReason: onVacation
          ? ('ferias' as const)
          : collectiveHolidayOff
            ? ('folga' as const)
            : undefined,
        isPjFlexible: emp.contractType === 'PJ' && emp.pjNoFixedSchedule,
        isOvertime: false,
        shift: null,
        workedMinutes: 0,
        shiftLabel: onVacation
          ? 'FE'
          : collectiveHolidayOff || isHoliday
            ? 'FER'
            : 'F',
      };
    });
    return {
      day,
      dayOfWeek,
      isHoliday,
      effectiveOpenTime,
      effectiveCloseTime,
      schedules,
      hourlyCoverage: Array.from({ length: 16 }, (_, i) => ({
        hour: 7 + i,
        total: 0,
        byCargo: {},
      })),
      criticalGaps: [],
      belowMinIntervals: [],
      lunchAloneAlerts: [],
      alertCount: 0,
      peakPeople: 0,
      autoPjAssignments: [],
      lunchReport: {
        peakAtLunch: 0,
        concurrentLunches: [],
        coverageRisks: [],
        hasIntercorrencia: false,
      },
    };
  }

  let schedules: DayEmployeeSchedule[] = effectiveEmployees.map((emp) => {
    const cargo = cargoMap.get(emp.cargoId) ?? fallbackCargo;
    const setor = setorMap.get(emp.setorId) ?? fallbackSetor;
    const override = overrides[emp.id]?.[day];

    // PJ sem horário fixo (manual respeitado; autoGenerated é recalculado depois)
    if (emp.contractType === 'PJ' && emp.pjNoFixedSchedule) {
      const weekIndexPj = getSundayWeekIndexInMonth(year, monthIndex, day);
      const satPool = store.saturdayRotationEmployeeIds ?? [];
      // Plantão de sábado: PJ flexível folga, salvo se for o rotativo da semana
      if (
        dayOfWeek === 6 &&
        satPool.length > 0 &&
        override?.isOff !== false &&
        !(
          override?.customShift &&
          !override.isOff &&
          !override.autoGenerated
        )
      ) {
        const onDuty = getSaturdayRotationWorkerId(store, weekIndexPj);
        if (!onDuty || emp.id !== onDuty) {
          const pjVac = override?.isOff === true && override?.reason === 'ferias';
          return {
            employee: emp,
            cargo,
            setor,
            isOff: true,
            absenceReason: pjVac ? 'ferias' : override?.reason ?? 'folga',
            isPjFlexible: true,
            isOvertime: false,
            shift: null,
            workedMinutes: 0,
            shiftLabel: pjVac ? 'FE' : 'F',
          };
        }
      }

      const manualShift =
        override?.customShift &&
        !override.isOff &&
        !override.autoGenerated
          ? override.customShift
          : null;
      if (manualShift) {
        let pjShift = manualShift;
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
          coversCargoId: override.coversCargoId,
        };
      }
      const pjOff = override?.isOff ?? false;
      const pjVac = pjOff && override?.reason === 'ferias';
      return {
        employee: emp,
        cargo,
        setor,
        isOff: pjOff,
        absenceReason: pjVac
          ? 'ferias'
          : pjOff
            ? override?.reason ?? 'folga'
            : undefined,
        isPjFlexible: true,
        isOvertime: false,
        shift: null,
        workedMinutes: 0,
        shiftLabel: pjVac ? 'FE' : pjOff ? 'F' : 'PJ',
      };
    }

    // CLT (ou PJ com horário fixo)
    // Semana = domingo→sábado (não blocos 1–7 do mês), senão a 2ª folga
    // muda no meio da semana e o funcionário fica com 3 folgas.
    const weekIndex = getSundayWeekIndexInMonth(year, monthIndex, day);
    const isRotating = emp.restMode !== 'fixa';

    let isOff = false;
    if (override?.isOff !== undefined) {
      isOff = override.isOff;
    } else {
      const rotationPool = store.saturdayRotationEmployeeIds ?? [];
      // Plantão de sábado configurado: só o rotativo da semana trabalha;
      // demais folgam — independente de restDays5x2 legado (ex. [0,5]).
      if (dayOfWeek === 6 && rotationPool.length > 0) {
        const onDuty = getSaturdayRotationWorkerId(store, weekIndex);
        isOff = !onDuty || emp.id !== onDuty;
      } else {
        // Semana com feriado coletivo (ex. Natal): 2ª folga = o feriado (já storeClosed).
        // Nos outros dias dessa semana ninguém usa a folga Mon–Sáb habitual.
        const holidaysInWeek = getTeamHolidaysInSundayWeek(
          year,
          monthIndex,
          day,
          store
        );
        if (holidaysInWeek.length > 0) {
          isOff = false;
        } else if (pharmacistWorksEveryOpenDay(emp, cargos)) {
          // Farmacêutico: sem 2ª folga — só folga quando a loja fecha
          isOff = false;
        } else if (mode === '6x1') {
          // Domingo já tratado como loja fechada. Folga 6x1 rotaciona em Mon–Sáb.
          let rest6 = emp.current6x1.restDayOfWeek;
          if (rest6 === 0) rest6 = 1;
          const effectiveRest6x1 = isRotating
            ? MON_SAT_DAYS[
                (Math.max(
                  0,
                  MON_SAT_DAYS.indexOf(rest6 as (typeof MON_SAT_DAYS)[number])
                ) +
                  weekIndex) %
                  MON_SAT_DAYS.length
              ]
            : rest6 === 0
              ? 1
              : rest6;
          isOff = dayOfWeek === effectiveRest6x1;
        } else {
          // 5x2 / 5x2_9h
          const second = getRotatingSecondRestDay(emp, weekIndex, mode);
          if (second === 6) {
            // Folga sáb+dom (sem pool de plantão): sábado também é folga
            isOff = dayOfWeek === 6;
          } else if (
            isFirstScheduleWeek(year, monthIndex, day) ||
            isDecemberYearEndWorkDays(monthIndex, day)
          ) {
            // 1ª semana da escala e 28–31/dez: sem 2ª folga (cai no dia 1º)
            isOff = false;
          } else {
            // Domingo fechado + 1 folga rotativa Seg–Sex
            isOff = dayOfWeek === second;
          }
        }
      }
    }

    // Férias confirmadas são imutáveis (HE/otimizador não convocam)
    const onVacation = isOff && override?.reason === 'ferias';
    const absenceReason = onVacation
      ? ('ferias' as const)
      : isOff
        ? override?.reason ?? ('folga' as const)
        : undefined;

    // No cenário hora_extra ou contratacao_hora_extra, se for dia crítico, reduz folgas ou estende turno
    let isOvertime = override?.isOvertime ?? false;
    const canDoOvertime =
      emp.allowOvertime !== undefined ? emp.allowOvertime : emp.contractType === 'CLT';
    const holidaysInWeekForOt = getTeamHolidaysInSundayWeek(
      year,
      monthIndex,
      day,
      store
    );
    const satRotationConfigured =
      (store.saturdayRotationEmployeeIds ?? []).length > 0;
    if (
      !onVacation &&
      isFiveByTwoMode(mode) &&
      canDoOvertime &&
      (scenario === 'hora_extra' || scenario === 'contratacao_hora_extra') &&
      isOff &&
      cargo?.requiredWhileOpen &&
      dayOfWeek !== 0 &&
      // Sábado com plantão: não convoca o restante da equipe
      !(dayOfWeek === 6 && satRotationConfigured) &&
      holidaysInWeekForOt.length === 0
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
        absenceReason,
        isPjFlexible: false,
        isOvertime: false,
        shift: null,
        workedMinutes: 0,
        shiftLabel: onVacation ? 'FE' : 'F',
      };
    }

    let shift = resolveBaseShift(
      emp,
      mode,
      store,
      dayOfWeek,
      isSatOrHoliday,
      openMin,
      closeMin,
      override?.customShift
    );

    // Se hora extra estendida no cenário
    const maxExtraMin = (store.maxOvertimeHoursPerDay ?? 2) * 60;
    if (
      isFiveByTwoMode(mode) &&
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
    const satPlantao =
      dayOfWeek === 6 &&
      (store.saturdayRotationEmployeeIds?.length ?? 0) > 0;
    const shiftLabel = satPlantao
      ? 'Plantão'
      : dayOfWeek === 6
        ? `S${emp.shiftCode}`
        : emp.shiftCode || '1';

    return {
      employee: emp,
      cargo,
      setor,
      isOff: false,
      isPjFlexible: false,
      isOvertime,
      shift,
      workedMinutes,
      shiftLabel: isOvertime && !satPlantao ? `${shiftLabel}+` : shiftLabel,
      coversCargoId: override?.coversCargoId,
    };
  });

  // PJ flexível: aloca 9h (ou 8h24) + 1h almoço, horários maleáveis.
  // Almoço só em janela em que a loja mantém os requisitos mínimos.
  const autoPj = autoAllocateFlexiblePjs({
    schedules,
    cargos,
    store,
    mode,
    openMin,
    closeMin,
    isSaturday: isSatOrHoliday,
    year,
    monthIndex,
    day,
    dayOfWeek,
    overrides,
  });
  schedules = autoPj.schedules;
  const autoPjAssignments = autoPj.assignments;

  // Relatório de almoço (somente leitura — não altera CLT nem PJ)
  const lunchReport = buildLunchCoverageReport({
    schedules,
    cargos,
    openMin,
    closeMin,
  });

  // Análise minuto a minuto (passo de 10 min) durante horário efetivo da loja
  const step = 10;

  const criticalGapsMap: Record<string, number[]> = {};
  const lunchAloneMap: Record<string, number[]> = {};
  const belowMinMinutes: number[] = [];

  cargos.forEach((c) => {
    if (c.requiredWhileOpen) {
      criticalGapsMap[c.id] = [];
    }
    if (c.alertLunchWithoutCover) {
      lunchAloneMap[c.id] = [];
    }
  });

  // Plantão de sábado (ex. FourMed): só mínimo de pessoas, sem exigir todos os cargos
  const saturdayPlantao =
    dayOfWeek === 6 && (store.saturdayRotationEmployeeIds?.length ?? 0) > 0;
  const minPeopleToday = effectiveMinPeople(store, dayOfWeek);

  let peakPeople = 0;

  for (let m = openMin; m < closeMin; m += step) {
    let totalAtM = 0;
    const byCargoAtM: Record<string, number> = {};

    for (const s of schedules) {
      if (s.isOff || !s.shift) continue;
      if (isEmployeeWorkingAtMinute(s.shift, m)) {
        totalAtM++;
        byCargoAtM[s.cargo.id] = (byCargoAtM[s.cargo.id] || 0) + 1;
        if (s.coversCargoId) {
          byCargoAtM[s.coversCargoId] =
            (byCargoAtM[s.coversCargoId] || 0) + 1;
        }
        // Farmacêutico / multi-função: conta em várias funções no mesmo turno
        for (const extra of getMultiCoverCargoIds(s.employee, cargos)) {
          if (extra === s.cargo.id || extra === s.coversCargoId) continue;
          byCargoAtM[extra] = (byCargoAtM[extra] || 0) + 1;
        }
      }
    }

    if (totalAtM > peakPeople) peakPeople = totalAtM;

    // Mínimo geral só cobra cargos ativos neste minuto (ex.: 18h–19h só Compras → 1)
    const activeRequiredCount = cargos.filter((c) =>
      isCargoRequiredAtMinute(c, m, openMin, closeMin)
    ).length;
    const minAtMinute =
      activeRequiredCount > 0
        ? Math.min(minPeopleToday, Math.max(1, activeRequiredCount))
        : 0;
    if (minAtMinute > 0 && totalAtM < minAtMinute) {
      belowMinMinutes.push(m);
    }

    if (!saturdayPlantao) {
      for (const c of cargos) {
        if (!isCargoRequiredAtMinute(c, m, openMin, closeMin)) continue;
        const need = Math.max(
          1,
          c.minPerHour || 1,
          c.requiredWhileOpen ? 1 : 0,
          getRequiredDailyMin(c) > 0 ? 1 : 0
        );
        const count = byCargoAtM[c.id] || 0;
        if (count < need) {
          const someoneAtLunch = schedules.some((s) => {
            if (!countsForCargo(s, c.id, cargos) || s.isOff || !s.shift)
              return false;
            return isAtLunchAtMinute(s.shift, m);
          });

          if (someoneAtLunch && c.alertLunchWithoutCover) {
            if (!lunchAloneMap[c.id]) lunchAloneMap[c.id] = [];
            lunchAloneMap[c.id].push(m);
          } else if (!someoneAtLunch && criticalGapsMap[c.id]) {
            criticalGapsMap[c.id].push(m);
          }
        }
      }
    }
  }

  // Se ainda faltou o mínimo diário (ex.: só 1 pessoa no cargo e folga manual), marca o dia inteiro
  if (!saturdayPlantao) {
    for (const c of cargos) {
      if (!c.requiredWhileOpen) continue;
      const min = getRequiredDailyMin(c);
      if (min <= 0) continue;
      const present = schedules.filter(
        (s) => countsForCargo(s, c.id, cargos) && isEmployeePresentOnDay(s)
      ).length;
      if (present < min) {
        if (!criticalGapsMap[c.id]) criticalGapsMap[c.id] = [];
        for (let m = openMin; m < closeMin; m += step) {
          criticalGapsMap[c.id].push(m);
        }
      }
    }
  }

  const criticalGaps = cargos
    .filter(
      (c) =>
        c.requiredWhileOpen &&
        criticalGapsMap[c.id]?.length > 0
    )
    .map((c) => ({
      cargoName: c.name,
      intervals: mergeMinuteGaps(criticalGapsMap[c.id], step),
    }));

  const lunchAloneAlerts = cargos
    .filter((c) => lunchAloneMap[c.id]?.length > 0)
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
    autoPjAssignments,
    lunchReport,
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
  const scheduleDays = getScheduleDays(year, monthIndex);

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

    for (const d of scheduleDays) {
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

      const openMin = parseTimeToMinutes(analysis.effectiveOpenTime);
      const closeMin = parseTimeToMinutes(analysis.effectiveCloseTime);
      if (closeMin > openMin) {
        const openHour = Math.floor(openMin / 60);
        const closeHour = Math.ceil(closeMin / 60);
        const dayMinPeople = effectiveMinPeople(store, analysis.dayOfWeek);
        analysis.hourlyCoverage.forEach((hc) => {
          if (hc.hour >= openHour && hc.hour < closeHour) {
            totalSlots++;
            if (hc.total >= dayMinPeople) coveredSlots++;
          }
        });
      }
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
 * 1) Distribui folgas 6x1/5x2 para nunca zerar balconista, atendente e farmacêutico no dia.
 * 2) Aloca PJs flexíveis automaticamente nas lacunas restantes.
 * Folgas manuais (override) continuam podendo ser aplicadas depois pelo usuário.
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

  const scheduleDays = getScheduleDays(year, monthIndex);

  // Medir alertas antes
  let alertsBefore = 0;
  for (const d of scheduleDays) {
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
  const cargoRest6x1Count: Record<string, number[]> = {};

  // Processa por cargo para espalhar folgas entre colegas do mesmo papel
  const byCargo = new Map<string, Employee[]>();
  for (const emp of employees) {
    if (emp.contractType === 'PJ' && emp.pjNoFixedSchedule) continue;
    // Preserva padrão sáb+dom (FourMed) — otimizador não redistribui Seg–Sex
    if (hasWeekendRestPattern(emp)) continue;
    const list = byCargo.get(emp.cargoId) ?? [];
    list.push(emp);
    byCargo.set(emp.cargoId, list);
  }

  const optimizedById = new Map<string, Employee>();

  for (const [cId, group] of byCargo) {
    if (!cargoOffCount[cId]) cargoOffCount[cId] = [0, 0, 0, 0, 0, 0, 0];
    if (!cargoRest6x1Count[cId]) cargoRest6x1Count[cId] = [0, 0, 0, 0, 0, 0, 0];
    const cargo = cargos.find((c) => c.id === cId);
    const dailyMin = cargo ? getRequiredDailyMin(cargo) : 0;

    group.forEach((emp) => {
      // 6x1: folga extra só em Mon–Sáb (domingo já é fechamento da loja)
      const rest6Order = [...MON_SAT_DAYS].sort((a, b) => {
        const coverPenaltyA =
          dailyMin > 0 &&
          cargoRest6x1Count[cId][a] >= Math.max(0, group.length - dailyMin)
            ? 1000
            : 0;
        const coverPenaltyB =
          dailyMin > 0 &&
          cargoRest6x1Count[cId][b] >= Math.max(0, group.length - dailyMin)
            ? 1000
            : 0;
        const scoreA =
          coverPenaltyA + cargoRest6x1Count[cId][a] * 100 + globalOffCount[a];
        const scoreB =
          coverPenaltyB + cargoRest6x1Count[cId][b] * 100 + globalOffCount[b];
        return scoreA - scoreB;
      });
      const rest6 = rest6Order[0];

      // 5x2: domingo fixo + 1 folga rotativa Seg–Sex (mesma nos modos 8h24 e 9h)
      const restPool = getSecondRestDayPool(mode);
      const rotatingOrder = [...restPool].sort((a, b) => {
        const coverPenaltyA =
          dailyMin > 0 &&
          cargoOffCount[cId][a] >= Math.max(0, group.length - dailyMin)
            ? 1000
            : 0;
        const coverPenaltyB =
          dailyMin > 0 &&
          cargoOffCount[cId][b] >= Math.max(0, group.length - dailyMin)
            ? 1000
            : 0;
        const scoreA =
          coverPenaltyA + cargoOffCount[cId][a] * 100 + globalOffCount[a];
        const scoreB =
          coverPenaltyB + cargoOffCount[cId][b] * 100 + globalOffCount[b];
        return scoreA - scoreB;
      });
      const rotating = rotatingOrder[0];

      cargoRest6x1Count[cId][rest6]++;
      cargoOffCount[cId][rotating]++;
      globalOffCount[rest6]++;
      globalOffCount[rotating]++;

      optimizedById.set(emp.id, {
        ...emp,
        current6x1: {
          ...emp.current6x1,
          restDayOfWeek: rest6,
        },
        restDays5x2: [0, rotating] as [number, number],
        restMode: 'rotativa',
        optimizedShift5x2: undefined,
      });
    });
  }

  const optimizedEmployees = enforceSetorSecondRestSpacing(
    employees.map((emp) => optimizedById.get(emp.id) ?? emp)
  );

  // Passo 2: Alocar nossos PJs flexíveis automaticamente nos horários necessários
  const newOverrides: DayOverridesMap = {};
  const flexPjs = optimizedEmployees.filter(
    (e) => e.contractType === 'PJ' && e.pjNoFixedSchedule
  );
  let pjAllocationsCount = 0;

  // Preserva overrides de férias (imutáveis)
  for (const [empId, byDay] of Object.entries(overrides ?? {})) {
    for (const [dayKey, ov] of Object.entries(byDay ?? {})) {
      if (ov?.reason === 'ferias' && ov.isOff) {
        newOverrides[empId] = {
          ...(newOverrides[empId] || {}),
          [Number(dayKey)]: { ...ov },
        };
      }
    }
  }

  if (flexPjs.length > 0) {
    // 2A) Cargos obrigatórios com PJs flexíveis (ex: Farmacêutico PJ) cobrem 100% do horário da loja
    const requiredCargos = cargos.filter((c) => c.requiredWhileOpen);
    for (const reqCargo of requiredCargos) {
      const cargoPjs = flexPjs.filter((p) => p.cargoId === reqCargo.id);
      if (cargoPjs.length < 2) continue;

      for (const d of scheduleDays) {
        const dow = getDayOfWeek(year, monthIndex, d);
        const isHol = isClosedHolidayDay(store, monthIndex, d);
        if (isStoreClosedOnWeekday(dow, store) || isHol) {
          for (const pj of cargoPjs.slice(0, 2)) {
            if (overrides[pj.id]?.[d]?.reason === 'ferias') continue;
            newOverrides[pj.id] = {
              ...(newOverrides[pj.id] || {}),
              [d]: { isOff: true },
            };
          }
          continue;
        }
        if (
          cargoPjs.some((pj) => overrides[pj.id]?.[d]?.reason === 'ferias')
        ) {
          continue;
        }
        const satHours =
          dow === 6 || isOpenHolidayDay(store, monthIndex, d);
        const dOpen = satHours ? satOpen : storeOpen;
        const dClose = satHours ? satClose : storeClose;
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

    // 2B) Para cada dia da escala, aloca PJs disponíveis nas lacunas de cargo obrigatório ou mínimo de pessoas
    for (const d of scheduleDays) {
      const dow = getDayOfWeek(year, monthIndex, d);
      if (
        isStoreClosedOnWeekday(dow, store) ||
        isClosedHolidayDay(store, monthIndex, d)
      ) {
        continue;
      }
      const satHours = dow === 6 || isOpenHolidayDay(store, monthIndex, d);
      const dOpen = satHours ? satOpen : storeOpen;
      const dClose = satHours ? satClose : storeClose;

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
  for (const d of scheduleDays) {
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

export interface DateRangeCoverageSummary {
  days: DayAnalysis[];
  totalAlerts: number;
  daysWithCriticalGaps: number;
  vacationHeadcountByDay: Record<number, number>;
  avgCoveragePct: number;
}

/** Agrega analyzeDay no intervalo (mês/escala) para impacto de férias. */
export function analyzeDateRange(params: {
  year: number;
  monthIndex: number;
  store: StoreConfig;
  setores: Setor[];
  cargos: Cargo[];
  employees: Employee[];
  mode: ScheduleMode;
  scenario: ScenarioType;
  overrides: DayOverridesMap;
  days?: number[];
}): DateRangeCoverageSummary {
  const days =
    params.days ?? getScheduleDays(params.year, params.monthIndex);
  const analyses = days.map((day) =>
    analyzeDay({ ...params, day })
  );
  let totalAlerts = 0;
  let daysWithCriticalGaps = 0;
  let coverageSum = 0;
  const vacationHeadcountByDay: Record<number, number> = {};

  for (const a of analyses) {
    totalAlerts += a.alertCount;
    if (a.criticalGaps.some((g) => g.intervals.length > 0)) {
      daysWithCriticalGaps += 1;
    }
    vacationHeadcountByDay[a.day] = a.schedules.filter(
      (s) => s.isOff && s.absenceReason === 'ferias'
    ).length;
    const openHours = a.hourlyCoverage.filter((h) => {
      const m = h.hour * 60;
      const o = parseTimeToMinutes(a.effectiveOpenTime);
      const c = parseTimeToMinutes(a.effectiveCloseTime);
      return c > o && m >= o && m < c;
    });
    if (openHours.length === 0) continue;
    const minP = effectiveMinPeople(params.store, a.dayOfWeek);
    const ok = openHours.filter((h) => h.total >= minP).length;
    coverageSum += ok / openHours.length;
  }

  const openDays = analyses.filter(
    (a) => a.effectiveOpenTime !== '00:00'
  ).length;

  return {
    days: analyses,
    totalAlerts,
    daysWithCriticalGaps,
    vacationHeadcountByDay,
    avgCoveragePct: openDays ? (coverageSum / openDays) * 100 : 100,
  };
}
