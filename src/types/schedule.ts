export type ContractType = 'CLT' | 'PJ';
/**
 * - 6x1: escala atual ~44h
 * - 5x2: 8h24/dia · 2ª folga Seg–Sáb · 42h/sem (5 dias)
 * - 5x2_9h: 9h/dia · 2ª folga só Seg–Sex · sábado sempre trabalha 6h · 42h/sem (4×9h+6h)
 */
export type ScheduleMode = '6x1' | '5x2' | '5x2_9h';
/** Turno operacional: manhã (abertura), intermediário (~10h–19h), tarde (fechamento) */
export type WorkTurno = 'manha' | 'intermediario' | 'tarde';

export function isFiveByTwoMode(mode: ScheduleMode): boolean {
  return mode === '5x2' || mode === '5x2_9h';
}

export function isNineHourFiveByTwo(mode: ScheduleMode): boolean {
  return mode === '5x2_9h';
}
export type ScenarioType =
  | 'contratacao'
  | 'hora_extra'
  | 'contratacao_hora_extra'
  | 'menos_horario';

/** Motivo de ausência no dia (isOff). Legado sem reason = folga/manual. */
export type AbsenceReason = 'folga' | 'ferias' | 'atestado' | 'outro';

export type VacationStatus = 'planejado' | 'confirmado' | 'cancelado';

/** Workspace = empresa (tenant lógico). */
export interface CompanyMeta {
  workspaceId: string;
  slug: string;
  name: string;
}

export interface VacationPeriod {
  id: string;
  employeeId: string;
  storeId: string;
  /** ISO date YYYY-MM-DD */
  startDate: string;
  /** ISO date YYYY-MM-DD (inclusive) */
  endDate: string;
  /** Dias corridos no intervalo (inclusive) */
  days: number;
  parcel?: number;
  status: VacationStatus;
  notes?: string;
  /** Período aquisitivo (VacationAccrual.id) que este bloco consome */
  accrualId?: string;
}

/**
 * Período aquisitivo de férias (relatório "Períodos Aquisitivos Abertos").
 * - V = vencido (já adquirido, precisa ser gozado até o fim do concessivo)
 * - A = aberto (em aquisição; só pode ser gozado após `periodEnd`)
 */
export interface VacationAccrual {
  id: string;
  /** ISO YYYY-MM-DD */
  periodStart: string;
  periodEnd: string;
  /** Lim.S/Dobra do relatório (último dia para iniciar sem dobra) */
  limitDate: string;
  /** Saldo informado no relatório (dias; aceita fração p/ abertos) */
  balanceDays: number;
  /** Dias já pagos/gozados neste período */
  paidDays: number;
  /** Faltas injustificadas no período (reduz direito — CLT art. 130) */
  absences?: number;
  /** Dias de afastamento */
  leaveDays?: number;
  kind: 'V' | 'A';
}

/** Preferências individuais para distribuir férias */
export interface VacationPrefs {
  /** Tamanho dos blocos (ex.: [15, 15] ou [10, 10, 10]) */
  splitDays?: number[];
  /** Meses com prioridade (0 = jan … 11 = dez) */
  priorityMonths?: number[];
  /** Etiquetas exibidas na tela (ex.: "Mãe") */
  tags?: string[];
}

export interface VacationRuleGroup {
  id: string;
  name: string;
  employeeIds: string[];
  /** Dias livres mínimos entre férias de membros diferentes */
  minGapDays: number;
}

/** Regras de férias da empresa/loja (avisos — não bloqueiam) */
export interface StoreVacationRules {
  /** Máximo de pessoas de férias ao mesmo tempo (toda a loja) */
  maxSimultaneousTotal?: number;
  /** Meses a evitar (0 = jan) — ex.: 2º trimestre [3,4,5] */
  avoidMonths?: number[];
  groups?: VacationRuleGroup[];
  /** Divisão padrão dos blocos */
  defaultSplitDays?: number[];
  /** Data-base do relatório de saldos (ISO) */
  reportDate?: string;
}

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
  /**
   * Janela em que este cargo é exigido (HH:MM).
   * Omitido = horário efetivo da loja no dia.
   * Ex.: Compras FourMed 09:00–19:00; demais setores 08:00–18:00.
   */
  requiredFrom?: string;
  requiredUntil?: string;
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
  /** Loja à qual o colaborador pertence */
  storeId: string;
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
   * Folgas 5x2: [domingoFixo=0, segundaFolgaSeed].
   * - Padrão farmácia: 2ª folga Seg–Sex (rotativa ou fixa).
   * - Padrão FourMed: [0, 6] = sábado+domingo (domingo via loja fechada;
   *   sábado folga, salvo rotação `store.saturdayRotationEmployeeIds`).
   */
  restDays5x2: [number, number];
  /** Segunda folga: 'rotativa' (avança Seg–Sex a cada semana) ou 'fixa' */
  restMode?: 'rotativa' | 'fixa';
  /** Turno otimizado automaticamente para 5x2 (preserva o 6x1 original intacto) */
  optimizedShift5x2?: ShiftWindow;
  /** Código de turno visual na escala do mês (ex: 1, 2, 3, 4) */
  shiftCode: string;
  /**
   * Turno preferencial/atribuído: manhã (abertura), intermediário (~10h–19h)
   * ou tarde (fechamento). Usado pela IA e na equipe.
   */
  turno?: WorkTurno;
  /** Para PJ: sem horário fixo (alocação flexível / sob demanda) */
  pjNoFixedSchedule: boolean;
  /** Para PJ: disponibilidade/preferência opcional */
  pjAvailability?: string;
  /** Para PJ: valor por hora (se aplicável) */
  pjHourlyRate?: number;
  /**
   * Para PJ: cargos extras que esta pessoa também cobre enquanto está
   * trabalhando (além do cargo principal). Ex.: farmacêutico PJ cobrindo
   * atendente/balconista no mesmo turno.
   */
  pjCanCoverCargoIds?: string[];
  /** Se verdadeiro, é uma vaga simulada de contratação no cenário 5x2 */
  isSimulatedHire?: boolean;
  /** Se verdadeiro (padrão CLT), pode receber horas extras na simulação */
  allowOvertime?: boolean;
  /**
   * Coringa / essencial: destaque azul no gráfico da timeline
   * (ex.: FourMed — Marcos, Fabiana, Vanessa).
   */
  isCoringa?: boolean;
  /** Data de admissão (ISO YYYY-MM-DD) */
  admissionDate?: string;
  /** Períodos aquisitivos de férias com saldo */
  vacationAccruals?: VacationAccrual[];
  vacationPrefs?: VacationPrefs;
}

