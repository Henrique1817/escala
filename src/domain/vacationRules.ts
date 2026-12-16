import type {
  Cargo,
  Employee,
  StoreConfig,
  VacationAccrual,
  VacationPeriod,
} from '../types/schedule';

// ─── Datas ISO ───────────────────────────────────────────────────────────────
export function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function addDays(iso: string, n: number): string {
  const d = parseIso(iso);
  d.setDate(d.getDate() + n);
  return toIso(d);
}

/** b − a em dias */
export function diffDays(a: string, b: string): number {
  return Math.round((parseIso(b).getTime() - parseIso(a).getTime()) / 86_400_000);
}

export function addYears(iso: string, n: number): string {
  const d = parseIso(iso);
  d.setFullYear(d.getFullYear() + n);
  return toIso(d);
}

export function formatBr(iso: string, withYear = true): string {
  const [y, m, d] = iso.split('-');
  return withYear ? `${d}/${m}/${y}` : `${d}/${m}`;
}

export function todayIso(): string {
  return toIso(new Date());
}

export function minIso(a: string, b: string): string {
  return a < b ? a : b;
}
export function maxIso(a: string, b: string): string {
  return a > b ? a : b;
}

// ─── Feriados nacionais ──────────────────────────────────────────────────────
export interface Holiday {
  date: string;
  name: string;
  /** Ponto facultativo (Carnaval) */
  optional?: boolean;
}

