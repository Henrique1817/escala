import React, { useState } from 'react';
import { X, Trash2, Sparkles, ArrowRight } from 'lucide-react';
import {
  Cargo,
  ContractType,
  Employee,
  ScheduleMode,
  Setor,
  StoreConfig,
  VacationPeriod,
  WorkTurno,
  isFiveByTwoMode,
  isNineHourFiveByTwo,
} from '../types/schedule';
import {
  makeVacationPeriod,
  validateVacationPeriod,
} from '../domain/vacations';
import {
  adaptShiftToDailyWorkMin,
  bandFromTurno,
  buildBandShift,
  dailyWorkMinutesForMode,
  inferTurnoFromShift,
} from '../engine/aiSchedule';
import {
  calculateEmployeeMonthlyCost,
  convert6x1To5x2Shift,
  defaultPjCanCoverCargoIds,
  getEssentialCargoIds,
  isFarmaceuticoEmployee,
} from '../engine/scheduleEngine';
import {
  WEEKDAY_NAMES,
  formatCurrencyBRL,
  formatMinutesToDuration,
  formatShiftParts,
} from '../utils/time';

interface EmployeeModalProps {
  employee: Employee | null;
  defaultCargoId?: string;
  setores: Setor[];
  cargos: Cargo[];
  store: StoreConfig;
  /** Modo atual da escala — no 5x2_9h a 2ª folga não pode ser sábado */
  scheduleMode?: ScheduleMode;
  vacationPeriods?: VacationPeriod[];
  onChangeVacations?: (periods: VacationPeriod[]) => void;
  onSave: (emp: Employee) => void;
  onDelete?: (empId: string) => void;
  onClose: () => void;
}

