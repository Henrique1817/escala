import {
  Cargo,
  DayOverridesMap,
  Employee,
  Setor,
  StoreConfig,
} from '../types/schedule';

export const INITIAL_STORE: StoreConfig = {
  id: 'store-1',
  name: 'Farma&cia - Bela Vista',
  openTime: '07:50',
  closeTime: '21:00',
  saturdayOpenTime: '09:00',
  saturdayCloseTime: '20:00',
  minPeople: 3,
  targetWeeklyHours5x2: 42,
  overtimeHourlyMultiplier: 1.5,
  overtimeSundayMultiplier: 2.0,
  maxOvertimeHoursPerDay: 2,
  holidays: [25],
  closedWeekdays: [0], // Domingo fechado
  // 07h to 22h (16 slots)
  demandCurve: [1.2, 2.5, 4.2, 5.6, 5.9, 5.5, 4.3, 3.8, 4.1, 4.9, 5.8, 6.6, 6.8, 5.9, 4.7, 3.2],
};

export const INITIAL_SETORES: Setor[] = [
  { id: 'setor-atendimento', name: 'Atendimento & Vendas', color: '#EAB308', description: 'Balcão e apoio ao cliente' },
  { id: 'setor-farmacia', name: 'Área Técnica (Farmácia)', color: '#10B981', description: 'Responsabilidade técnica e dispensação' },
  { id: 'setor-frente', name: 'Frente de Caixa', color: '#F97316', description: 'Operação de caixa e fechamento' },
  { id: 'setor-apoio', name: 'Apoio & Estoque', color: '#3B82F6', description: 'Reposição e organização' },
];

