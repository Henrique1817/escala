import {
  Cargo,
  DayOverridesMap,
  Employee,
  Schedule6x1Config,
  Setor,
  StoreConfig,
  VacationPeriod,
  WorkTurno,
} from '../types/schedule';

/** Mantém alinhado a DATA_SEED_VERSION em initialData.ts */
const FOURMED_SEED_VERSION = 11;

/** Workspace slug da FourMed (empresa isolada). */
export const FOURMED_SLUG = 'fourmed';

export type FourMedShiftCode = 'A' | 'B' | 'Estudantil';

/**
 * Janelas oficiais FourMed:
 * A 08:00–18:00 · B 09:00–19:00 · Estudantil 08:00–17:30
 * Almoço A 11:50–13:26 → (+14) B 13:40–15:16
 * Estudantil: mesmo início do almoço B, duração 30 min a menos (1h06)
 */
export const FOURMED_SHIFTS: Record<
  FourMedShiftCode,
  { start: string; lunchStart: string; lunchEnd: string; end: string }
> = {
  A: {
    start: '08:00',
    lunchStart: '11:50',
    lunchEnd: '13:26',
    end: '18:00',
  },
  B: {
    start: '09:00',
    lunchStart: '13:40', // fim A 13:26 + 14 min
    lunchEnd: '15:16', // + 1h36
    end: '19:00',
  },
  Estudantil: {
    start: '08:00',
    lunchStart: '13:40', // mesmo início do almoço B
    lunchEnd: '14:46', // 1h06 (= B − 30 min)
    end: '17:30',
  },
};

function shiftWindow(
  code: FourMedShiftCode,
  lunch: FourMedShiftCode | 'none' = code
): Schedule6x1Config {
  const base = FOURMED_SHIFTS[code];
  const lunchWin =
    lunch === 'none'
      ? { lunchStart: '', lunchEnd: '' }
      : {
          lunchStart: FOURMED_SHIFTS[lunch].lunchStart,
          lunchEnd: FOURMED_SHIFTS[lunch].lunchEnd,
        };
  return {
    start: base.start,
    end: base.end,
    ...lunchWin,
    weeklyHours: 44,
    restDayOfWeek: 0,
  };
}

function turnoFromCode(code: FourMedShiftCode): WorkTurno {
  if (code === 'B') return 'tarde';
  return 'manha';
}

const P = 'fourmed';

/** Coringas / essenciais — barra azul no gráfico. */
export const FOURMED_CORINGA_IDS = [
  `${P}-emp-marcos`,
  `${P}-emp-fabiana`,
  `${P}-emp-vanessa`,
] as const;

/** Plantão de sábado (1 por semana): Abner, Danilo, Henrique Queiroz. */
export const FOURMED_SATURDAY_ROTATION_IDS = [
  `${P}-emp-abner`,
  `${P}-emp-danilo`,
  `${P}-emp-henrique-q`,
] as const;

export const FOURMED_STORE: StoreConfig = {
  id: `${P}-store-1`,
  name: 'FourMed',
  openTime: '08:00',
  closeTime: '19:00',
  /** Sábado só manhã — plantão de logística */
  saturdayOpenTime: '08:00',
  saturdayCloseTime: '12:00',
  minPeople: 2,
  saturdayMinPeople: 1,
  saturdayRotationEmployeeIds: [...FOURMED_SATURDAY_ROTATION_IDS],
  targetWeeklyHours5x2: 42,
  overtimeHourlyMultiplier: 1.5,
  overtimeSundayMultiplier: 2.0,
  maxOvertimeHoursPerDay: 2,
  /** Feriados do mês — FourMed não abre em nenhum feriado */
  holidays: [25],
  closedWeekdays: [0], // domingo fechado; sábado abre 8–12
  /** Todos os feriados = folga coletiva (loja fechada) */
  teamWideOffDays: [25],
  demandCurve: [
    1.5, 2.8, 4.0, 5.2, 5.5, 5.0, 4.2, 3.8, 4.0, 4.5, 5.0, 5.5, 5.2, 4.0, 2.5,
    1.5,
  ],
  maxSimultaneousVacationsPerCargo: 1,
};

