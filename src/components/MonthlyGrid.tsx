import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import {
  Cargo,
  DayAnalysis,
  ScheduleMode,
  ScenarioType,
  StoreConfig,
} from '../types/schedule';
import { formatMinutesToColonDuration } from '../utils/time';
import {
  getEffectiveEmployees,
  workedMinutesForTotals,
} from '../engine/scheduleEngine';

interface MonthlyGridProps {
  dayAnalyses: DayAnalysis[];
  cargos: Cargo[];
  selectedSetorId: string;
  selectedDay: number;
  mode: ScheduleMode;
  scenario: ScenarioType;
  store: StoreConfig;
  onSelectDay: (day: number) => void;
  onToggleDayOff: (empId: string, day: number) => void;
}

export const MonthlyGrid: React.FC<MonthlyGridProps> = ({
  dayAnalyses,
  cargos,
  selectedSetorId,
  selectedDay,
  mode,
  scenario,
  store,
  onSelectDay,
  onToggleDayOff,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  const visibleCargos =
    selectedSetorId === 'all'
      ? cargos
      : cargos.filter((c) => c.setorId === selectedSetorId);

  const baseEmployees = dayAnalyses[0]?.schedules.map((s) => s.employee) ?? [];
  const effectiveEmployees = getEffectiveEmployees(
    baseEmployees,
    cargos,
    mode,
    scenario
  );

  // Target available monthly hours (approx 4.33 weeks)
  const targetWeekly = mode === '6x1' ? 44 : store.targetWeeklyHours5x2;
  const availableMonthlyMin = Math.round((targetWeekly / 7) * dayAnalyses.length * 60);

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <button
        onClick={() => setCollapsed((v) => !v)}
        className="w-full px-4 py-3 flex items-center gap-2 text-left hover:bg-slate-50 transition-colors border-b border-slate-100"
      >
        {collapsed ? (
          <ChevronRight className="w-4 h-4 text-slate-500" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-500" />
        )}
        <span className="text-sm font-bold text-slate-900">Escala do mês</span>
        <span className="text-xs text-slate-400 font-normal">
          (clique em um dia para alternar Folga / Turno)
        </span>
      </button>

      {!collapsed && (
        <div className="overflow-x-auto thin-scrollbar">
          <table className="w-full border-collapse text-xs min-w-[960px]">
            <tbody>
              {visibleCargos.map((cargo) => {
                const emps = effectiveEmployees.filter(
                  (e) => e.cargoId === cargo.id
                );
                if (emps.length === 0) return null;

                return (
                  <React.Fragment key={cargo.id}>
                    {/* Cargo group row */}
                    <tr className="bg-slate-50/70 border-b border-slate-100">
                      <td
                        colSpan={dayAnalyses.length + 2}
                        className="px-4 py-2 font-bold text-slate-800"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="w-1 h-3.5 rounded-full"
                            style={{ backgroundColor: cargo.color }}
                          />
                          <span>{cargo.name}</span>
                          <span className="text-slate-400 font-medium">
                            {emps.length}
                          </span>
                        </div>
                      </td>
                    </tr>

                    {/* Employee rows */}
                    {emps.map((emp) => {
                      let totalWorkedMin = 0;
                      const isPjFlex =
                        emp.contractType === 'PJ' && emp.pjNoFixedSchedule;

                      return (
                        <tr
                          key={emp.id}
                          className="border-b border-slate-100 hover:bg-slate-50/60"
                        >
                          <td className="px-4 py-1.5 w-48 shrink-0 sticky left-0 bg-white z-10 border-r border-slate-100">
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-slate-800 truncate max-w-[115px]">
                                {emp.name}
                              </span>
                              <span
                                className={`text-[9px] px-1 py-0.5 rounded font-semibold ${
                                  emp.contractType === 'PJ'
                                    ? 'bg-purple-50 text-purple-700'
                                    : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                {emp.contractType === 'PJ' ? 'PJ' : mode}
                              </span>
                            </div>
                          </td>

                          {dayAnalyses.map((da) => {
                            const sched = da.schedules.find(
                              (s) => s.employee.id === emp.id
                            );
                            totalWorkedMin += workedMinutesForTotals(
                              da.dayOfWeek,
                              da.day,
                              store,
                              sched
                            );
                            const isSel = da.day === selectedDay;

                            return (
                              <td
                                key={da.day}
                                onClick={() => {
                                  onSelectDay(da.day);
                                  if (!emp.isSimulatedHire) {
                                    onToggleDayOff(emp.id, da.day);
                                  }
                                }}
                                className={`text-center py-1.5 px-0.5 cursor-pointer select-none transition-colors ${
                                  isSel
                                    ? 'bg-blue-50/90 font-bold'
                                    : 'hover:bg-slate-100'
                                }`}
                              >
                                <span
                                  className={`inline-block min-w-[20px] py-0.5 rounded text-[11px] ${
                                    sched?.absenceReason === 'ferias'
                                      ? 'text-amber-800 font-bold bg-amber-100'
                                      : sched?.isOff
                                      ? 'text-slate-400'
                                      : sched?.isPjFlexible && !sched.shift
                                      ? 'text-purple-600 font-semibold'
                                      : sched?.isOvertime
                                      ? 'text-amber-700 font-bold bg-amber-50'
                                      : 'text-slate-800 font-semibold'
                                  }`}
                                  title={
                                    sched?.absenceReason === 'ferias'
                                      ? 'Férias'
                                      : undefined
                                  }
                                >
                                  {sched?.absenceReason === 'ferias'
                                    ? 'Férias'
                                    : (sched?.shiftLabel ?? '-')}
                                </span>
                              </td>
                            );
                          })}

                          <td className="px-3 py-1.5 text-right whitespace-nowrap font-mono text-[11px] text-slate-600 border-l border-slate-100">
                            {isPjFlex ? (
                              <span className="text-purple-700 font-sans font-medium">
                                Flexível (PJ)
                              </span>
                            ) : (
                              <>
                                <strong className="text-slate-900">
                                  {formatMinutesToColonDuration(totalWorkedMin)}
                                </strong>{' '}
                                <span className="text-slate-400">
                                  / {formatMinutesToColonDuration(availableMonthlyMin)}
                                </span>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                );
              })}

              {/* Summary Footer Rows */}
              {visibleCargos.map((cargo) => (
                <tr
                  key={`sum-${cargo.id}`}
                  className="border-t border-slate-200 bg-slate-50/40"
                >
                  <td className="px-4 py-1.5 text-xs font-medium text-slate-600 sticky left-0 bg-slate-50 z-10 border-r border-slate-100">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-1 h-3 rounded-full"
                        style={{ backgroundColor: cargo.color }}
                      />
                      <span className="truncate">
                        {cargo.name} trabalhando
                      </span>
                    </div>
                  </td>

                  {dayAnalyses.map((da) => {
                    const count = da.schedules.filter(
                      (s) =>
                        s.cargo.id === cargo.id &&
                        !s.isOff &&
                        (!s.isPjFlexible || s.shift !== null)
                    ).length;

                    const isCriticalLow =
                      cargo.requiredWhileOpen && count <= 1;
                    const isWarn = !isCriticalLow && count < cargo.minPerHour;

                    return (
                      <td
                        key={da.day}
                        onClick={() => onSelectDay(da.day)}
                        className={`text-center py-1 px-0.5 cursor-pointer ${
                          da.day === selectedDay ? 'bg-blue-50/60' : ''
                        }`}
                      >
                        <span
                          className={`inline-block min-w-[20px] px-1 py-0.5 rounded text-[11px] font-bold ${
                            isCriticalLow
                              ? 'bg-red-600 text-white'
                              : isWarn
                              ? 'text-amber-700 underline decoration-amber-500 decoration-2'
                              : 'text-slate-700'
                          }`}
                        >
                          {count}
                        </span>
                      </td>
                    );
                  })}

                  <td className="px-3 py-1.5 border-l border-slate-100" />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