export const INITIAL_CARGOS: Cargo[] = [
  {
    id: 'cargo-balconista',
    setorId: 'setor-atendimento',
    name: 'Balconista',
    color: '#EAB308',
    requiredWhileOpen: true,
    minPerHour: 1,
    requiredDailyMin: 1,
  },
  {
    id: 'cargo-atendente',
    setorId: 'setor-atendimento',
    name: 'Atendente 1',
    color: '#F59E0B',
    requiredWhileOpen: true,
    minPerHour: 1,
    requiredDailyMin: 1,
  },
  {
    id: 'cargo-atendente-2',
    setorId: 'setor-atendimento',
    name: 'Atendente 2',
    color: '#D97706',
    requiredWhileOpen: true,
    minPerHour: 1,
    requiredDailyMin: 1,
  },
  {
    id: 'cargo-auxiliar',
    setorId: 'setor-apoio',
    name: 'Auxiliar',
    color: '#60A5FA',
    requiredWhileOpen: false,
    minPerHour: 0,
  },
  {
    id: 'cargo-caixa',
    setorId: 'setor-frente',
    name: 'Caixa',
    color: '#FB923C',
    requiredWhileOpen: true,
    minPerHour: 1,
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

export const INITIAL_EMPLOYEES: Employee[] = [
  {
    id: 'emp-1',
    name: 'Naiara',
    setorId: 'setor-atendimento',
    cargoId: 'cargo-balconista',
    contractType: 'CLT',
    salary: 2250,
    cltChargesPct: 0,
    current6x1: {
      start: '08:00',
      lunchStart: '12:00',
      lunchEnd: '13:00',
      end: '16:20',
      weeklyHours: 44,
      restDayOfWeek: 0,
    },
    restDays5x2: [0, 2],
    restMode: 'rotativa',
    shiftCode: '1',
    turno: 'manha',
    pjNoFixedSchedule: false,
  },
  {
    id: 'emp-2',
    name: 'João Vito',
    setorId: 'setor-atendimento',
    cargoId: 'cargo-balconista',
    contractType: 'CLT',
    salary: 2250,
    cltChargesPct: 0,
    current6x1: {
      start: '12:40',
      lunchStart: '16:00',
      lunchEnd: '17:00',
      end: '21:00',
      weeklyHours: 44,
      restDayOfWeek: 1,
    },
    restDays5x2: [0, 4],
    restMode: 'rotativa',
    shiftCode: '2',
    turno: 'tarde',
    pjNoFixedSchedule: false,
  },
  {
    id: 'emp-3',
    name: 'Letícia',
    setorId: 'setor-atendimento',
    cargoId: 'cargo-atendente',
    contractType: 'CLT',
    salary: 2250,
    cltChargesPct: 0,
    current6x1: {
      start: '09:30',
      lunchStart: '13:30',
      lunchEnd: '14:30',
      end: '17:50',
      weeklyHours: 44,
      restDayOfWeek: 3,
    },
    restDays5x2: [0, 3],
    restMode: 'rotativa',
    shiftCode: '3',
    turno: 'manha',
    pjNoFixedSchedule: false,
  },
  {
    id: 'emp-4',
    name: 'Rodrigo Souza',
    setorId: 'setor-apoio',
    cargoId: 'cargo-auxiliar',
    contractType: 'CLT',
    salary: 1980,
    cltChargesPct: 0,
    current6x1: {
      start: '12:40',
      lunchStart: '16:00',
      lunchEnd: '17:00',
      end: '21:00',
      weeklyHours: 44,
      restDayOfWeek: 2,
    },
    restDays5x2: [0, 5],
    restMode: 'rotativa',
    shiftCode: '2',
    turno: 'tarde',
    pjNoFixedSchedule: false,
  },
  {
    id: 'emp-5',
    name: 'Vania Cecília',
    setorId: 'setor-atendimento',
    cargoId: 'cargo-atendente-2',
    contractType: 'CLT',
    salary: 2150,
    cltChargesPct: 0,
    current6x1: {
      start: '08:00',
      lunchStart: '12:00',
      lunchEnd: '13:00',
      end: '16:20',
      weeklyHours: 44,
      restDayOfWeek: 0,
    },
    restDays5x2: [0, 1],
    restMode: 'rotativa',
    shiftCode: '1',
    turno: 'manha',
    pjNoFixedSchedule: false,
  },
  {
    id: 'emp-6',
    name: 'Kauã Higor',
    setorId: 'setor-frente',
    cargoId: 'cargo-caixa',
    contractType: 'CLT',
    salary: 2150,
    cltChargesPct: 0,
    current6x1: {
      start: '12:40',
      lunchStart: '16:00',
      lunchEnd: '17:00',
      end: '21:00',
      weeklyHours: 44,
      restDayOfWeek: 4,
    },
    restDays5x2: [0, 6],
    restMode: 'rotativa',
    shiftCode: '2',
    turno: 'tarde',
    pjNoFixedSchedule: false,
  },
  {
    id: 'emp-7',
    name: 'Fernanda',
    setorId: 'setor-farmacia',
    cargoId: 'cargo-farma',
    contractType: 'PJ',
    salary: 5400,
    cltChargesPct: 0,
    current6x1: {
      start: '08:00',
      lunchStart: '12:00',
      lunchEnd: '13:00',
      end: '16:20',
      weeklyHours: 44,
      restDayOfWeek: 0,
    },
    restDays5x2: [0, 2],
    restMode: 'rotativa',
    shiftCode: 'PJ',
    turno: 'manha',
    pjNoFixedSchedule: true,
    pjAvailability: 'Flexível · Prioridade Abertura/Manhã',
    pjHourlyRate: 45,
    pjCanCoverCargoIds: [
      'cargo-balconista',
      'cargo-atendente',
      'cargo-atendente-2',
    ],
    allowOvertime: false,
  },
  {
    id: 'emp-8',
    name: 'Fabio Homsl',
    setorId: 'setor-farmacia',
    cargoId: 'cargo-farma',
    contractType: 'PJ',
    salary: 5400,
    cltChargesPct: 0,
    current6x1: {
      start: '12:40',
      lunchStart: '16:00',
      lunchEnd: '17:00',
      end: '21:00',
      weeklyHours: 44,
      restDayOfWeek: 4,
    },
    restDays5x2: [0, 5],
    restMode: 'rotativa',
    shiftCode: 'PJ',
    turno: 'tarde',
    pjNoFixedSchedule: true,
    pjAvailability: 'Flexível · Prioridade Tarde/Fechamento',
    pjHourlyRate: 45,
    pjCanCoverCargoIds: [
      'cargo-balconista',
      'cargo-atendente',
      'cargo-atendente-2',
    ],
    allowOvertime: false,
  },
];

/**
 * Alocação inicial dos 2 farmacêuticos PJ cobrindo 100% do horário da loja (08:00–21:00)
 */
export const INITIAL_OVERRIDES: DayOverridesMap = (() => {
  const map: DayOverridesMap = { 'emp-7': {}, 'emp-8': {} };
  // Dezembro/2026 começa numa terça; domingo = dayOfWeek 0 — não aloca PJ
  for (let d = 1; d <= 31; d++) {
    const dow = new Date(2026, 11, d).getDay();
    if (dow === 0) {
      map['emp-7'][d] = { isOff: true };
      map['emp-8'][d] = { isOff: true };
      continue;
    }
    map['emp-7'][d] = {
      isOff: false,
      customShift: {
        start: '08:00',
        lunchStart: '',
        lunchEnd: '',
        end: '14:30',
      },
    };
    map['emp-8'][d] = {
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