/** Setores FourMed — cargos detalhados entram depois. */
export const FOURMED_SETORES: Setor[] = [
  {
    id: `${P}-setor-logistica`,
    name: 'Logística',
    color: '#2563EB',
    description: 'Recebimento, separação e expedição',
  },
  {
    id: `${P}-setor-comercial`,
    name: 'Comercial',
    color: '#059669',
    description: 'Vendas e atendimento comercial',
  },
  {
    id: `${P}-setor-compras`,
    name: 'Compras',
    color: '#D97706',
    description: 'Suprimentos e compras',
  },
  {
    id: `${P}-setor-faturamento`,
    name: 'Faturamento',
    color: '#7C3AED',
    description: 'Notas e faturamento',
  },
  {
    id: `${P}-setor-administrativo`,
    name: 'Administrativo',
    color: '#64748B',
    description: 'Administração e backoffice',
  },
  {
    id: `${P}-setor-geral`,
    name: 'Geral',
    color: '#94A3B8',
    description: 'Apoio / PJ sem setor fixo',
  },
];

/** Cargo placeholder por setor (substituir quando houver cargos reais). */
export const FOURMED_CARGOS: Cargo[] = FOURMED_SETORES.map((s) => {
  const isGeral = s.id === `${P}-setor-geral`;
  const isCompras = s.id === `${P}-setor-compras`;
  const isAdmin = s.id === `${P}-setor-administrativo`;
  // Compras e Administrativo podem ficar sem cobertura (sem alerta)
  const optionalCover = isGeral || isCompras || isAdmin;
  return {
    id: s.id.replace('-setor-', '-cargo-'),
    setorId: s.id,
    name: `Colaborador · ${s.name}`,
    color: s.color,
    requiredWhileOpen: !optionalCover,
    minPerHour: optionalCover ? 0 : 1,
    requiredDailyMin: optionalCover ? 0 : 1,
    alertLunchWithoutCover: false,
    // Só Compras opera 09h–19h; demais setores 08h–18h
    requiredFrom: optionalCover && !isCompras ? undefined : isCompras ? '09:00' : '08:00',
    requiredUntil: optionalCover && !isCompras ? undefined : isCompras ? '19:00' : '18:00',
  };
});

function cargoForSetor(setorKey: string): { setorId: string; cargoId: string } {
  const setorId = `${P}-setor-${setorKey}`;
  const cargoId = `${P}-cargo-${setorKey}`;
  return { setorId, cargoId };
}

type EmpDef = {
  id: string;
  name: string;
  setor: string;
  shift?: FourMedShiftCode;
  lunch?: FourMedShiftCode | 'none';
  pj?: boolean;
};

