import type {
  Employee,
  StoreConfig,
  StoreVacationRules,
  VacationAccrual,
  VacationPrefs,
} from '../types/schedule';

/**
 * Relatórios "Períodos Aquisitivos Abertos de Férias":
 * - Interativa (0190) · data-base 17/09/2026
 * - Four Med (0192)   · data-base 14/12/2026
 *
 * Usado para completar cadastros que ainda não têm admissão / saldos.
 * Edições feitas no app (snapshot) sempre prevalecem.
 */

type AccrualDef = Omit<VacationAccrual, 'id'>;

interface ReportEntry {
  /** ids possíveis do colaborador no app */
  ids: string[];
  /** chaves de nome normalizadas (sem acento, minúsculas) p/ casar por nome */
  nameKeys: string[];
  admissionDate: string;
  accruals: AccrualDef[];
  prefs?: VacationPrefs;
}

const V = (
  periodStart: string,
  periodEnd: string,
  limitDate: string,
  balanceDays: number,
  paidDays = 0,
  extra: Partial<AccrualDef> = {}
): AccrualDef => ({
  periodStart,
  periodEnd,
  limitDate,
  balanceDays,
  paidDays,
  kind: 'V',
  ...extra,
});

const A = (
  periodStart: string,
  periodEnd: string,
  limitDate: string,
  balanceDays: number,
  extra: Partial<AccrualDef> = {}
): AccrualDef => ({
  periodStart,
  periodEnd,
  limitDate,
  balanceDays,
  paidDays: 0,
  kind: 'A',
  ...extra,
});

const MOTHER: VacationPrefs = {
  priorityMonths: [0, 6],
  tags: ['Mãe · prioridade jan/jul'],
};

// ─── Interativa ──────────────────────────────────────────────────────────────
const INTERATIVA_REPORT: ReportEntry[] = [
  {
    ids: ['emp-1'],
    nameKeys: ['naiara'],
    admissionDate: '2015-09-09',
    accruals: [V('2025-09-09', '2026-09-08', '2027-08-09', 30)],
    prefs: { ...MOTHER, splitDays: [15, 15] },
  },
  {
    ids: ['emp-4'],
    nameKeys: ['vania'],
    admissionDate: '2016-08-01',
    accruals: [
      V('2025-08-01', '2026-07-31', '2027-07-01', 30),
      A('2026-08-01', '2027-07-31', '2028-07-01', 5, { absences: 1 }),
    ],
    prefs: { ...MOTHER, splitDays: [15, 15] },
  },
  {
    ids: ['emp-2'],
    nameKeys: ['leticia'],
    admissionDate: '2023-06-01',
    accruals: [
      V('2025-06-01', '2026-05-31', '2027-05-01', 30),
      A('2026-06-01', '2027-05-31', '2028-05-01', 10),
    ],
    prefs: { ...MOTHER, splitDays: [15, 15] },
  },
  {
    ids: ['emp-3'],
    nameKeys: ['rodrigo'],
    admissionDate: '2026-05-15',
    accruals: [A('2026-05-15', '2027-05-14', '2028-04-14', 10, { absences: 2 })],
    prefs: { splitDays: [15, 15] },
  },
  {
    ids: ['emp-5'],
    nameKeys: ['kaua'],
    admissionDate: '2026-09-01',
    accruals: [A('2026-09-01', '2027-08-31', '2028-08-01', 2.5)],
    prefs: { splitDays: [15, 15] },
  },
];

export const INTERATIVA_VACATION_RULES: StoreVacationRules = {
  maxSimultaneousTotal: 1,
  avoidMonths: [3, 4, 5],
  defaultSplitDays: [15, 15],
  reportDate: '2026-09-17',
};

// ─── Four Med ────────────────────────────────────────────────────────────────
const FM = (id: string) => `fourmed-emp-${id}`;
const SPLIT_10: VacationPrefs = {
  splitDays: [10, 10, 10],
  tags: ['Blocos 10/10/10'],
};