export interface StoreConfig {
  id: string;
  name: string;
  openTime: string; // "08:00"
  closeTime: string; // "21:00"
  saturdayOpenTime?: string; // "09:00" (também usado em feriados)
  saturdayCloseTime?: string; // "20:00" (também usado em feriados)
  minPeople: number; // Mínimo geral na loja
  /** Mínimo no sábado (ex.: FourMed = 1 na rotação). Default = minPeople */
  saturdayMinPeople?: number;
  targetWeeklyHours5x2: number; // 42 ou 40
  overtimeHourlyMultiplier: number; // ex: 1.5 (50%)
  overtimeSundayMultiplier?: number; // ex: 2.0 (100%)
  maxOvertimeHoursPerDay?: number; // ex: 2
  /**
   * Feriados do mês (ex: [25]).
   * Farmácia: loja costuma abrir (horário de sábado), salvo dias em teamWideOffDays.
   * FourMed: todos os feriados também vão em teamWideOffDays (loja fechada).
   */
  holidays: number[];
  /** Dias da semana em que a loja não abre (0=Dom … 6=Sáb). Padrão: [0] */
  closedWeekdays?: number[];
  /**
   * Dias do mês com folga coletiva (loja fechada; 0h no total mensal).
   * Se omitido: legado — dia 25 é coletivo somente se estiver em `holidays`.
   */
  teamWideOffDays?: number[];
  /**
   * Pool que rotaciona o plantão de sábado (1 por semana, na ordem do array).
   * Usado com restDays5x2 [0,6]: os demais folgam sábado.
   */
  saturdayRotationEmployeeIds?: string[];
  /** Curva de demanda/vendas por hora (07h até 22h -> 16 valores) */
  demandCurve: number[];
  /** Máx. pessoas do mesmo cargo em férias no mesmo dia (UI anual). */
  maxSimultaneousVacationsPerCargo?: number;
  vacationRules?: StoreVacationRules;
}

export interface DayEmployeeOverride {
  isOff?: boolean;
  /** Motivo quando isOff; ausente = folga/manual (legado) */
  reason?: AbsenceReason;
  customShift?: ShiftWindow;
  isOvertime?: boolean;
  /** Quando um PJ/colaborador cobre lacuna de outro cargo obrigatório */
  coversCargoId?: string;
  /** Gerado pela cobertura automática (pode ser limpo sem perder edição manual) */
  autoGenerated?: boolean;
}

export type DayOverridesMap = Record<string, Record<number, DayEmployeeOverride>>;

export interface DayEmployeeSchedule {
  employee: Employee;
  cargo: Cargo;
  setor: Setor;
  isOff: boolean;
  /** Motivo da folga/ausência quando isOff */
  absenceReason?: AbsenceReason;
  isPjFlexible: boolean;
  isOvertime: boolean;
  shift: ShiftWindow | null;
  workedMinutes: number;
  shiftLabel: string; // "1", "2", "F", "FE", "S1", "PJ"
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
  /**
   * Relatório de almoço do dia (somente leitura — não altera horários).
   * Quantas pessoas almoçam juntas e se cargos obrigatórios ficam descobertos.
   */
  lunchReport?: LunchCoverageReport;
}

export interface LunchOverlapInterval {
  startMin: number;
  endMin: number;
  label: string;
  peopleCount: number;
  names: string[];
}

export interface LunchCoverageRisk {
  cargoName: string;
  intervals: GapInterval[];
  /** Nomes de quem está em almoço nesses intervalos */
  atLunchNames: string[];
}

export interface LunchCoverageReport {
  /** Máximo de pessoas em almoço ao mesmo tempo */
  peakAtLunch: number;
  /** Intervalos com 2+ pessoas almoçando juntos */
  concurrentLunches: LunchOverlapInterval[];
  /** Cargos obrigatórios descobertos durante almoço (intercorrência) */
  coverageRisks: LunchCoverageRisk[];
  /** Há risco de faltar função obrigatória no almoço */
  hasIntercorrencia: boolean;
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
