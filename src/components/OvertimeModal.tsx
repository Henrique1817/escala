import React from 'react';
import { X, Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  Cargo,
  DayAnalysis,
  Employee,
  StoreConfig,
} from '../types/schedule';
import { formatCurrencyBRL } from '../utils/time';

interface OvertimeModalProps {
  store: StoreConfig;
  employees: Employee[];
  cargos: Cargo[];
  dayAnalyses: DayAnalysis[];
  onUpdateStore: (store: StoreConfig) => void;
  onToggleAllowOvertime: (empId: string) => void;
  onClose: () => void;
}

export const OvertimeModal: React.FC<OvertimeModalProps> = ({
  store,
  employees,
  cargos,
  dayAnalyses,
  onUpdateStore,
  onToggleAllowOvertime,
  onClose,
}) => {
  const baseDailyMin = Math.round((store.targetWeeklyHours5x2 * 60) / 5);
  const weekdayPct = Math.round((store.overtimeHourlyMultiplier - 1) * 100);
  const sundayMult = store.overtimeSundayMultiplier ?? 2.0;
  const sundayPct = Math.round((sundayMult - 1) * 100);
  const maxPerDay = store.maxOvertimeHoursPerDay ?? 2;

  const employeeStats = employees.map((emp) => {
    const cargo = cargos.find((c) => c.id === emp.cargoId);
    const hourlyBase = emp.salary > 0 ? emp.salary / 220 : 0;
    let weekdayExtraMin = 0;
    let sundayExtraMin = 0;
    let overtimeDays = 0;

    dayAnalyses.forEach((da) => {
      const sched = da.schedules.find((s) => s.employee.id === emp.id);
      if (sched?.isOvertime) {
        overtimeDays++;
        const extra = Math.max(60, sched.workedMinutes - baseDailyMin);
        if (da.dayOfWeek === 0 || da.isHoliday) {
          sundayExtraMin += extra;
        } else {
          weekdayExtraMin += extra;
        }
      }
    });

    const weekdayHours = Math.round((weekdayExtraMin / 60) * 10) / 10;
    const sundayHours = Math.round((sundayExtraMin / 60) * 10) / 10;
    const totalHours = Math.round((weekdayHours + sundayHours) * 10) / 10;
    const totalCost = Math.round(
      weekdayHours * hourlyBase * store.overtimeHourlyMultiplier +
        sundayHours * hourlyBase * sundayMult
    );

    const canDo =
      emp.allowOvertime !== undefined
        ? emp.allowOvertime
        : emp.contractType === 'CLT';

    return {
      emp,
      cargo,
      hourlyBase,
      overtimeDays,
      weekdayHours,
      sundayHours,
      totalHours,
      totalCost,
      canDo,
      exceedsCltLimit: totalHours > 44,
    };
  });

  const totalMonthHours =
    Math.round(
      employeeStats.reduce((sum, s) => sum + s.totalHours, 0) * 10
    ) / 10;
  const totalMonthCost = employeeStats.reduce((sum, s) => sum + s.totalCost, 0);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-600" />
              Simulador Detalhado de Hora Extra (5x2)
            </h3>
            <p className="text-xs text-slate-500">
              Configure adicionais, limites diários e veja o impacto por colaborador.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Rules & KPIs */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Adicional Dias Úteis (%)
              </label>
              <select
                value={weekdayPct}
                onChange={(e) =>
                  onUpdateStore({
                    ...store,
                    overtimeHourlyMultiplier: 1 + Number(e.target.value) / 100,
                  })
                }
                className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
              >
                <option value={50}>+50% (Padrão CLT)</option>
                <option value={60}>+60%</option>
                <option value={75}>+75%</option>
                <option value={100}>+100%</option>
              </select>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Domingos / Feriados (%)
              </label>
              <select
                value={sundayPct}
                onChange={(e) =>
                  onUpdateStore({
                    ...store,
                    overtimeSundayMultiplier: 1 + Number(e.target.value) / 100,
                  })
                }
                className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
              >
                <option value={100}>+100% (Dobro)</option>
                <option value={120}>+120%</option>
                <option value={50}>+50%</option>
              </select>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Limite Máximo / Dia
              </label>
              <select
                value={maxPerDay}
                onChange={(e) =>
                  onUpdateStore({
                    ...store,
                    maxOvertimeHoursPerDay: Number(e.target.value),
                  })
                }
                className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
              >
                <option value={1}>1h por dia</option>
                <option value={2}>2h por dia (Limite CLT)</option>
                <option value={3}>3h por dia</option>
              </select>
            </div>

            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex flex-col justify-center">
              <div className="text-[11px] font-semibold text-blue-700">
                Total Estimado no Mês
              </div>
              <div className="text-lg font-bold text-slate-900">
                {totalMonthHours}h · {formatCurrencyBRL(totalMonthCost)}
              </div>
            </div>
          </div>

          {/* Per-Employee Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-2.5">Colaborador</th>
                  <th className="px-3 py-2.5">Valor Hora Base</th>
                  <th className="px-3 py-2.5 text-center">Habilitado HE</th>
                  <th className="px-3 py-2.5 text-center">Dias c/ HE</th>
                  <th className="px-3 py-2.5 text-right">Horas Extras</th>
                  <th className="px-4 py-2.5 text-right">Custo Extra/Mês</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employeeStats.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-slate-400"
                    >
                      Nenhum funcionário cadastrado para simular horas extras.
                    </td>
                  </tr>
                ) : (
                  employeeStats.map((st) => (
                    <tr key={st.emp.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">
                          {st.emp.name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {st.cargo?.name ?? 'Sem cargo'} · {st.emp.contractType}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 font-mono text-slate-700">
                        {formatCurrencyBRL(st.hourlyBase)}/h
                      </td>

                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={st.canDo}
                          onChange={() => onToggleAllowOvertime(st.emp.id)}
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                      </td>

                      <td className="px-3 py-2.5 text-center text-slate-700 font-medium">
                        {st.overtimeDays}d
                      </td>

                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                          {st.exceedsCltLimit ? (
                            <span title="Acima de 44h extras/mês">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                            </span>
                          ) : st.totalHours > 0 ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                          ) : null}
                          <span>{st.totalHours}h</span>
                        </div>
                      </td>

                      <td className="px-4 py-2.5 text-right font-bold text-slate-900">
                        {formatCurrencyBRL(st.totalCost)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