const FOURMED_REPORT: ReportEntry[] = [
  {
    ids: [FM('vanessa')],
    nameKeys: ['vanessa'],
    admissionDate: '2017-07-01',
    accruals: [
      V('2025-07-01', '2026-06-30', '2027-05-31', 30),
      A('2026-07-01', '2027-06-30', '2028-05-31', 12.5),
    ],
    prefs: SPLIT_10,
  },
  {
    ids: [FM('fabiana')],
    nameKeys: ['fabiana'],
    admissionDate: '2019-02-01',
    accruals: [
      V('2025-02-01', '2026-01-31', '2027-01-16', 15, 15),
      A('2026-02-01', '2027-01-31', '2028-01-01', 25),
    ],
    prefs: SPLIT_10,
  },
  {
    ids: [FM('anderson')],
    nameKeys: ['anderson'],
    admissionDate: '2021-07-26',
    accruals: [
      V('2025-07-26', '2026-07-25', '2027-06-25', 30, 0, { absences: 3 }),
      A('2026-07-26', '2027-07-25', '2028-06-25', 12.5),
    ],
  },
  {
    ids: [FM('guilherme')],
    nameKeys: ['guilherme'],
    admissionDate: '2022-02-14',
    accruals: [
      V('2025-02-14', '2026-02-13', '2027-01-27', 17, 13, { absences: 1 }),
      A('2026-02-14', '2027-02-13', '2028-01-14', 25),
    ],
    prefs: SPLIT_10,
  },
  {
    ids: [FM('henrique-q')],
    nameKeys: ['henrique queiroz'],
    admissionDate: '2023-10-02',
    accruals: [
      V('2025-10-02', '2026-10-01', '2027-09-01', 30),
      A('2026-10-02', '2027-10-01', '2028-09-01', 4, { absences: 14 }),
    ],
  },
  {
    ids: [FM('abner')],
    nameKeys: ['abner'],
    admissionDate: '2024-05-15',
    accruals: [
      V('2025-05-15', '2026-05-14', '2027-05-02', 12, 18),
      A('2026-05-15', '2027-05-14', '2028-04-14', 17.5),
    ],
  },
  {
    ids: [FM('felipe')],
    nameKeys: ['felipe'],
    admissionDate: '2024-05-15',
    accruals: [A('2026-05-15', '2027-05-14', '2028-04-14', 17.5)],
  },
  {
    ids: [FM('viviane')],
    nameKeys: ['viviane'],
    admissionDate: '2024-09-23',
    accruals: [
      V('2025-09-23', '2026-09-22', '2027-08-23', 30),
      A('2026-09-23', '2027-09-22', '2028-08-23', 7.5, { absences: 1 }),
    ],
  },
  {
    ids: [FM('marcos')],
    nameKeys: ['marcos'],
    admissionDate: '2025-08-18',
    accruals: [
      V('2025-08-18', '2026-08-17', '2027-07-25', 23, 7),
      A('2026-08-18', '2027-08-17', '2028-07-18', 10),
    ],
  },
  {
    ids: [FM('thiago')],
    nameKeys: ['thiago'],
    admissionDate: '2026-03-02',
    accruals: [A('2026-03-02', '2027-03-01', '2028-01-31', 22.5)],
  },
  {
    ids: [FM('matheus')],
    nameKeys: ['matheus'],
    admissionDate: '2026-03-02',
    accruals: [A('2026-03-02', '2027-03-01', '2028-01-31', 22.5)],
  },
  {
    ids: [FM('danilo')],
    nameKeys: ['danilo'],
    admissionDate: '2026-03-02',
    accruals: [A('2026-03-02', '2027-03-01', '2028-01-31', 22.5)],
  },
  {
    ids: [FM('gustavo')],
    nameKeys: ['gustavo'],
    admissionDate: '2026-07-01',
    accruals: [A('2026-07-01', '2027-06-30', '2028-05-31', 12.5)],
  },
  {
    ids: [FM('henrique-m')],
    nameKeys: ['henrique miguel'],
    admissionDate: '2026-07-08',
    accruals: [A('2026-07-08', '2027-07-07', '2028-06-07', 12.5)],
  },
  {
    ids: [FM('gabriela')],
    nameKeys: ['gabriela'],
    admissionDate: '2025-05-19',
    accruals: [
      V('2025-05-19', '2026-05-18', '2027-05-08', 10, 20, { leaveDays: 143 }),
      A('2026-05-19', '2027-05-18', '2028-04-18', 17.5, { absences: 3 }),
    ],
    prefs: MOTHER,
  },
  {
    ids: [FM('rafaela')],
    nameKeys: ['rafaela'],
    admissionDate: '2026-03-02',
    accruals: [A('2026-03-02', '2027-03-01', '2028-01-31', 22.5)],
    prefs: MOTHER,
  },
];

export const FOURMED_VACATION_RULES: StoreVacationRules = {
  avoidMonths: [3, 4, 5],
  defaultSplitDays: [15, 15],
  reportDate: '2026-12-14',
  groups: [
    {
      id: 'comercial',
      name: 'Comercial',
      employeeIds: [
        FM('vanessa'),
        FM('fabiana'),
        FM('guilherme'),
        FM('anderson'),
        FM('felipe'),
        FM('viviane'),
      ],
      minGapDays: 5,
    },
  ],
};

// ─── Proposta 2027 (artifact ferias_2027.md) ─────────────────────────────────
export interface PlannedBlock {
  employeeId: string;
  /** fallback por nome quando o id não existir */
  nameKey: string;
  startDate: string;
  endDate: string;
}

const pb = (
  employeeId: string,
  nameKey: string,
  startDate: string,
  endDate: string
): PlannedBlock => ({ employeeId, nameKey, startDate, endDate });

export const INTERATIVA_PLAN_2027: PlannedBlock[] = [
  pb('emp-4', 'vania', '2027-01-04', '2027-01-18'),
  pb('emp-4', 'vania', '2027-07-05', '2027-07-19'),
  pb('emp-1', 'naiara', '2027-01-19', '2027-02-02'),
  pb('emp-1', 'naiara', '2027-07-20', '2027-08-03'),
  pb('emp-2', 'leticia', '2027-02-08', '2027-02-22'),
  pb('emp-2', 'leticia', '2027-03-08', '2027-03-22'),
];

