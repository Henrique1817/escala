import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Pencil,
  Sparkles,
  UserCheck,
  UserMinus,
} from 'lucide-react';
import {
  Cargo,
  DayAnalysis,
  Employee,
  ScheduleMode,
  Setor,
  StoreConfig,
  VacationPeriod,
} from '../types/schedule';
import {
  MONTH_NAMES,
  WEEKDAY_NAMES,
  formatMinutesToColonDuration,
  formatMinutesToDuration,
  getDayOfWeek,
  getScheduleStartDay,
} from '../utils/time';
import { CoverageChart } from './CoverageChart';
import { CustomSelect } from './CustomSelect';
import { PdfExportModal } from './PdfExportModal';
import { personColor } from '../utils/personColors';
import { QuickPjCoverRequest } from './QuickPjCoverModal';

interface CalendarBoardProps {
  year: number;
  monthIndex: number;
  dayAnalyses: DayAnalysis[];
  selectedDay: number;
  onSelectDay: (day: number) => void;
  store: StoreConfig;
  cargos: Cargo[];
  setores: Setor[];
  employees: Employee[];
  vacationPeriods: VacationPeriod[];
  selectedSetorId: string;
  selectedEmployeeId: string;
  onSelectEmployee: (empId: string) => void;
  mode: ScheduleMode;
  onEditEmployee: (emp: Employee) => void;
  onToggleDayOff: (empId: string, day: number) => void;
  onAssignPjShift: (emp: Employee, day: number) => void;
  onQuickCoverPj: (req: QuickPjCoverRequest) => void;
}

