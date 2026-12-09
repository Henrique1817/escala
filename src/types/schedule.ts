export type ContractType = 'CLT' | 'PJ';
export type ScheduleMode = '6x1' | '5x2';
export type ScenarioType =
  | 'contratacao'
  | 'hora_extra'
  | 'contratacao_hora_extra'
  | 'menos_horario';

export interface Setor {
  id: string;
  name: string;
  color: string;
  description?: string;
}

export interface Cargo {
  id: string;
  setorId: string;
  name: string;
  color: string;
  /** Se true, gera alerta crítico (vermelho) quando a loja está aberta sem ninguém deste cargo */
  requiredWhileOpen: boolean;
  /** Mínimo de pessoas deste cargo simultaneamente na loja */
  minPerHour: number;
  /**
   * Mínimo de pessoas deste cargo presentes no dia (pelo menos 1 turno).
   * Ex.: balconista, atendente e farmacêutico = 1.
   */
  requiredDailyMin?: number;
  /** Se true, alerta quando o único profissional sai para almoço */
  alertLunchWithoutCover?: boolean;
}

export interface ShiftWindow {
  start: string; // "HH:MM"
  lunchStart: string; // "HH:MM" (empty if no lunch)
  lunchEnd: string; // "HH:MM"
  end: string; // "HH:MM"
}

export interface Schedule6x1Config extends ShiftWindow {
  /** Carga semanal em horas (aceita fração; ex: 44.5 = 44h30) */
  weeklyHours: number;
  /** 0 = Dom, 1 = Seg, ..., 6 = Sáb */
  restDayOfWeek: number;
  /** Horário específico de sábado na 6x1 (se omitido, usa o horário dos demais dias) */
  saturday?: ShiftWindow;
}

export interface Employee {
  id: string;
  name: string;
  setorId: string;
  cargoId: string;
  contractType: ContractType;
  /** Salário base mensal (CLT) ou valor mensal estimado/contrato (PJ) */
  salary: number;
  /** Encargos CLT em % (ex: 70). Para PJ é 0. */
  cltChargesPct: number;
  /** Horário atual na escala 6x1 (usado para CLT e referência) */
  current6x1: Schedule6x1Config;
  /**
   * Folgas 5x2: [domingoFixo=0, segundaFolga].
   * Domingo é sempre folga (loja fechada). A segunda folga (1–6) rotaciona se restMode='rotativa'.
   */
  restDays5x2: [number, number];
  /** Segunda folga: 'rotativa' (avança Mon–Sáb a cada semana) ou 'fixa' */
  restMode?: 'rotativa' | 'fixa';
  /** Turno otimizado automaticamente para 5x2 (preserva o 6x1 original intacto) */
  optimizedShift5x2?: ShiftWindow;
  /** Código de turno visual na escala do mês (ex: 1, 2, 3, 4) */
  shiftCode: string;
  /** Para PJ: sem horário fixo (alocação flexível / sob demanda) */
  pjNoFixedSchedule: boolean;
  /** Para PJ: disponibilidade/preferência opcional */
  pjAvailability?: string;
  /** Para PJ: valor por hora (se aplicável) */
  pjHourlyRate?: number;
  /** Se verdadeiro, é uma vaga simulada de contratação no cenário 5x2 */
  isSimulatedHire?: boolean;
  /** Se verdadeiro (padrão CLT), pode receber horas extras na simulação */
  allowOvertime?: boolean;
}

export interface StoreConfig {
  id: string;
  name: string;
  openTime: string; // "08:00"
  closeTime: string; // "21:00"
  saturdayOpenTime?: string; // "09:00" (também usado em feriados)
  saturdayCloseTime?: string; // "20:00" (também usado em feriados)
  minPeople: number; // Mínimo geral na loja
  targetWeeklyHours5x2: number; // 42 ou 40
  overtimeHourlyMultiplier: number; // ex: 1.5 (50%)
  overtimeSundayMultiplier?: number; // ex: 2.0 (100%)
  maxOvertimeHoursPerDay?: number; // ex: 2
  holidays: number[]; // Dias do mês que são feriados (ex: [25])
  /** Dias da semana em que a loja não abre (0=Dom … 6=Sáb). Padrão: [0] */
  closedWeekdays?: number[];
  /** Curva de demanda/vendas por hora (07h até 22h -> 16 valores) */
  demandCurve: number[];
}

export interface DayEmployeeOverride {
  isOff?: boolean;
  customShift?: ShiftWindow;
  isOvertime?: boolean;
  /** Quando um PJ/colaborador cobre lacuna de outro cargo obrigatório */
  coversCargoId?: string;
}

export type DayOverridesMap = Record<string, Record<number, DayEmployeeOverride>>;

export interface DayEmployeeSchedule {
  employee: Employee;
  cargo: Cargo;
  setor: Setor;
  isOff: boolean;
  isPjFlexible: boolean;
  isOvertime: boolean;
  shift: ShiftWindow | null;
  workedMinutes: number;
  shiftLabel: string; // "1", "2", "F", "S1", "PJ"
  /** Cargo obrigatório que esta pessoa está cobrindo além do próprio (auto-cobertura) */
  coversCargoId?: string;
}

export interface GapInterval {
  startMin: number;
  endMin: number;
  label: string;
}

export interface DayAnalysis {
  day: number;
  dayOfWeek: number; // 0..6
  isHoliday: boolean;
  effectiveOpenTime: string;
  effectiveCloseTime: string;
  schedules: DayEmployeeSchedule[];
  hourlyCoverage: { hour: number; total: number; byCargo: Record<string, number> }[];
  criticalGaps: { cargoName: string; intervals: GapInterval[] }[];
  belowMinIntervals: GapInterval[];
  lunchAloneAlerts: { cargoName: string; intervals: GapInterval[] }[];
  alertCount: number;
  peakPeople: number;
  /** Pessoas que o motor escalou sozinho neste dia (para persistir em overrides) */
  autoPjAssignments?: {
    empId: string;
    shift: ShiftWindow;
    coversCargoId?: string;
  }[];
}

export interface ScenarioCostSummary {
  scenario: ScenarioType;
  label: string;
  recommended?: boolean;
  currentMonthlyCost6x1: number;
  simulatedMonthlyCost5x2: number;
  extraHiresNeeded: number;
  overtimeHoursMonth: number;
  overtimeCostMonth: number;
  newHiresCostMonth: number;
  totalAlertsMonth: number;
  coveragePct: number;
}