function easter(year: number): Date {
  // Algoritmo de Meeus/Jones/Butcher
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

const holidayCache = new Map<number, Holiday[]>();

export function nationalHolidays(year: number): Holiday[] {
  const cached = holidayCache.get(year);
  if (cached) return cached;
  const e = toIso(easter(year));
  const list: Holiday[] = [
    { date: `${year}-01-01`, name: 'Confraternização Universal' },
    { date: addDays(e, -48), name: 'Carnaval', optional: true },
    { date: addDays(e, -47), name: 'Carnaval', optional: true },
    { date: addDays(e, -2), name: 'Sexta-feira Santa' },
    { date: `${year}-04-21`, name: 'Tiradentes' },
    { date: `${year}-05-01`, name: 'Dia do Trabalho' },
    { date: addDays(e, 60), name: 'Corpus Christi', optional: true },
    { date: `${year}-09-07`, name: 'Independência' },
    { date: `${year}-10-12`, name: 'N. Sra. Aparecida' },
    { date: `${year}-11-02`, name: 'Finados' },
    { date: `${year}-11-15`, name: 'Proclamação da República' },
    { date: `${year}-11-20`, name: 'Consciência Negra' },
    { date: `${year}-12-25`, name: 'Natal' },
  ].sort((a, b) => a.date.localeCompare(b.date));
  holidayCache.set(year, list);
  return list;
}

export function holidayOn(iso: string): Holiday | undefined {
  return nationalHolidays(Number(iso.slice(0, 4))).find((h) => h.date === iso);
}

// ─── Períodos aquisitivos ────────────────────────────────────────────────────
/** CLT art. 130 — direito conforme faltas injustificadas */
export function entitlementByAbsences(absences = 0): number {
  if (absences <= 5) return 30;
  if (absences <= 14) return 24;
  if (absences <= 23) return 18;
  if (absences <= 32) return 12;
  return 0;
}

/** Dias que podem ser agendados neste período */
export function accrualEntitledDays(acc: VacationAccrual): number {
  if (acc.kind === 'V') return Math.floor(acc.balanceDays);
  return Math.max(0, entitlementByAbsences(acc.absences) - (acc.paidDays ?? 0));
}

/** Primeiro dia possível (aberto só após completar o aquisitivo) */
export function accrualEarliestStart(acc: VacationAccrual): string {
  return addDays(acc.periodEnd, 1);
}

/** Último dia em que as férias podem terminar sem dobra (fim do concessivo − 1) */
export function accrualDeadline(acc: VacationAccrual): string {
  return addDays(addYears(acc.periodEnd, 1), -1);
}

function activePeriodsOf(
  employeeId: string,
  periods: VacationPeriod[]
): VacationPeriod[] {
  return periods
    .filter((p) => p.employeeId === employeeId && p.status !== 'cancelado')
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

/**
 * Associa cada bloco a um período aquisitivo.
 * Blocos já vinculados (accrualId) mantêm o vínculo; os demais entram
 * no período mais antigo cuja janela comporte as datas e o saldo.
 */
export function resolvePeriodAccruals(
  emp: Employee,
  periods: VacationPeriod[]
): Map<string, string | null> {
  const out = new Map<string, string | null>();
  const accruals = [...(emp.vacationAccruals ?? [])].sort((a, b) =>
    accrualDeadline(a).localeCompare(accrualDeadline(b))
  );
  const used = new Map<string, number>(accruals.map((a) => [a.id, 0]));
  const mine = activePeriodsOf(emp.id, periods);
  for (const p of mine) {
    if (p.accrualId && used.has(p.accrualId)) {
      used.set(p.accrualId, (used.get(p.accrualId) ?? 0) + p.days);
      out.set(p.id, p.accrualId);
    }
  }
  for (const p of mine) {
    if (out.has(p.id)) continue;
    const fit = accruals.find(
      (a) =>
        p.startDate >= accrualEarliestStart(a) &&
        p.endDate <= accrualDeadline(a) &&
        (used.get(a.id) ?? 0) + p.days <= accrualEntitledDays(a)
    );
    if (fit) {
      used.set(fit.id, (used.get(fit.id) ?? 0) + p.days);
      out.set(p.id, fit.id);
    } else {
      out.set(p.id, null);
    }
  }
  return out;
}

export interface AccrualStatus {
  accrual: VacationAccrual;
  entitled: number;
  used: number;
  remaining: number;
  earliest: string;
  deadline: string;
  periods: VacationPeriod[];
}

export function accrualStatuses(
  emp: Employee,
  periods: VacationPeriod[]
): AccrualStatus[] {
  const map = resolvePeriodAccruals(emp, periods);
  const mine = activePeriodsOf(emp.id, periods);
  return [...(emp.vacationAccruals ?? [])]
    .sort((a, b) => accrualDeadline(a).localeCompare(accrualDeadline(b)))
    .map((acc) => {
      const ps = mine.filter((p) => map.get(p.id) === acc.id);
      const used = ps.reduce((s, p) => s + p.days, 0);
      const entitled = accrualEntitledDays(acc);
      return {
        accrual: acc,
        entitled,
        used,
        remaining: Math.max(0, entitled - used),
        earliest: accrualEarliestStart(acc),
        deadline: accrualDeadline(acc),
        periods: ps,
      };
    });
}

/** Período "da vez": o de prazo mais próximo que ainda tem saldo (ou o último). */
export function primaryAccrualStatus(
  statuses: AccrualStatus[],
  fromIso: string
): AccrualStatus | undefined {
  return (
    statuses.find((s) => s.remaining > 0 && s.deadline >= fromIso) ??
    statuses.find((s) => s.deadline >= fromIso) ??
    statuses[statuses.length - 1]
  );
}

export interface YearMandatoryInfo {
  /** Tem período aquisitivo que vence (sem dobra) até o fim deste ano */
  isMandatory: boolean;
  /** Dias obrigatórios neste ano que ainda faltam agendar */
  pendingDays: number;
  /** Período mais urgente que vence neste ano (se houver) */
  accrual?: AccrualStatus;
  /** Próximo prazo (mesmo se for em outro ano) */
  nextDeadline?: string;
}

/** Informa se o colaborador é obrigado a tirar férias em `year` para não vencer em dobro. */
export function mandatoryForYear(
  statuses: AccrualStatus[],
  year: number
): YearMandatoryInfo {
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const dueThisYear = statuses.filter(
    (s) => s.deadline >= yearStart && s.deadline <= yearEnd
  );
  if (dueThisYear.length > 0) {
    const pendingDays = dueThisYear.reduce((sum, s) => sum + s.remaining, 0);
    const first = dueThisYear.find((s) => s.remaining > 0) ?? dueThisYear[0];
    return {
      isMandatory: true,
      pendingDays,
      accrual: first,
      nextDeadline: first.deadline,
    };
  }
  const next = statuses.find((s) => s.deadline > yearEnd) ?? statuses[0];
  return {
    isMandatory: false,
    pendingDays: 0,
    nextDeadline: next?.deadline,
  };
}

// ─── Limites de arraste / edição ─────────────────────────────────────────────
export interface MoveBounds {
  minStart: string | null;
  maxStart: string | null;
  /** Motivo de cada limite (para mostrar quando barrar) */
  minReason: string;
  maxReason: string;
  deadline: string | null;
  earliest: string | null;
}

/** Intervalo em que um bloco de `days` dias pode começar sem violar prazo/saldo nem encostar em outro bloco da pessoa. */
export function moveBounds(
  emp: Employee | undefined,
  period: Pick<VacationPeriod, 'id' | 'employeeId' | 'startDate' | 'days'>,
  accrual: VacationAccrual | undefined,
  periods: VacationPeriod[]
): MoveBounds {
  let minStart: string | null = null;
  let maxStart: string | null = null;
  let minReason = '';
  let maxReason = '';
  let deadline: string | null = null;
  let earliest: string | null = null;

  if (accrual) {
    earliest = accrualEarliestStart(accrual);
    deadline = accrualDeadline(accrual);
    minStart = earliest;
    minReason = `período aquisitivo só fecha em ${formatBr(accrual.periodEnd)}`;
    maxStart = addDays(deadline, -(period.days - 1));
    maxReason = `data limite ${formatBr(deadline)} (Lim.S/Dobra ${formatBr(accrual.limitDate)})`;
  }

  if (emp) {
    const others = activePeriodsOf(emp.id, periods).filter(
      (p) => p.id !== period.id
    );
    for (const o of others) {
      if (o.endDate < period.startDate) {
        const cand = addDays(o.endDate, 1);
        if (!minStart || cand > minStart) {
          minStart = cand;
          minReason = `outro bloco até ${formatBr(o.endDate)}`;
        }
      } else if (o.startDate > period.startDate) {
        const cand = addDays(o.startDate, -period.days);
        if (!maxStart || cand < maxStart) {
          maxStart = cand;
          maxReason = `outro bloco a partir de ${formatBr(o.startDate)}`;
        }
      }
    }
  }
  return { minStart, maxStart, minReason, maxReason, deadline, earliest };
}

export function clampStart(
  proposed: string,
  b: MoveBounds
): { start: string; blocked: string | null } {
  if (b.minStart && proposed < b.minStart) {
    return { start: b.minStart, blocked: `Barrado: ${b.minReason}` };
  }
  if (b.maxStart && proposed > b.maxStart) {
    return { start: b.maxStart, blocked: `Barrado: ${b.maxReason}` };
  }
  return { start: proposed, blocked: null };
}

// ─── Validação ───────────────────────────────────────────────────────────────
export interface VacationIssue {
  level: 'error' | 'warn';
  text: string;
}

const MONTHS_SHORT = [
  'jan', 'fev', 'mar', 'abr', 'mai', 'jun',
  'jul', 'ago', 'set', 'out', 'nov', 'dez',
];

export function monthShort(i: number): string {
  return MONTHS_SHORT[i] ?? '';
}

function eachIso(start: string, end: string): string[] {
  const out: string[] = [];
  let cur = start;
  while (cur <= end) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

export function validateCandidate(params: {
  candidate: Pick<VacationPeriod, 'id' | 'employeeId' | 'startDate' | 'endDate'>;
  accrualId: string | null;
  employees: Employee[];
  cargos: Cargo[];
  store: StoreConfig;
  periods: VacationPeriod[];
}): VacationIssue[] {
  const { candidate, accrualId, employees, cargos, store, periods } = params;
  const issues: VacationIssue[] = [];
  const emp = employees.find((e) => e.id === candidate.employeeId);
  if (!emp) return [{ level: 'error', text: 'Selecione um colaborador.' }];
  if (candidate.endDate < candidate.startDate) {
    return [{ level: 'error', text: 'A data final deve ser depois da inicial.' }];
  }
  const days = diffDays(candidate.startDate, candidate.endDate) + 1;
  const others = periods.filter(
    (p) => p.id !== candidate.id && p.status !== 'cancelado'
  );

  // Sobreposição com a própria pessoa
  const own = others.find(
    (p) =>
      p.employeeId === emp.id &&
      p.startDate <= candidate.endDate &&
      candidate.startDate <= p.endDate
  );
  if (own) {
    issues.push({
      level: 'error',
      text: `Sobrepõe outro bloco (${formatBr(own.startDate)} → ${formatBr(own.endDate)}).`,
    });
  }

  // Prazo e saldo
  const acc = emp.vacationAccruals?.find((a) => a.id === accrualId);
  if (acc) {
    const st = accrualStatuses(emp, others).find((s) => s.accrual.id === acc.id);
    const remaining = st?.remaining ?? accrualEntitledDays(acc);
    if (days > remaining) {
      issues.push({
        level: 'error',
        text: `Saldo insuficiente: restam ${remaining} dia(s) neste período, pedido ${days}.`,
      });
    }
    if (candidate.startDate < accrualEarliestStart(acc)) {
      issues.push({
        level: 'error',
        text: `Período aquisitivo só fecha em ${formatBr(acc.periodEnd)} — início a partir de ${formatBr(accrualEarliestStart(acc))}.`,
      });
    }
    if (candidate.endDate > accrualDeadline(acc)) {
      issues.push({
        level: 'error',
        text: `Passa da data limite ${formatBr(accrualDeadline(acc))} (férias em dobro).`,
      });
    }
  } else if (emp.vacationAccruals?.length) {
    issues.push({
      level: 'warn',
      text: 'Nenhum período aquisitivo comporta essas datas/saldo.',
    });
  }

  // CLT: início não pode ser nos 2 dias antes de feriado ou DSR (domingo)
  const startDow = parseIso(candidate.startDate).getDay();
  if (startDow === 5 || startDow === 6) {
    issues.push({
      level: 'warn',
      text: 'CLT art. 134 §3º: não iniciar nos 2 dias que antecedem o descanso semanal (sex/sáb).',
    });
  } else {
    const h = [1, 2]
      .map((n) => holidayOn(addDays(candidate.startDate, n)))
      .find((x) => x && !x.optional);
    if (h) {
      issues.push({
        level: 'warn',
        text: `CLT art. 134 §3º: início a 2 dias ou menos do feriado (${h.name}).`,
      });
    }
  }
  if (days < 5) {
    issues.push({ level: 'warn', text: 'CLT: blocos devem ter no mínimo 5 dias.' });
  }

  const rules = store.vacationRules;
  const overlapping = others.filter(
    (p) =>
      p.employeeId !== emp.id &&
      p.storeId === store.id &&
      p.startDate <= candidate.endDate &&
      candidate.startDate <= p.endDate
  );
  const nameOf = (id: string) =>
    employees.find((e) => e.id === id)?.name ?? id;

  if (rules?.maxSimultaneousTotal && overlapping.length >= rules.maxSimultaneousTotal) {
    const names = [...new Set(overlapping.map((p) => nameOf(p.employeeId)))];
    issues.push({
      level: 'warn',
      text: `Mais de ${rules.maxSimultaneousTotal} de férias ao mesmo tempo: ${names.join(', ')}.`,
    });
  }

  // Mesmo cargo obrigatório
  const cargo = cargos.find((c) => c.id === emp.cargoId);
  const maxPerCargo = store.maxSimultaneousVacationsPerCargo ?? 1;
  if (cargo?.requiredWhileOpen) {
    const sameCargo = overlapping.filter(
      (p) => employees.find((e) => e.id === p.employeeId)?.cargoId === emp.cargoId
    );
    if (sameCargo.length >= maxPerCargo) {
      const names = [...new Set(sameCargo.map((p) => nameOf(p.employeeId)))];
      issues.push({
        level: 'warn',
        text: `${cargo.name}: ${names.join(', ')} também de férias (máx. ${maxPerCargo}).`,
      });
    }
  }

  // Grupos (ex.: Comercial com 5 dias livres entre colegas)
  for (const g of rules?.groups ?? []) {
    if (!g.employeeIds.includes(emp.id)) continue;
    for (const p of others) {
      if (p.employeeId === emp.id || !g.employeeIds.includes(p.employeeId)) continue;
      const gapAfter = diffDays(p.endDate, candidate.startDate) - 1; // dias livres
      const gapBefore = diffDays(candidate.endDate, p.startDate) - 1;
      const overlap = p.startDate <= candidate.endDate && candidate.startDate <= p.endDate;
      if (overlap) {
        issues.push({
          level: 'warn',
          text: `${g.name}: sobrepõe ${nameOf(p.employeeId)} (${formatBr(p.startDate, false)} → ${formatBr(p.endDate, false)}).`,
        });
      } else if (
        (gapAfter >= 0 && gapAfter < g.minGapDays) ||
        (gapBefore >= 0 && gapBefore < g.minGapDays)
      ) {
        issues.push({
          level: 'warn',
          text: `${g.name}: menos de ${g.minGapDays} dias livres para ${nameOf(p.employeeId)} (${formatBr(p.startDate, false)} → ${formatBr(p.endDate, false)}).`,
        });
      }
    }
  }

  // Meses a evitar
  if (rules?.avoidMonths?.length) {
    const avoid = new Set(rules.avoidMonths);
    const hit = eachIso(candidate.startDate, candidate.endDate).filter((d) =>
      avoid.has(parseIso(d).getMonth())
    ).length;
    if (hit > 0) {
      const label = rules.avoidMonths.map(monthShort).join('/');
      issues.push({
        level: 'warn',
        text: `${hit} dia(s) em período a evitar (${label}).`,
      });
    }
  }

  return issues;
}

/** Dias (ISO) com conflito de regra na loja: excesso simultâneo / cargo / grupo. */
export function conflictDays(
  store: StoreConfig,
  employees: Employee[],
  cargos: Cargo[],
  periods: VacationPeriod[],
  rangeStart: string,
  rangeEnd: string
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const active = periods.filter(
    (p) =>
      p.storeId === store.id &&
      p.status !== 'cancelado' &&
      p.startDate <= rangeEnd &&
      p.endDate >= rangeStart
  );
  const rules = store.vacationRules;
  const maxPerCargo = store.maxSimultaneousVacationsPerCargo ?? 1;
  const empById = new Map(employees.map((e) => [e.id, e]));
  const push = (d: string, msg: string) => {
    const arr = out.get(d) ?? [];
    if (!arr.includes(msg)) arr.push(msg);
    out.set(d, arr);
  };
  for (const d of eachIso(rangeStart, rangeEnd)) {
    const on = active.filter((p) => p.startDate <= d && d <= p.endDate);
    if (on.length < 2) continue;
    if (rules?.maxSimultaneousTotal && on.length > rules.maxSimultaneousTotal) {
      push(d, `${on.length} pessoas de férias (máx. ${rules.maxSimultaneousTotal})`);
    }
    const byCargo = new Map<string, number>();
    for (const p of on) {
      const c = empById.get(p.employeeId)?.cargoId;
      if (c) byCargo.set(c, (byCargo.get(c) ?? 0) + 1);
    }
    for (const [cid, n] of byCargo) {
      const c = cargos.find((x) => x.id === cid);
      if (c?.requiredWhileOpen && n > maxPerCargo) {
        push(d, `${n}× ${c.name}`);
      }
    }
    for (const g of rules?.groups ?? []) {
      const n = on.filter((p) => g.employeeIds.includes(p.employeeId)).length;
      if (n > 1) push(d, `${n} do ${g.name} juntos`);
    }
  }
  return out;
}
