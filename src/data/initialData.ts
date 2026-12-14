import {
  Cargo,
  DayOverridesMap,
  Employee,
  Setor,
  StoreConfig,
} from '../types/schedule';
import { buildFourMedSeed } from './fourMedData';

/**
 * Suba este número para republicar a equipe no link
 * (substitui cache local do demo antigo).
 */
export const DATA_SEED_VERSION = 10;

/** Slug da 2ª empresa (workspace isolado; nunca misturar com default). */
export const SECOND_COMPANY_SLUG = 'fourmed';

export const INITIAL_STORE: StoreConfig = {
  id: 'store-1',
  name: 'Farmácia - Interativa',
  openTime: '07:50',
  closeTime: '21:00',
  saturdayOpenTime: '08:00',
  saturdayCloseTime: '20:00',
  minPeople: 3,
  targetWeeklyHours5x2: 42,
  overtimeHourlyMultiplier: 1.5,
  overtimeSundayMultiplier: 2.0,
  maxOvertimeHoursPerDay: 2,
  holidays: [25],
  closedWeekdays: [0], // Domingo fechado
  demandCurve: [
    1.2, 2.5, 4.2, 5.6, 5.9, 5.5, 4.3, 3.8, 4.1, 4.9, 5.8, 6.6, 6.8, 5.9, 4.7,
    3.2,
  ],
};

export const INITIAL_SETORES: Setor[] = [
  {
    id: 'setor-atendimento',
    name: 'Atendimento & Vendas',
    color: '#EAB308',
    description: 'Balcão, perfumaria e apoio ao cliente',
  },
  {
    id: 'setor-farmacia',
    name: 'Área Técnica (Farmácia)',
    color: '#10B981',
    description: 'Responsabilidade técnica e dispensação',
  },
  {
    id: 'setor-frente',
    name: 'Frente de Caixa',
    color: '#F97316',
    description: 'Operação de caixa e fechamento',
  },
];

export const INITIAL_CARGOS: Cargo[] = [
  {
    id: 'cargo-perfumista',
    setorId: 'setor-atendimento',
    name: 'Perfumista',
    color: '#C026D3',
    requiredWhileOpen: false,
    minPerHour: 0,
  },
  {
    id: 'cargo-balconista',
    setorId: 'setor-atendimento',
    name: 'Balconista',
    color: '#EAB308',
    requiredWhileOpen: true,
    minPerHour: 1,
    requiredDailyMin: 1,
    alertLunchWithoutCover: true,
  },
  {
    id: 'cargo-atendente',
    setorId: 'setor-atendimento',
    name: 'Atendente',
    color: '#F59E0B',
    requiredWhileOpen: true,
    minPerHour: 1,
    requiredDailyMin: 1,
    alertLunchWithoutCover: true,
  },
  {
    id: 'cargo-caixa',
    setorId: 'setor-frente',
    name: 'Caixa',
    color: '#FB923C',
    requiredWhileOpen: true,
    minPerHour: 1,
    alertLunchWithoutCover: true,
  },
  {
    id: 'cargo-farma',
    setorId: 'setor-farmacia',
    name: 'Farmacêutico',
    color: '#34D399',
    requiredWhileOpen: true,
    minPerHour: 1,
    requiredDailyMin: 1,
    alertLunchWithoutCover: true,
  },
];

const morningShift = {
  start: '07:50',
  lunchStart: '12:00',
  lunchEnd: '13:00',
  end: '16:50',
  weeklyHours: 44,
  saturday: {
    start: '08:00',
    lunchStart: '',
    lunchEnd: '',
    end: '14:00',
  },
};

const afternoonShift = {
  start: '12:30',
  lunchStart: '16:30',
  lunchEnd: '17:30',
  end: '21:00',
  weeklyHours: 44,
  saturday: {
    start: '14:00',
    lunchStart: '',
    lunchEnd: '',
    end: '20:00',
  },
};