const WEEK_HEADERS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function isoDay(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatBr(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

function formatShort(isoDate: string): string {
  const [, m, d] = isoDate.split('-');
  return `${d}/${m}`;
}

function vacationOnDay(
  periods: VacationPeriod[],
  employeeId: string,
  isoDate: string
): VacationPeriod | undefined {
  return periods.find(
    (p) =>
      p.employeeId === employeeId &&
      p.status !== 'cancelado' &&
      p.startDate <= isoDate &&
      isoDate <= p.endDate
  );
}

function vacationDetail(period: VacationPeriod | undefined): string {
  if (!period) return 'Férias';
  return `Férias · ${formatBr(period.startDate)} a ${formatBr(period.endDate)} · ${period.days} dias`;
}

export const CalendarBoard: React.FC<CalendarBoardProps> = ({
  year,
  monthIndex,
  dayAnalyses,
  selectedDay,
  onSelectDay,
  store,
  cargos,
  setores,
  employees,
  vacationPeriods,
  selectedSetorId,
  selectedEmployeeId,
  onSelectEmployee,
  mode,
  onEditEmployee,
  onToggleDayOff,
  onAssignPjShift,
  onQuickCoverPj,
}) => {
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const scheduleStartDay = getScheduleStartDay(year, monthIndex);
  const firstDayOffset = getDayOfWeek(year, monthIndex, scheduleStartDay);
  const selectedAnalysis =
    dayAnalyses.find((da) => da.day === selectedDay) ?? dayAnalyses[0];
  const firstScheduleDay = dayAnalyses[0]?.day ?? scheduleStartDay;
  const lastScheduleDay =
    dayAnalyses[dayAnalyses.length - 1]?.day ?? scheduleStartDay;

  const focusedEmployee =
    selectedEmployeeId !== 'all'
      ? employees.find((e) => e.id === selectedEmployeeId) ?? null
      : null;

  // Compute monthly stats for focused employee
  const focusedStats = focusedEmployee
    ? dayAnalyses.reduce(
      (acc, da) => {
        const s = da.schedules.find(
          (item) => item.employee.id === focusedEmployee.id
        );
        if (!s) return acc;
        if (s.isOff || da.dayOfWeek === 0) {
          acc.offDays += 1;
        } else if (s.shift) {
          acc.workDays += 1;
          acc.workedMinutes += s.workedMinutes;
        }
        return acc;
      },
      { workDays: 0, offDays: 0, workedMinutes: 0 }
    )
    : null;

  const visibleCargos =
    selectedSetorId === 'all'
      ? cargos
      : cargos.filter((c) => c.setorId === selectedSetorId);

  const rosterIds = employees.map((e) => e.id);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Left: 7-Column Modern Monthly Calendar */}
      <div className="xl:col-span-8 bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {focusedEmployee
                ? `Escala de ${focusedEmployee.name} — ${MONTH_NAMES[monthIndex]} ${year}`
                : `Calendário da Escala — ${MONTH_NAMES[monthIndex]} ${year}`}
            </h2>
            <p className="text-[11px] text-slate-500">
              {focusedEmployee && focusedStats
                ? `${focusedStats.workDays} dias de trabalho · ${focusedStats.offDays} folgas · ${formatMinutesToColonDuration(focusedStats.workedMinutes)} no mês`
                : 'Clique em qualquer dia para inspecionar turnos, cobertura e ajustar folgas.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <CustomSelect
              value={selectedEmployeeId}
              onChange={onSelectEmployee}
              align="right"
              options={[
                {
                  value: 'all',
                  label: `Todos os funcionários (${employees.length})`,
                },
                ...employees.map((emp) => ({
                  value: emp.id,
                  label: emp.name,
                  badge: emp.contractType,
                })),
              ]}
            />

            <button
              type="button"
              onClick={() => setPdfModalOpen(true)}
              disabled={employees.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-40 transition-colors"
              title="Personalizar e baixar a matriz em PDF"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Baixar PDF</span>
            </button>

            {!focusedEmployee && (
              <div className="hidden sm:flex items-center gap-3 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  OK
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  Abaixo mín.
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  Alerta
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
          {WEEK_HEADERS.map((w, idx) => (
            <div
              key={w}
              className={`py-2 text-center text-[11px] font-semibold uppercase tracking-wider ${idx === 0 || idx === 6 ? 'text-blue-600' : 'text-slate-500'
                }`}
            >
              {w}
            </div>
          ))}
        </div>

        {/* Calendar Grid Cells */}
        <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
          {/* Leading empty cells */}
          {Array.from({ length: firstDayOffset }).map((_, i) => (
            <div
              key={`empty-${i}`}
              className="min-h-[118px] bg-slate-50/50"
            />
          ))}

          {dayAnalyses.map((da) => {
            const isSelected = da.day === selectedDay;
            const filteredSchedules = da.schedules.filter((s) =>
              selectedSetorId === 'all'
                ? true
                : s.setor.id === selectedSetorId
            );
            const working = filteredSchedules.filter(
              (s) => !s.isOff && (!s.isPjFlexible || s.shift !== null)
            );
            const pjFlex = filteredSchedules.filter(
              (s) => !s.isOff && s.isPjFlexible && s.shift === null
            );
            const onVacation = filteredSchedules.filter(
              (s) => s.absenceReason === 'ferias'
            );
            const offCount = filteredSchedules.filter((s) => s.isOff).length;
            const dayIso = isoDay(year, monthIndex, da.day);

            const hasCritical = da.alertCount > 0;
            const hasWarn = !hasCritical && da.belowMinIntervals.length > 0;

            return (
              <div
                key={da.day}
                onClick={() => onSelectDay(da.day)}
                className={`min-h-[118px] p-2 flex flex-col justify-between cursor-pointer transition-all relative ${isSelected
                    ? 'bg-blue-50/60 ring-2 ring-inset ring-blue-600 z-10'
                    : 'hover:bg-slate-50 bg-white'
                  }`}
              >
                {/* Cell Header */}
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <div className="flex items-center gap-1">
                    <span
                      className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-bold ${isSelected
                          ? 'bg-blue-600 text-white'
                          : da.dayOfWeek === 0 || da.dayOfWeek === 6
                            ? 'text-blue-700 bg-blue-50'
                            : 'text-slate-800'
                        }`}
                    >
                      {da.day}
                    </span>
                    {da.isHoliday && (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-sky-100 text-sky-700">
                        FER
                      </span>
                    )}
                  </div>

                  {hasCritical ? (
                    <span
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-rose-100 text-rose-700"
                      title="Lacuna em cargo obrigatório"
                    >
                      <AlertTriangle className="w-2.5 h-2.5" />
                      {da.alertCount}
                    </span>
                  ) : hasWarn ? (
                    <span
                      className="w-2 h-2 rounded-full bg-amber-500"
                      title="Abaixo do mínimo de pessoas"
                    />
                  ) : (
                    <span
                      className="w-2 h-2 rounded-full bg-emerald-500"
                      title="Cobertura OK"
                    />
                  )}
                </div>

                {/* Shift Pills (individual mode vs all employees mode) */}
                {focusedEmployee ? (
                  (() => {
                    const empSched = da.schedules.find(
                      (s) => s.employee.id === focusedEmployee.id
                    );
                    if (!empSched) return null;
                    if (empSched.isOff) {
                      const period =
                        empSched.absenceReason === 'ferias'
                          ? vacationOnDay(
                              vacationPeriods,
                              focusedEmployee.id,
                              dayIso
                            )
                          : undefined;
                      const color =
                        empSched.absenceReason === 'ferias'
                          ? personColor(focusedEmployee.id, rosterIds)
                          : null;
                      return (
                        <div className="flex-1 flex flex-col justify-center items-center gap-1 py-2">
                          <span
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                              color ? '' : 'bg-slate-100 text-slate-500'
                            }`}
                            style={
                              color
                                ? {
                                    backgroundColor: color.soft,
                                    color: color.fg,
                                    boxShadow: `inset 0 0 0 1px ${color.border}`,
                                  }
                                : undefined
                            }
                          >
                            {empSched.absenceReason === 'ferias'
                              ? 'Férias'
                              : 'Folga'}
                          </span>
                          {period && color && (
                            <span
                              className="px-1 text-center text-[9px] font-medium leading-snug"
                              style={{ color: color.fg }}
                            >
                              {formatBr(period.startDate)} a{' '}
                              {formatBr(period.endDate)}
                              <br />
                              {period.days} dias
                            </span>
                          )}
                        </div>
                      );
                    }
                    if (empSched.isPjFlexible && !empSched.shift) {
                      return (
                        <div className="flex-1 flex flex-col justify-center items-center py-2">
                          <span className="px-2 py-1 rounded-md text-[10px] font-semibold bg-purple-50 text-purple-700 border border-purple-200 text-center">
                            PJ Flexível
                          </span>
                        </div>
                      );
                    }
                    if (empSched.shift) {
                      const satPlantao =
                        da.dayOfWeek === 6 &&
                        (store.saturdayRotationEmployeeIds?.length ?? 0) > 0;
                      return (
                        <div className="flex-1 flex flex-col justify-center gap-1 py-1">
                          <div
                            className="px-2 py-1 rounded-md border text-[10px] font-bold text-slate-800 text-center"
                            style={{
                              backgroundColor: satPlantao
                                ? '#dbeafe'
                                : `${empSched.cargo.color}33`,
                              borderColor: satPlantao
                                ? '#2563eb'
                                : empSched.cargo.color,
                            }}
                          >
                            {satPlantao
                              ? 'Plantão'
                              : `${empSched.shift.start}–${empSched.shift.end}`}
                          </div>
                          {!satPlantao &&
                            empSched.shift.lunchStart &&
                            empSched.shift.lunchEnd && (
                              <div className="text-[9px] text-slate-400 text-center">
                                Almoço {empSched.shift.lunchStart}–
                                {empSched.shift.lunchEnd}
                              </div>
                            )}
                          {!satPlantao && (
                            <div className="text-[10px] font-semibold text-slate-600 text-center">
                              {formatMinutesToDuration(empSched.workedMinutes)}
                              {empSched.isOvertime && (
                                <span className="ml-1 text-amber-600">HE</span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    }
                    return null;
                  })()
                ) : (
                  <>
                    <div className="space-y-1 flex-1">
                      {working.slice(0, 3).map((s) => (
                        <div
                          key={s.employee.id}
                          className="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-slate-100/80 text-slate-700 truncate"
                        >
                          <span className="flex items-center gap-1 truncate">
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: s.cargo.color }}
                            />
                            <span className="truncate">
                              {s.employee.name.split(' ')[0]}
                            </span>
                          </span>
                          <span className="text-[9px] font-mono text-slate-500 shrink-0">
                            {s.shift?.start}
                          </span>
                        </div>
                      ))}
                      {working.length > 3 && (
                        <div className="text-[10px] font-semibold text-blue-600 pl-1">
                          +{working.length - 3} no turno
                        </div>
                      )}
                      {pjFlex.length > 0 && (
                        <div className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 truncate">
                          {pjFlex.length} PJ flexível
                        </div>
                      )}
                      {onVacation.map((s) => {
                        const period = vacationOnDay(
                          vacationPeriods,
                          s.employee.id,
                          dayIso
                        );
                        const color = personColor(s.employee.id, rosterIds);
                        return (
                          <div
                            key={`ferias-${s.employee.id}`}
                            className="px-1.5 py-0.5 rounded-md text-[10px] font-medium leading-snug"
                            style={{
                              backgroundColor: color.soft,
                              color: color.fg,
                              boxShadow: `inset 3px 0 0 ${color.border}`,
                            }}
                            title={`${s.employee.name} · ${vacationDetail(period)}`}
                          >
                            <div>
                              {s.employee.name.split(' ')[0]} · Férias
                              {period ? ` · ${period.days} dias` : ''}
                            </div>
                            {period && (
                              <div className="text-[9px] font-normal">
                                {formatShort(period.startDate)} a{' '}
                                {formatShort(period.endDate)}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Cell Footer */}
                    <div className="mt-1.5 pt-1 border-t border-slate-100 flex items-center justify-between text-[9px] text-slate-400 font-medium">
                      <span>{working.length} trab.</span>
                      <span>
                        {onVacation.length > 0
                          ? `${onVacation.length} férias`
                          : `${offCount} folga`}
                      </span>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Sticky Day Inspector */}
      {selectedAnalysis && (
        <aside className="xl:col-span-4 space-y-4 xl:sticky xl:top-20">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 space-y-4">
            {/* Day Header */}
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">
                  Inspetor do Dia ·{' '}
                  {mode === '5x2_9h'
                    ? '5X2 · 9h'
                    : mode === '5x2'
                      ? '5X2 · 8h24'
                      : '6X1'}
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  {WEEKDAY_NAMES[selectedAnalysis.dayOfWeek]},{' '}
                  {selectedAnalysis.day} de{' '}
                  {MONTH_NAMES[monthIndex].toLowerCase()}
                </h3>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() =>
                    onSelectDay(
                      selectedDay > firstScheduleDay
                        ? selectedDay - 1
                        : lastScheduleDay
                    )
                  }
                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() =>
                    onSelectDay(
                      selectedDay < lastScheduleDay
                        ? selectedDay + 1
                        : firstScheduleDay
                    )
                  }
                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Alerts */}
            <div className="space-y-1.5">
              {selectedAnalysis.criticalGaps.length === 0 &&
                selectedAnalysis.belowMinIntervals.length === 0 ? (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Cobertura completa durante toda a operação!</span>
                </div>
              ) : (
                <>
                  {selectedAnalysis.criticalGaps.map((cg) => {
                    const cargoObj = cargos.find(
                      (c) => c.name === cg.cargoName
                    );
                    const firstStart = cg.intervals[0]?.startMin ?? 8 * 60;
                    const lastEnd =
                      cg.intervals[cg.intervals.length - 1]?.endMin ?? 21 * 60;
                    return (
                      <div
                        key={cg.cargoName}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-800"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                          <span>
                            Sem {cg.cargoName.toLowerCase()}:{' '}
                            {cg.intervals.map((i) => i.label).join(' · ')}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onQuickCoverPj({
                              day: selectedAnalysis.day,
                              cargoId: cargoObj?.id,
                              startMin: firstStart,
                              endMin: lastEnd,
                              reason: `Sem ${cg.cargoName.toLowerCase()}: ${cg.intervals
                                .map((i) => i.label)
                                .join(' · ')}`,
                            })
                          }
                          className="shrink-0 px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-semibold transition-colors"
                        >
                          + Cobrir com PJ
                        </button>
                      </div>
                    );
                  })}
                  {selectedAnalysis.belowMinIntervals.length > 0 && (() => {
                    const firstStart =
                      selectedAnalysis.belowMinIntervals[0]?.startMin ?? 8 * 60;
                    const lastEnd =
                      selectedAnalysis.belowMinIntervals[
                        selectedAnalysis.belowMinIntervals.length - 1
                      ]?.endMin ?? 21 * 60;
                    return (
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
                        <div className="flex items-start gap-2 min-w-0">
                          <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            Abaixo do mínimo ({store.minPeople}):{' '}
                            {selectedAnalysis.belowMinIntervals
                              .map((i) => i.label)
                              .join(' · ')}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onQuickCoverPj({
                              day: selectedAnalysis.day,
                              startMin: firstStart,
                              endMin: lastEnd,
                              reason: `Abaixo do mínimo (${store.minPeople}): ${selectedAnalysis.belowMinIntervals
                                .map((i) => i.label)
                                .join(' · ')}`,
                            })
                          }
                          className="shrink-0 px-2 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-semibold transition-colors"
                        >
                          + Cobrir com PJ
                        </button>
                      </div>
                    );
                  })()}
                </>
              )}
            </div>

            {/* Compact Coverage Chart */}
            <div className="pt-1">
              <CoverageChart
                analysis={selectedAnalysis}
                store={store}
                compact
              />
            </div>

            {/* Day Shifts by Cargo */}
            <div className="space-y-3 max-h-[420px] overflow-y-auto thin-scrollbar pr-1">
              {visibleCargos.map((cargo) => {
                const rows = selectedAnalysis.schedules.filter(
                  (s) => s.cargo.id === cargo.id
                );
                if (rows.length === 0) return null;

                return (
                  <div key={cargo.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <span className="flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: cargo.color }}
                        />
                        {cargo.name}
                      </span>
                      <span>
                        {
                          rows.filter(
                            (r) =>
                              !r.isOff && (!r.isPjFlexible || r.shift !== null)
                          ).length
                        }
                        /{rows.length}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {rows.map((row) => {
                        const emp = row.employee;
                        const isPJ = emp.contractType === 'PJ';

                        return (
                          <div
                            key={emp.id}
                            className={`p-2.5 rounded-xl border transition-colors flex items-center justify-between gap-2 ${row.isOff
                                ? 'bg-slate-50/70 border-slate-200/70'
                                : 'bg-white border-slate-200'
                              }`}
                            style={
                              row.absenceReason === 'ferias'
                                ? {
                                    backgroundColor: personColor(emp.id, rosterIds).soft,
                                    borderColor: personColor(emp.id, rosterIds).border,
                                  }
                                : undefined
                            }
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`text-xs font-semibold truncate ${
                                    row.absenceReason === 'ferias'
                                      ? ''
                                      : row.isOff
                                        ? 'text-slate-400'
                                        : 'text-slate-900'
                                  }`}
                                  style={
                                    row.absenceReason === 'ferias'
                                      ? { color: personColor(emp.id, rosterIds).fg }
                                      : undefined
                                  }
                                >
                                  {emp.name}
                                </span>
                                {isPJ && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700">
                                    PJ
                                  </span>
                                )}
                                {row.isOvertime && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                                    HE
                                  </span>
                                )}
                              </div>

                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {row.isPjFlexible && !row.shift ? (
                                  <span className="text-purple-600 flex items-center gap-1">
                                    <Sparkles className="w-3 h-3" />
                                    Sem horário fixo
                                  </span>
                                ) : row.isOff ? (
                                  <span
                                    style={
                                      row.absenceReason === 'ferias'
                                        ? { color: personColor(emp.id, rosterIds).fg }
                                        : undefined
                                    }
                                  >
                                    {row.absenceReason === 'ferias'
                                      ? vacationDetail(
                                          vacationOnDay(
                                            vacationPeriods,
                                            emp.id,
                                            isoDay(
                                              year,
                                              monthIndex,
                                              selectedAnalysis.day
                                            )
                                          )
                                        )
                                      : row.absenceReason === 'atestado'
                                        ? 'Atestado'
                                        : 'Folga programada'}
                                  </span>
                                ) : row.shift ? (
                                  <span className="font-mono text-[11px]">
                                    {selectedAnalysis.dayOfWeek === 6 &&
                                    (store.saturdayRotationEmployeeIds
                                      ?.length ?? 0) > 0
                                      ? 'Plantão'
                                      : `${row.shift.start}–${row.shift.end} · ${formatMinutesToDuration(row.workedMinutes)}`}
                                  </span>
                                ) : null}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {row.isPjFlexible && !row.shift ? (
                                <button
                                  onClick={() =>
                                    onAssignPjShift(emp, selectedAnalysis.day)
                                  }
                                  className="px-2 py-1 rounded-lg text-[10px] font-semibold bg-purple-600 hover:bg-purple-700 text-white"
                                >
                                  + Turno
                                </button>
                              ) : (
                                !emp.isSimulatedHire && (
                                  <button
                                    onClick={() =>
                                      onToggleDayOff(
                                        emp.id,
                                        selectedAnalysis.day
                                      )
                                    }
                                    className={`p-1.5 rounded-lg border text-[10px] font-semibold transition-colors ${row.isOff
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                      }`}
                                    title={
                                      row.isOff
                                        ? 'Escalar neste dia'
                                        : 'Dar folga neste dia'
                                    }
                                  >
                                    {row.isOff ? (
                                      <UserCheck className="w-3.5 h-3.5" />
                                    ) : (
                                      <UserMinus className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )
                              )}

                              {!emp.isSimulatedHire && (
                                <button
                                  onClick={() => onEditEmployee(emp)}
                                  className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50"
                                  title="Editar colaborador"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      )}

      {pdfModalOpen && (
        <PdfExportModal
          year={year}
          monthIndex={monthIndex}
          mode={mode}
          store={store}
          employees={employees}
          cargos={cargos}
          setores={setores}
          dayAnalyses={dayAnalyses}
          onClose={() => setPdfModalOpen(false)}
        />
      )}
    </div>
  );
};