export const EmployeeModal: React.FC<EmployeeModalProps> = ({
  employee,
  defaultCargoId,
  setores,
  cargos,
  store,
  scheduleMode = '5x2',
  vacationPeriods = [],
  onChangeVacations,
  onSave,
  onDelete,
  onClose,
}) => {
  // 2ª folga Seg–Sex nos dois modos 5x2 (folgas idênticas em 8h24 e 9h)
  const restPoolEndsAt = 5;
  const initialCargo =
    cargos.find((c) => c.id === (employee?.cargoId ?? defaultCargoId)) ??
    cargos[0];

  const [name, setName] = useState(employee?.name ?? '');
  const [cargoId, setCargoId] = useState(initialCargo?.id ?? '');
  const [setorId, setSetorId] = useState(
    employee?.setorId ?? initialCargo?.setorId ?? setores[0]?.id ?? ''
  );
  const [contractType, setContractType] = useState<ContractType>(
    employee?.contractType ?? 'CLT'
  );
  const [salary, setSalary] = useState(employee?.salary ?? 2250);
  const [includeCltCharges, setIncludeCltCharges] = useState(
    employee ? (employee.cltChargesPct ?? 0) > 0 : false
  );
  const [cltChargesPct, setCltChargesPct] = useState(
    employee && employee.cltChargesPct > 0 ? employee.cltChargesPct : 70
  );

  // 6x1 fields
  const [start6x1, setStart6x1] = useState(
    employee?.current6x1.start ?? '08:00'
  );
  const [lunchStart6x1, setLunchStart6x1] = useState(
    employee?.current6x1.lunchStart ?? '12:00'
  );
  const [lunchEnd6x1, setLunchEnd6x1] = useState(
    employee?.current6x1.lunchEnd ?? '13:00'
  );
  const [end6x1, setEnd6x1] = useState(employee?.current6x1.end ?? '16:20');
  const [hasSaturdayHours, setHasSaturdayHours] = useState(
    Boolean(employee?.current6x1.saturday)
  );
  const [satStart6x1, setSatStart6x1] = useState(
    employee?.current6x1.saturday?.start ??
      store.saturdayOpenTime ??
      '09:00'
  );
  const initialSatHasLunch = Boolean(
    employee?.current6x1.saturday?.lunchStart &&
      employee?.current6x1.saturday?.lunchEnd
  );
  const [satHasLunch, setSatHasLunch] = useState(
    employee?.current6x1.saturday ? initialSatHasLunch : false
  );
  const [satLunchStart6x1, setSatLunchStart6x1] = useState(
    employee?.current6x1.saturday?.lunchStart || '12:00'
  );
  const [satLunchEnd6x1, setSatLunchEnd6x1] = useState(
    employee?.current6x1.saturday?.lunchEnd || '13:00'
  );
  const [satEnd6x1, setSatEnd6x1] = useState(
    employee?.current6x1.saturday?.end ??
      store.saturdayCloseTime ??
      '16:00'
  );
  const initialWeeklyMin = Math.round(
    (employee?.current6x1.weeklyHours ?? 44) * 60
  );
  const [weeklyHoursPart, setWeeklyHoursPart] = useState(
    Math.floor(initialWeeklyMin / 60)
  );
  const [weeklyMinutesPart, setWeeklyMinutesPart] = useState(
    initialWeeklyMin % 60
  );
  const [restDay6x1, setRestDay6x1] = useState(
    employee?.current6x1.restDayOfWeek ?? 0
  );

  // 5x2: domingo + 2ª folga (Seg–Sex rotativa, ou sáb=6 fixo FourMed)
  const initialRotating =
    employee?.restDays5x2.find((d) => d !== 0) ??
    employee?.restDays5x2[1] ??
    2;
  const weekendRestSeed = initialRotating === 6;
  const [restMode, setRestMode] = useState<'rotativa' | 'fixa'>(
    weekendRestSeed
      ? 'fixa'
      : isFiveByTwoMode(scheduleMode)
        ? 'rotativa'
        : (employee?.restMode ?? 'rotativa')
  );
  const [rest5x2Rotating, setRest5x2Rotating] = useState(
    initialRotating === 0 ? 2 : initialRotating
  );
  const [isCoringa, setIsCoringa] = useState(Boolean(employee?.isCoringa));
  const [shiftCode, setShiftCode] = useState(employee?.shiftCode ?? '1');
  const [turno, setTurno] = useState<WorkTurno>(
    employee?.turno ??
      inferTurnoFromShift(employee?.current6x1.start ?? '08:00', store)
  );

  // PJ fields
  const [pjNoFixedSchedule, setPjNoFixedSchedule] = useState(
    employee ? employee.pjNoFixedSchedule : true
  );
  const [pjAvailability, setPjAvailability] = useState(
    employee?.pjAvailability ?? 'Sob demanda / Horário flexível'
  );
  const [pjHourlyRate, setPjHourlyRate] = useState(employee?.pjHourlyRate ?? 45);
  const [pjCanCoverCargoIds, setPjCanCoverCargoIds] = useState<string[]>(() => {
    if (employee?.contractType === 'PJ') {
      if (employee.pjCanCoverCargoIds !== undefined) {
        return employee.pjCanCoverCargoIds;
      }
      return defaultPjCanCoverCargoIds(
        { cargoId: initialCargo?.id ?? '', contractType: 'PJ' },
        cargos
      );
    }
    return [];
  });

  const handleCargoChange = (newCargoId: string) => {
    setCargoId(newCargoId);
    const found = cargos.find((c) => c.id === newCargoId);
    if (found) setSetorId(found.setorId);
  };

  const isFarmaDraft = isFarmaceuticoEmployee(
    { cargoId },
    cargos
  );
  const dailyMin = dailyWorkMinutesForMode(scheduleMode);
  const band = bandFromTurno(turno);
  const hoursDraft = {
    start: start6x1,
    lunchStart: lunchStart6x1,
    lunchEnd: lunchEnd6x1,
    end: end6x1,
  };
  // 5x2 respeita E/A/S cadastrados, só ajusta minutos úteis do modo
  const optimizedFromForm =
    contractType === 'PJ' && pjNoFixedSchedule
      ? undefined
      : adaptShiftToDailyWorkMin(hoursDraft, store, dailyMin, band);

  const draftEmployee: Employee = {
    id: employee?.id ?? `emp-${Date.now()}`,
    name: name.trim() || 'Novo Funcionário',
    storeId: employee?.storeId ?? store.id,
    setorId,
    cargoId,
    contractType,
    salary: Number(salary) || 0,
    cltChargesPct:
      contractType === 'CLT' && includeCltCharges
        ? Number(cltChargesPct) || 0
        : 0,
    current6x1: {
      start: start6x1,
      lunchStart: lunchStart6x1,
      lunchEnd: lunchEnd6x1,
      end: end6x1,
      weeklyHours:
        (Math.max(0, Number(weeklyHoursPart) || 0) * 60 +
          Math.min(59, Math.max(0, Number(weeklyMinutesPart) || 0))) /
        60,
      restDayOfWeek: isFarmaDraft ? 0 : Number(restDay6x1),
      saturday: hasSaturdayHours
        ? {
            start: satStart6x1,
            lunchStart: satHasLunch ? satLunchStart6x1 : '',
            lunchEnd: satHasLunch ? satLunchEnd6x1 : '',
            end: satEnd6x1,
          }
        : undefined,
    },
    restDays5x2: isFarmaDraft
      ? ([0, 0] as [number, number])
      : ([0, Number(rest5x2Rotating) || 2] as [number, number]),
    // Farmacêutico: sem 2ª folga. Sáb+dom (6): fixa. Senão: escolha do form.
    restMode: isFarmaDraft
      ? 'fixa'
      : Number(rest5x2Rotating) === 6
        ? 'fixa'
        : isFiveByTwoMode(scheduleMode)
          ? restMode
          : restMode,
    optimizedShift5x2: optimizedFromForm,
    shiftCode:
      shiftCode ||
      (turno === 'manha' ? '1' : turno === 'intermediario' ? '3' : '2'),
    turno,
    isCoringa,
    pjNoFixedSchedule: contractType === 'PJ' ? pjNoFixedSchedule : false,
    pjAvailability: contractType === 'PJ' ? pjAvailability : undefined,
    pjHourlyRate: contractType === 'PJ' ? Number(pjHourlyRate) || 0 : undefined,
    pjCanCoverCargoIds:
      contractType === 'PJ'
        ? pjCanCoverCargoIds.filter((id) => id !== cargoId)
        : undefined,
  };

  const preview5x2 =
    optimizedFromForm ?? convert6x1To5x2Shift(draftEmployee, store);
  const previewParts = formatShiftParts(preview5x2);
  const totalCost = calculateEmployeeMonthlyCost(draftEmployee);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave(draftEmployee);
  };

  const [vacStart, setVacStart] = useState('');
  const [vacEnd, setVacEnd] = useState('');
  const [vacError, setVacError] = useState<string | null>(null);
  const empVacations = vacationPeriods.filter(
    (p) =>
      p.employeeId === (employee?.id ?? '') &&
      p.status !== 'cancelado' &&
      p.storeId === store.id
  );

  const handleAddVacation = () => {
    if (!employee || !onChangeVacations || !vacStart || !vacEnd) return;
    const draft = makeVacationPeriod({
      employeeId: employee.id,
      storeId: store.id,
      startDate: vacStart,
      endDate: vacEnd,
      status: 'confirmado',
    });
    const err = validateVacationPeriod(draft, vacationPeriods);
    if (err) {
      setVacError(err);
      return;
    }
    setVacError(null);
    onChangeVacations([...vacationPeriods, draft]);
    setVacStart('');
    setVacEnd('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {employee ? 'Editar Funcionário' : 'Adicionar Funcionário'}
            </h3>
            <p className="text-xs text-slate-500">
              Configure setor, cargo, regime (CLT ou PJ), salário e horário 6x1 atual.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
          {/* Name & Code */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nome completo *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Maria Clara"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Turno (código)
              </label>
              <input
                type="text"
                maxLength={3}
                value={shiftCode}
                onChange={(e) => setShiftCode(e.target.value)}
                placeholder="1"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Cargo, Setor & Turno */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Cargo
              </label>
              <select
                value={cargoId}
                onChange={(e) => handleCargoChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {cargos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Setor
              </label>
              <select
                value={setorId}
                onChange={(e) => setSetorId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {setores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Turno
              </label>
              <select
                value={turno}
                onChange={(e) => {
                  const next = e.target.value as WorkTurno;
                  setTurno(next);
                  setShiftCode(
                    next === 'manha' ? '1' : next === 'intermediario' ? '3' : '2'
                  );
                  // Alinha texto de disponibilidade PJ ao turno escolhido
                  if (contractType === 'PJ') {
                    setPjAvailability(
                      next === 'tarde'
                        ? 'Flexível · Prioridade Tarde/Fechamento'
                        : next === 'intermediario'
                          ? 'Flexível · Prioridade Intermediário'
                          : 'Flexível · Prioridade Abertura/Manhã'
                    );
                  }
                  const dailyMin = dailyWorkMinutesForMode(scheduleMode);
                  const shift = buildBandShift(
                    bandFromTurno(next),
                    store,
                    false,
                    dailyMin
                  );
                  setStart6x1(shift.start);
                  setLunchStart6x1(shift.lunchStart);
                  setLunchEnd6x1(shift.lunchEnd);
                  setEnd6x1(shift.end);
                  setWeeklyHoursPart(42);
                  setWeeklyMinutesPart(0);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="manha">Manhã (almoço 1h20)</option>
                <option value="intermediario">
                  Intermediário ~10h–19h (almoço 1h20)
                </option>
                <option value="tarde">Tarde (almoço 1h)</option>
              </select>
              <p className="text-[10px] text-slate-500 mt-1">
                {isNineHourFiveByTwo(scheduleMode) ? '9h' : '8h24'} úteis ·
                loja {store.openTime}–{store.closeTime}
                {turno === 'intermediario'
                  ? ' · cobre lacunas do Atendente 1'
                  : ''}
              </p>
              <label className="mt-2 flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isCoringa}
                  onChange={(e) => setIsCoringa(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Coringa / essencial
                <span className="font-normal text-slate-500">
                  (barra azul no gráfico)
                </span>
              </label>
            </div>
          </div>

          {/* Contract Type & Salary */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Regime de contratação
                </label>
                <div className="inline-flex bg-white p-0.5 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setContractType('CLT')}
                    className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-all ${
                      contractType === 'CLT'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    CLT (Fixo)
                  </button>
                  <button
                    type="button"
                    onClick={() => setContractType('PJ')}
                    className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-all ${
                      contractType === 'PJ'
                        ? 'bg-purple-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    PJ (Flexível)
                  </button>
                </div>
              </div>

              <div className="text-right">
                <div className="text-[11px] text-slate-500">
                  Custo mensal estimado
                </div>
                <div className="text-base font-bold text-slate-900">
                  {formatCurrencyBRL(totalCost)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {contractType === 'CLT'
                    ? 'Salário base mensal (R$)'
                    : 'Valor mensal contrato PJ (R$)'}
                </label>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={salary}
                  onChange={(e) => setSalary(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {contractType === 'CLT' ? (
                <div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 mb-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeCltCharges}
                      onChange={(e) => setIncludeCltCharges(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Encargos CLT (%)</span>
                    <span className="text-[10px] font-normal text-slate-400">
                      (opcional)
                    </span>
                  </label>
                  {includeCltCharges ? (
                    <input
                      type="number"
                      min={0}
                      max={150}
                      value={cltChargesPct}
                      onChange={(e) => setCltChargesPct(Number(e.target.value))}
                      placeholder="Ex: 70"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  ) : (
                    <div className="w-full px-3 py-2 text-xs text-slate-400 bg-slate-100 border border-slate-200 rounded-lg">
                      Não aplicado (apenas salário base)
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Valor hora PJ (opcional, R$)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={pjHourlyRate}
                    onChange={(e) => setPjHourlyRate(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}
            </div>
          </div>

          {/* PJ Flexible Options */}
          {contractType === 'PJ' && (
            <div className="p-4 rounded-xl bg-purple-50/70 border border-purple-200 space-y-3">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pjNoFixedSchedule}
                  onChange={(e) => setPjNoFixedSchedule(e.target.checked)}
                  className="mt-0.5 rounded border-purple-300 text-purple-600 focus:ring-purple-500"
                />
                <div>
                  <span className="text-xs font-bold text-purple-900 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    PJ sem horário fixo (alocação flexível / sob demanda)
                  </span>
                  <p className="text-[11px] text-purple-700 mt-0.5">
                    Não segue regra rígida de 6x1 ou 5x2. Você pode alocar turnos
                    pontuais diretamente na linha do tempo do dia.
                  </p>
                </div>
              </label>

              {pjNoFixedSchedule && (
                <div>
                  <label className="block text-xs font-semibold text-purple-900 mb-1">
                    Observação de disponibilidade
                  </label>
                  <input
                    type="text"
                    value={pjAvailability}
                    onChange={(e) => setPjAvailability(e.target.value)}
                    placeholder="Ex: Disponível seg a sex à tarde"
                    className="w-full px-3 py-1.5 text-xs bg-white border border-purple-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
              )}

              <div>
                <p className="text-xs font-bold text-purple-900 mb-1">
                  Também pode cobrir (multi-função)
                </p>
                <p className="text-[11px] text-purple-700 mb-2">
                  Enquanto estiver no turno, conta para essas funções sem
                  mudar o cargo principal.
                </p>
                <div className="flex flex-wrap gap-2">
                  {cargos
                    .filter((c) => c.id !== cargoId)
                    .map((c) => {
                      const checked = pjCanCoverCargoIds.includes(c.id);
                      const essential = getEssentialCargoIds(cargos).includes(
                        c.id
                      );
                      return (
                        <label
                          key={c.id}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer ${
                            checked
                              ? 'bg-purple-100 border-purple-300 text-purple-900'
                              : 'bg-white border-purple-200 text-slate-600'
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="rounded border-purple-300 text-purple-600 focus:ring-purple-500"
                            checked={checked}
                            onChange={(e) => {
                              setPjCanCoverCargoIds((prev) =>
                                e.target.checked
                                  ? [...prev, c.id]
                                  : prev.filter((id) => id !== c.id)
                              );
                            }}
                          />
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: c.color }}
                          />
                          {c.name}
                          {essential ? ' *' : ''}
                        </label>
                      );
                    })}
                </div>
              </div>
            </div>
          )}

          {/* 6x1 Current Schedule & 5x2 Conversion */}
          {(!pjNoFixedSchedule || contractType === 'CLT') && (
            <div className="space-y-4">
              <div>
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2.5">
                  Horário Atual na Escala 6x1
                </h4>
                <p className="text-[11px] text-slate-500 mb-2">
                  Dias úteis (segunda a sexta, e sábado se não houver horário específico)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Entrada
                    </label>
                    <input
                      type="time"
                      value={start6x1}
                      onChange={(e) => setStart6x1(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Início Almoço
                    </label>
                    <input
                      type="time"
                      value={lunchStart6x1}
                      onChange={(e) => setLunchStart6x1(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Fim Almoço
                    </label>
                    <input
                      type="time"
                      value={lunchEnd6x1}
                      onChange={(e) => setLunchEnd6x1(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Saída
                    </label>
                    <input
                      type="time"
                      value={end6x1}
                      onChange={(e) => setEnd6x1(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="mt-3 p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2.5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasSaturdayHours}
                      onChange={(e) => {
                        const enabled = e.target.checked;
                        setHasSaturdayHours(enabled);
                        if (enabled && !employee?.current6x1.saturday) {
                          setSatStart6x1(store.saturdayOpenTime ?? start6x1);
                          setSatEnd6x1(end6x1);
                          setSatHasLunch(false);
                        }
                      }}
                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                    />
                    <span className="text-[11px] font-semibold text-slate-800">
                      Horário diferente no sábado
                    </span>
                  </label>
                  {hasSaturdayHours && (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Entrada
                          </label>
                          <input
                            type="time"
                            value={satStart6x1}
                            onChange={(e) => setSatStart6x1(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-amber-200 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Saída
                          </label>
                          <input
                            type="time"
                            value={satEnd6x1}
                            onChange={(e) => setSatEnd6x1(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-amber-200 rounded-lg"
                          />
                        </div>
                      </div>

                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={!satHasLunch}
                          onChange={(e) => setSatHasLunch(!e.target.checked)}
                          className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                        />
                        <span className="text-[11px] font-medium text-slate-700">
                          Sem almoço no sábado
                        </span>
                      </label>

                      {satHasLunch && (
                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Início Almoço
                            </label>
                            <input
                              type="time"
                              value={satLunchStart6x1}
                              onChange={(e) =>
                                setSatLunchStart6x1(e.target.value)
                              }
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-amber-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Fim Almoço
                            </label>
                            <input
                              type="time"
                              value={satLunchEnd6x1}
                              onChange={(e) =>
                                setSatLunchEnd6x1(e.target.value)
                              }
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-amber-200 rounded-lg"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-700">
                      Regra de Folgas
                    </span>
                    {isFiveByTwoMode(scheduleMode) ? (
                      <span className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-blue-600 text-white">
                        Rotativa (semanal)
                      </span>
                    ) : (
                      <div className="inline-flex bg-white p-0.5 rounded-lg border border-slate-200">
                        <button
                          type="button"
                          onClick={() => setRestMode('rotativa')}
                          className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                            restMode === 'rotativa'
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Rotativa (semanal)
                        </button>
                        <button
                          type="button"
                          onClick={() => setRestMode('fixa')}
                          className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                            restMode === 'fixa'
                              ? 'bg-slate-800 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Fixa
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Carga semanal 6x1
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          max={60}
                          value={weeklyHoursPart}
                          onChange={(e) =>
                            setWeeklyHoursPart(Number(e.target.value))
                          }
                          className="w-full min-w-0 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                          aria-label="Horas semanais"
                        />
                        <span className="text-[11px] font-semibold text-slate-500">
                          h
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={59}
                          value={weeklyMinutesPart}
                          onChange={(e) =>
                            setWeeklyMinutesPart(
                              Math.min(59, Math.max(0, Number(e.target.value) || 0))
                            )
                          }
                          className="w-full min-w-0 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                          aria-label="Minutos semanais"
                        />
                        <span className="text-[11px] font-semibold text-slate-500">
                          min
                        </span>
                      </div>
                      <p className="mt-1 text-[10px] text-slate-400 font-mono">
                        {formatMinutesToDuration(
                          Math.max(0, Number(weeklyHoursPart) || 0) * 60 +
                            Math.min(
                              59,
                              Math.max(0, Number(weeklyMinutesPart) || 0)
                            )
                        )}
                      </p>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        {restMode === 'rotativa'
                          ? 'Folga inicial 6x1 (Sem. 1)'
                          : 'Folga fixa na 6x1'}
                      </label>
                      <select
                        value={restDay6x1}
                        onChange={(e) => setRestDay6x1(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        {WEEKDAY_NAMES.map((d, i) => (
                          <option key={i} value={i}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Folgas 5x2 (2 por semana)
                      </label>
                      <div className="space-y-1.5">
                        <div className="px-2.5 py-1.5 text-xs bg-slate-100 border border-slate-200 rounded-lg text-slate-700 font-medium">
                          1ª: Domingo (fixo · loja fechada)
                        </div>
                        <select
                          value={rest5x2Rotating}
                          onChange={(e) =>
                            setRest5x2Rotating(Number(e.target.value))
                          }
                          className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                        >
                          {WEEKDAY_NAMES.map((d, i) =>
                            i === 0 || i > restPoolEndsAt ? null : (
                              <option key={i} value={i}>
                                2ª: {d}
                                {restMode === 'rotativa' ? ' (início Sem. 1)' : ''}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500">
                    Exatamente 2 folgas por semana: domingo fixo
                    {restMode === 'rotativa'
                      ? ' + 1 dia (seg–sex) que rotaciona a cada semana (igual no 8h24 e no 9h).'
                      : ' + 1 dia fixo (seg–sex).'}
                    {isNineHourFiveByTwo(scheduleMode)
                      ? ' No modo 9h o sábado sempre trabalha 6h.'
                      : ''}
                  </p>
                </div>
              </div>

              {/* Automatic conversion preview */}
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-blue-900">
                  Prévia da conversão automática 6x1 <ArrowRight className="w-3.5 h-3.5 inline mx-1" /> 5x2 ({store.targetWeeklyHours5x2}h/sem):
                </span>
                <span className="font-mono font-bold text-blue-800 bg-white px-2.5 py-1 rounded-md border border-blue-200">
                  {previewParts?.full ??
                    `${preview5x2.start}–${preview5x2.end}`}
                </span>
              </div>
            </div>
          )}

          {employee && onChangeVacations && (
            <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/60 space-y-2">
              <div className="text-xs font-semibold text-amber-950">
                Férias (períodos)
              </div>
              <ul className="space-y-1">
                {empVacations.length === 0 && (
                  <li className="text-[11px] text-slate-500">Nenhum período.</li>
                )}
                {empVacations.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-2 text-[11px] text-slate-700"
                  >
                    <span>
                      {p.startDate} → {p.endDate} ({p.days}d)
                    </span>
                    <button
                      type="button"
                      className="text-rose-600 font-medium"
                      onClick={() =>
                        onChangeVacations(
                          vacationPeriods.map((x) =>
                            x.id === p.id
                              ? { ...x, status: 'cancelado' as const }
                              : x
                          )
                        )
                      }
                    >
                      Cancelar
                    </button>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2 items-end">
                <label className="text-[11px] text-slate-600">
                  Início
                  <input
                    type="date"
                    value={vacStart}
                    onChange={(e) => setVacStart(e.target.value)}
                    className="mt-0.5 block border border-slate-300 rounded-lg px-2 py-1 text-xs"
                  />
                </label>
                <label className="text-[11px] text-slate-600">
                  Fim
                  <input
                    type="date"
                    value={vacEnd}
                    onChange={(e) => setVacEnd(e.target.value)}
                    className="mt-0.5 block border border-slate-300 rounded-lg px-2 py-1 text-xs"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleAddVacation}
                  className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-amber-600 text-white"
                >
                  + Férias
                </button>
              </div>
              {vacError && (
                <p className="text-[11px] text-rose-700">{vacError}</p>
              )}
            </div>
          )}

          {/* Footer */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
            {employee && onDelete ? (
              <button
                type="button"
                onClick={() => onDelete(employee.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                Excluir
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs"
              >
                Salvar Funcionário
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