export const INITIAL_EMPLOYEES: Employee[] = [
  {
    id: 'emp-1',
    name: 'Naiara',
    storeId: 'store-1',
    setorId: 'setor-atendimento',
    cargoId: 'cargo-perfumista',
    contractType: 'CLT',
    salary: 2250,
    cltChargesPct: 0,
    current6x1: { ...morningShift, restDayOfWeek: 0 },
    restDays5x2: [0, 1],
    restMode: 'rotativa',
    shiftCode: '1',
    turno: 'manha',
    pjNoFixedSchedule: false,
  },
  {
    id: 'emp-2',
    name: 'Letícia',
    storeId: 'store-1',
    setorId: 'setor-atendimento',
    cargoId: 'cargo-balconista',
    contractType: 'CLT',
    salary: 2250,
    cltChargesPct: 0,
    current6x1: { ...morningShift, restDayOfWeek: 3 },
    restDays5x2: [0, 2],
    restMode: 'rotativa',
    shiftCode: '1',
    turno: 'manha',
    pjNoFixedSchedule: false,
  },
  {
    id: 'emp-3',
    name: 'Rodrigo Souza',
    storeId: 'store-1',
    setorId: 'setor-atendimento',
    cargoId: 'cargo-atendente',
    contractType: 'CLT',
    salary: 2150,
    cltChargesPct: 0,
    current6x1: { ...afternoonShift, restDayOfWeek: 2 },
    restDays5x2: [0, 5],
    restMode: 'rotativa',
    shiftCode: '2',
    turno: 'tarde',
    pjNoFixedSchedule: false,
  },
  {
    id: 'emp-4',
    name: 'Vania Cecília',
    storeId: 'store-1',
    setorId: 'setor-frente',
    cargoId: 'cargo-caixa',
    contractType: 'CLT',
    salary: 2150,
    cltChargesPct: 0,
    current6x1: { ...morningShift, restDayOfWeek: 0 },
    restDays5x2: [0, 1],
    restMode: 'rotativa',
    shiftCode: '1',
    turno: 'manha',
    pjNoFixedSchedule: false,
  },
  {
    id: 'emp-5',
    name: 'Kauã Higor',
    storeId: 'store-1',
    setorId: 'setor-atendimento',
    cargoId: 'cargo-atendente',
    contractType: 'CLT',
    salary: 2150,
    cltChargesPct: 0,
    current6x1: { ...afternoonShift, restDayOfWeek: 4 },
    restDays5x2: [0, 4],
    restMode: 'rotativa',
    shiftCode: '2',
    turno: 'tarde',
    pjNoFixedSchedule: false,
  },
  {
    id: 'emp-6',
    name: 'Fernanda',
    storeId: 'store-1',
    setorId: 'setor-farmacia',
    cargoId: 'cargo-farma',
    contractType: 'PJ',
    salary: 5400,
    cltChargesPct: 0,
    current6x1: {
      start: '14:30',
      lunchStart: '',
      lunchEnd: '',
      end: '21:00',
      weeklyHours: 40,
      restDayOfWeek: 0,
    },
    // Farmacêutico: sem 2ª folga (só domingo / loja fechada)
    restDays5x2: [0, 0],
    restMode: 'fixa',
    shiftCode: 'PJ',
    turno: 'tarde',
    pjNoFixedSchedule: true,
    pjAvailability: 'Flexível · Prioridade Tarde/Fechamento',
    pjHourlyRate: 45,
    pjCanCoverCargoIds: ['cargo-balconista', 'cargo-atendente'],
    allowOvertime: false,
  },
  {
    id: 'emp-7',
    name: 'Fabio Homsi',
    storeId: 'store-1',
    setorId: 'setor-farmacia',
    cargoId: 'cargo-farma',
    contractType: 'PJ',
    salary: 5400,
    cltChargesPct: 0,
    current6x1: {
      start: '08:00',
      lunchStart: '',
      lunchEnd: '',
      end: '14:30',
      weeklyHours: 40,
      restDayOfWeek: 0,
    },
    // Farmacêutico: sem 2ª folga (só domingo / loja fechada)
    restDays5x2: [0, 0],
    restMode: 'fixa',
    shiftCode: 'PJ',
    turno: 'manha',
    pjNoFixedSchedule: true,
    pjAvailability: 'Flexível · Prioridade Abertura/Manhã',
    pjHourlyRate: 45,
    pjCanCoverCargoIds: ['cargo-balconista', 'cargo-atendente'],
    allowOvertime: false,
  },
  {
    id: 'emp-8',
    name: 'À contratar',
    storeId: 'store-1',
    setorId: 'setor-atendimento',
    cargoId: 'cargo-balconista',
    contractType: 'CLT',
    salary: 2250,
    cltChargesPct: 0,
    current6x1: { ...afternoonShift, restDayOfWeek: 1 },
    // Outra semente que a Letícia (balconistas nunca folgam no mesmo dia)
    restDays5x2: [0, 5],
    restMode: 'rotativa',
    shiftCode: '2',
    turno: 'tarde',
    pjNoFixedSchedule: false,
    isSimulatedHire: true,
  },
];

/**
 * Farmacêuticos PJ cobrindo a loja o mês inteiro (exceto domingo).
 */
export const INITIAL_OVERRIDES: DayOverridesMap = (() => {
  const map: DayOverridesMap = { 'emp-6': {}, 'emp-7': {} };
  for (let d = 1; d <= 31; d++) {
    const dow = new Date(2026, 11, d).getDay();
    if (dow === 0) {
      map['emp-6'][d] = { isOff: true };
      map['emp-7'][d] = { isOff: true };
      continue;
    }
    map['emp-6'][d] = {
      isOff: false,
      customShift: {
        start: '08:00',
        lunchStart: '',
        lunchEnd: '',
        end: '14:30',
      },
    };
    map['emp-7'][d] = {
      isOff: false,
      customShift: {
        start: '14:30',
        lunchStart: '',
        lunchEnd: '',
        end: '21:00',
      },
    };
  }
  return map;
})();

/** Seed da 2ª empresa = FourMed (turnos A/B/Estudantil + setores). */
export function buildSecondCompanySeed(_slug: string = SECOND_COMPANY_SLUG) {
  return buildFourMedSeed();
}