const EMPS: EmpDef[] = [
  {
    id: 'abner',
    name: 'Abner Rodrigues',
    setor: 'logistica',
    shift: 'A',
    lunch: 'A',
  },
  {
    id: 'anderson',
    name: 'Anderson Marques',
    setor: 'comercial',
    shift: 'A',
    lunch: 'B',
  },
  {
    id: 'danilo',
    name: 'Danilo Silva',
    setor: 'logistica',
    shift: 'A',
    lunch: 'B',
  },
  {
    id: 'fabiana',
    name: 'Fabiana Fontana',
    setor: 'compras',
    shift: 'B',
    lunch: 'A',
  },
  { id: 'fatima', name: 'Fatima Abrantes', setor: 'geral', pj: true },
  {
    id: 'felipe',
    name: 'Felipe Torres',
    setor: 'comercial',
    shift: 'A',
    lunch: 'B',
  },
  {
    id: 'gabriela',
    name: 'Gabriela Santarelli',
    setor: 'logistica',
    shift: 'A',
    lunch: 'B',
  },
  {
    id: 'guilherme',
    name: 'Guilherme Pinheiro',
    setor: 'faturamento',
    shift: 'A',
    lunch: 'A',
  },
  {
    id: 'gustavo',
    name: 'Gustavo Vergilio',
    setor: 'logistica',
    shift: 'Estudantil',
    lunch: 'Estudantil',
  },
  {
    id: 'henrique-m',
    name: 'Henrique Miguel',
    setor: 'administrativo',
    shift: 'Estudantil',
    lunch: 'Estudantil',
  },
  {
    id: 'henrique-q',
    name: 'Henrique Queiroz',
    setor: 'logistica',
    shift: 'B',
    lunch: 'A',
  },
  {
    id: 'marcos',
    name: 'Marcos Vinicius',
    setor: 'logistica',
    shift: 'A',
    lunch: 'none',
  },
  {
    id: 'matheus',
    name: 'Matheus Regio',
    setor: 'administrativo',
    shift: 'Estudantil',
    lunch: 'Estudantil',
  },
  {
    id: 'rafaela',
    name: 'Rafaela Oliveira',
    setor: 'logistica',
    shift: 'A',
    lunch: 'A',
  },
  {
    id: 'thiago',
    name: 'Thiago Regio',
    setor: 'administrativo',
    shift: 'Estudantil',
    lunch: 'Estudantil',
  },
  {
    id: 'vanessa',
    name: 'Vanessa Souza',
    setor: 'comercial',
    shift: 'A',
    lunch: 'A',
  },
  {
    id: 'viviane',
    name: 'Viviane Aparecida',
    setor: 'comercial',
    shift: 'A',
    lunch: 'A',
  },
];

export const FOURMED_EMPLOYEES: Employee[] = EMPS.map((e) => {
  const { setorId, cargoId } = cargoForSetor(e.setor);
  if (e.pj) {
    return {
      id: `${P}-emp-${e.id}`,
      name: e.name,
      storeId: FOURMED_STORE.id,
      setorId,
      cargoId,
      contractType: 'PJ' as const,
      salary: 0,
      cltChargesPct: 0,
      current6x1: {
        start: '08:00',
        lunchStart: '',
        lunchEnd: '',
        end: '18:00',
        weeklyHours: 40,
        restDayOfWeek: 0,
      },
      restDays5x2: [0, 0] as [number, number],
      restMode: 'fixa' as const,
      shiftCode: 'PJ',
      turno: 'manha' as WorkTurno,
      pjNoFixedSchedule: true,
      pjAvailability: 'Flexível · sem horário fixo',
      allowOvertime: false,
    };
  }
  const code = e.shift ?? 'A';
  const lunch = e.lunch ?? code;
  const win = shiftWindow(code, lunch);
  return {
    id: `${P}-emp-${e.id}`,
    name: e.name,
    storeId: FOURMED_STORE.id,
    setorId,
    cargoId,
    contractType: 'CLT' as const,
    salary: 0,
    cltChargesPct: 0,
    current6x1: win,
    optimizedShift5x2: {
      start: win.start,
      lunchStart: win.lunchStart,
      lunchEnd: win.lunchEnd,
      end: win.end,
    },
    // 5x2 FourMed: folga sábado+domingo; almoço 1h36 → 8h24/dia
    restDays5x2: [0, 6] as [number, number],
    restMode: 'fixa' as const,
    shiftCode: code === 'Estudantil' ? 'E' : code,
    turno: turnoFromCode(code),
    pjNoFixedSchedule: false,
    allowOvertime: true,
    isCoringa: (FOURMED_CORINGA_IDS as readonly string[]).includes(
      `${P}-emp-${e.id}`
    ),
  };
});

export function buildFourMedSeed() {
  return {
    seedVersion: FOURMED_SEED_VERSION,
    store: FOURMED_STORE,
    stores: [FOURMED_STORE],
    activeStoreId: FOURMED_STORE.id,
    setores: FOURMED_SETORES,
    cargos: FOURMED_CARGOS,
    employees: FOURMED_EMPLOYEES,
    overrides: {} as DayOverridesMap,
    vacationPeriods: [] as VacationPeriod[],
    scheduleMode: '5x2' as const,
    year: 2026,
    monthIndex: 11,
  };
}