export const FOURMED_PLAN_2027: PlannedBlock[] = [
  // Fabiana já tem 15d confirmados em 21/12/2026 → 04/01/2027 (zera o saldo de 15d)
  pb(FM('guilherme'), 'guilherme', '2027-01-18', '2027-01-27'),
  pb(FM('guilherme'), 'guilherme', '2027-02-01', '2027-02-07'),
  pb(FM('vanessa'), 'vanessa', '2027-02-17', '2027-02-26'),
  pb(FM('vanessa'), 'vanessa', '2027-03-01', '2027-03-10'),
  pb(FM('vanessa'), 'vanessa', '2027-03-15', '2027-03-24'),
  pb(FM('anderson'), 'anderson', '2027-03-30', '2027-04-13'),
  pb(FM('anderson'), 'anderson', '2027-07-05', '2027-07-19'),
  pb(FM('viviane'), 'viviane', '2027-07-26', '2027-08-09'),
  pb(FM('viviane'), 'viviane', '2027-08-30', '2027-09-13'),
  pb(FM('felipe'), 'felipe', '2027-10-04', '2027-10-18'),
  pb(FM('felipe'), 'felipe', '2027-11-08', '2027-11-22'),
  // Gabriela já tem 20d confirmados até 17/01/2027; os 10d restantes entram logo após
  pb(FM('gabriela'), 'gabriela', '2027-01-18', '2027-01-27'),
  pb(FM('marcos'), 'marcos', '2027-02-01', '2027-02-15'),
  pb(FM('marcos'), 'marcos', '2027-03-15', '2027-03-22'),
  pb(FM('abner'), 'abner', '2027-03-01', '2027-03-12'),
  pb(FM('rafaela'), 'rafaela', '2027-07-05', '2027-07-19'),
  pb(FM('rafaela'), 'rafaela', '2028-01-03', '2028-01-17'),
  pb(FM('henrique-q'), 'henrique queiroz', '2027-08-02', '2027-08-16'),
  pb(FM('henrique-q'), 'henrique queiroz', '2027-09-13', '2027-09-27'),
];

// ─── Helpers ─────────────────────────────────────────────────────────────────
export function normalizeNameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function isFourMedStoreId(storeId: string): boolean {
  return storeId.startsWith('fourmed-');
}

export function findEmployeeForKey(
  employees: Employee[],
  id: string,
  nameKey: string
): Employee | undefined {
  return (
    employees.find((e) => e.id === id) ??
    employees.find((e) => normalizeNameKey(e.name).startsWith(nameKey))
  );
}

function findReportEntry(
  report: ReportEntry[],
  emp: Employee
): ReportEntry | undefined {
  const key = normalizeNameKey(emp.name);
  return (
    report.find((r) => r.ids.includes(emp.id)) ??
    report.find((r) => r.nameKeys.some((k) => key.startsWith(k)))
  );
}

/** Completa admissão / saldos / preferências e regras da loja a partir dos relatórios. */
export function applyVacationReportDefaults(
  employees: Employee[],
  stores: StoreConfig[]
): { employees: Employee[]; stores: StoreConfig[] } {
  const nextStores = stores.map((st) =>
    st.vacationRules
      ? st
      : {
          ...st,
          vacationRules: isFourMedStoreId(st.id)
            ? FOURMED_VACATION_RULES
            : INTERATIVA_VACATION_RULES,
        }
  );
  const nextEmployees = employees.map((e) => {
    const report = isFourMedStoreId(e.storeId)
      ? FOURMED_REPORT
      : INTERATIVA_REPORT;
    const entry = findReportEntry(report, e);
    if (!entry) return e;
    const mergedTags = Array.from(
      new Set([...(e.vacationPrefs?.tags ?? []), ...(entry.prefs?.tags ?? [])])
    );
    const mergedPriority = Array.from(
      new Set([
        ...(e.vacationPrefs?.priorityMonths ?? []),
        ...(entry.prefs?.priorityMonths ?? []),
      ])
    );
    const mergedPrefs: VacationPrefs | undefined =
      e.vacationPrefs || entry.prefs
        ? {
            splitDays: e.vacationPrefs?.splitDays ?? entry.prefs?.splitDays,
            priorityMonths: mergedPriority.length ? mergedPriority : undefined,
            tags: mergedTags.length ? mergedTags : undefined,
          }
        : undefined;
    return {
      ...e,
      admissionDate: e.admissionDate ?? entry.admissionDate,
      vacationAccruals:
        e.vacationAccruals ??
        entry.accruals.map((a) => ({
          ...a,
          id: `acc-${e.id}-${a.periodStart}`,
        })),
      vacationPrefs: mergedPrefs,
    };
  });
  return { employees: nextEmployees, stores: nextStores };
}

export function planForStore(storeId: string, year: number): PlannedBlock[] {
  if (year !== 2027) return [];
  return isFourMedStoreId(storeId) ? FOURMED_PLAN_2027 : INTERATIVA_PLAN_2027;
}
