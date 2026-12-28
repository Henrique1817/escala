import React, { useMemo, useState } from 'react';
import {
  Download,
  AlertTriangle,
  CheckCircle2,
  TrendingDown,
  TrendingUp,
  Scale,
  Clock,
  Building2,
  ShieldAlert,
} from 'lucide-react';
import {
  Cargo,
  DayAnalysis,
  Employee,
  ScenarioCostSummary,
  ScenarioType,
  ScheduleMode,
  Setor,
  StoreConfig,
} from '../types/schedule';
import {
  analyzeDay,
  calculateEmployeeMonthlyCost,
} from '../engine/scheduleEngine';
import {
  MONTH_NAMES,
  formatCurrencyBRL,
  parseTimeToMinutes,
} from '../utils/time';
import { PdfExportModal } from './PdfExportModal';

interface AnalyticsViewProps {
  year: number;
  monthIndex: number;
  store: StoreConfig;
  setores: Setor[];
  cargos: Cargo[];
  employees: Employee[];
  dayAnalyses: DayAnalysis[];
  mode: ScheduleMode;
  activeScenario: ScenarioType;
  summaries: ScenarioCostSummary[];
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  year,
  monthIndex,
  store,
  setores,
  cargos,
  employees,
  dayAnalyses,
  mode,
  summaries,
}) => {
  const [pdfModalOpen, setPdfModalOpen] = useState(false);

  // Comparação direta 6x1 vs 5x2 em horas produtivas
  const hoursComparison = useMemo(() => {
    let min6x1 = 0;
    let min5x2 = 0;

    dayAnalyses.forEach((da) => {
      const a6 = analyzeDay({
        year,
        monthIndex,
        day: da.day,
        store,
        setores,
        cargos,
        employees,
        mode: '6x1',
        scenario: 'menos_horario',
        overrides: {},
      });
      if (da.dayOfWeek === 0) return; // domingo fechado — não conta horas
      a6.schedules.forEach((s) => {
        if (!s.isOff && s.shift) min6x1 += s.workedMinutes;
      });
      da.schedules.forEach((s) => {
        if (!s.isOff && s.shift) min5x2 += s.workedMinutes;
      });
    });

    const h6x1 = Math.round(min6x1 / 60);
    const h5x2 = Math.round(min5x2 / 60);
    const diffHours = h5x2 - h6x1;
    const monthlyHoursPerPerson5x2 = Math.round(
      (store.targetWeeklyHours5x2 / 7) * dayAnalyses.length
    );
    const fteGap =
      diffHours < 0 && monthlyHoursPerPerson5x2 > 0
        ? Math.ceil(Math.abs(diffHours) / monthlyHoursPerPerson5x2)
        : 0;

    const totalPayroll = employees.reduce(
      (sum, e) => sum + calculateEmployeeMonthlyCost(e),
      0
    );
    const costPerHour6x1 = h6x1 > 0 ? totalPayroll / h6x1 : 0;
    const costPerHour5x2 = h5x2 > 0 ? totalPayroll / h5x2 : 0;

    return {
      h6x1,
      h5x2,
      diffHours,
      fteGap,
      costPerHour6x1,
      costPerHour5x2,
    };
  }, [year, monthIndex, store, setores, cargos, employees, dayAnalyses]);

  // Análise por Setor
  const setorBreakdown = useMemo(() => {
    const totalPayroll = Math.max(
      1,
      employees.reduce((sum, e) => sum + calculateEmployeeMonthlyCost(e), 0)
    );

    return setores.map((setor) => {
      const setorEmps = employees.filter((e) => e.setorId === setor.id);
      const clt = setorEmps.filter((e) => e.contractType === 'CLT').length;
      const pj = setorEmps.filter((e) => e.contractType === 'PJ').length;
      const cost = setorEmps.reduce(
        (sum, e) => sum + calculateEmployeeMonthlyCost(e),
        0
      );
      let workedMin = 0;
      dayAnalyses.forEach((da) => {
        if (da.dayOfWeek === 0) return;
        da.schedules.forEach((s) => {
          if (s.setor.id === setor.id && !s.isOff && s.shift) {
            workedMin += s.workedMinutes;
          }
        });
      });

      return {
        setor,
        count: setorEmps.length,
        clt,
        pj,
        cost,
        costPct: Math.round((cost / totalPayroll) * 100),
        workedHours: Math.round(workedMin / 60),
      };
    });
  }, [setores, employees, dayAnalyses]);

  // Auditoria de Conformidade Trabalhista (CLT)
  const complianceChecks = useMemo(() => {
    const issues: {
      empName: string;
      type: 'warning' | 'danger';
      message: string;
    }[] = [];

    employees
      .filter((e) => e.contractType === 'CLT')
      .forEach((emp) => {
        let sundaysOff = 0;
        let consecutiveWork = 0;
        let maxConsecutiveWork = 0;
        let overtimeHours = 0;
        let shortLunchDays = 0;

        dayAnalyses.forEach((da) => {
          const sched = da.schedules.find((s) => s.employee.id === emp.id);
          if (!sched) return;

          if (sched.isOff) {
            if (da.dayOfWeek === 0) sundaysOff++;
            consecutiveWork = 0;
          } else {
            consecutiveWork++;
            if (consecutiveWork > maxConsecutiveWork) {
              maxConsecutiveWork = consecutiveWork;
            }
            if (sched.isOvertime) {
              const baseMin = Math.round(
                (store.targetWeeklyHours5x2 * 60) / 5
              );
              overtimeHours += Math.max(1, (sched.workedMinutes - baseMin) / 60);
            }
            if (sched.shift && sched.workedMinutes > 360) {
              const lunchDur =
                sched.shift.lunchStart && sched.shift.lunchEnd
                  ? parseTimeToMinutes(sched.shift.lunchEnd) -
                    parseTimeToMinutes(sched.shift.lunchStart)
                  : 0;
              if (lunchDur < 60) shortLunchDays++;
            }
          }
        });

        if (sundaysOff === 0 && dayAnalyses.length >= 28) {
          issues.push({
            empName: emp.name,
            type: 'danger',
            message: 'Nenhum domingo de folga no mês (risco DSR / CLT)',
          });
        }
        if (maxConsecutiveWork > 6) {
          issues.push({
            empName: emp.name,
            type: 'danger',
            message: `${maxConsecutiveWork} dias seguidos sem folga (máximo legal: 6 dias)`,
          });
        }
        if (overtimeHours > 44) {
          issues.push({
            empName: emp.name,
            type: 'warning',
            message: `${Math.round(overtimeHours)}h extras no mês (acima de 44h)`,
          });
        }
        if (shortLunchDays > 0) {
          issues.push({
            empName: emp.name,
            type: 'warning',
            message: `${shortLunchDays} dia(s) com intervalo menor que 1h em jornada > 6h`,
          });
        }
      });

    return issues;
  }, [employees, dayAnalyses, store]);

  // Média horária de cobertura no mês (07h–22h)
  const hourlyAverages = useMemo(() => {
    const hours = Array.from({ length: 16 }, (_, i) => i + 7);
    const openH = Math.floor(parseTimeToMinutes(store.openTime) / 60);
    const closeH = Math.ceil(parseTimeToMinutes(store.closeTime) / 60);

    return hours.map((h, idx) => {
      const totalAtH = dayAnalyses.reduce((sum, da) => {
        const slot = da.hourlyCoverage.find((hc) => hc.hour === h);
        return sum + (slot?.total ?? 0);
      }, 0);
      const avgPeople =
        dayAnalyses.length > 0
          ? Math.round((totalAtH / dayAnalyses.length) * 10) / 10
          : 0;
      const demand = store.demandCurve[idx] ?? 0;
      const isOpen = h >= openH && h < closeH;
      return { hour: h, avgPeople, demand, isOpen };
    });
  }, [dayAnalyses, store]);

  // Exportar Matriz em PDF (abre modal de personalização)
  const handleExportPdf = () => {
    setPdfModalOpen(true);
  };

  return (
    <div className="space-y-5">
      {/* Header + Export */}
      <div className="bg-white rounded-xl border border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Análises, Conformidade & Relatórios — {MONTH_NAMES[monthIndex]} {year}
          </h2>
          <p className="text-xs text-slate-500">
            Diagnóstico completo da transição 6x1 → 5x2, risco trabalhista e distribuição por setor.
          </p>
        </div>

        <button
          onClick={handleExportPdf}
          disabled={employees.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-lg transition-colors"
        >
          <Download className="w-4 h-4" />
          Baixar PDF
        </button>
      </div>

      {/* 4 Executive Analysis Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-blue-600" />
            Horas Ofertadas (6x1 → 5x2)
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {hoursComparison.h5x2}h
            </span>
            <span className="text-xs text-slate-500">
              vs {hoursComparison.h6x1}h na 6x1
            </span>
          </div>
          <div className="mt-1.5 text-[11px] font-semibold flex items-center gap-1">
            {hoursComparison.diffHours < 0 ? (
              <span className="text-amber-700 flex items-center gap-1">
                <TrendingDown className="w-3.5 h-3.5" />
                {hoursComparison.diffHours}h produtivas no mês
              </span>
            ) : (
              <span className="text-emerald-700 flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" />
                Sem perda de horas
              </span>
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Scale className="w-3.5 h-3.5 text-blue-600" />
            Custo por Hora Trabalhada
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {formatCurrencyBRL(hoursComparison.costPerHour5x2)}/h
            </span>
            <span className="text-xs text-slate-400">
              (era {formatCurrencyBRL(hoursComparison.costPerHour6x1)}/h)
            </span>
          </div>
          <div className="mt-1.5 text-[11px] text-slate-500">
            Custo efetivo da hora produtiva na jornada {store.targetWeeklyHours5x2}h
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-blue-600" />
            Equivalência em Vagas (FTE)
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {hoursComparison.fteGap}
            </span>
            <span className="text-xs text-slate-500">
              contratação(ões) p/ repor horas
            </span>
          </div>
          <div className="mt-1.5 text-[11px] text-slate-500">
            Baseado na redução líquida de horas da equipe atual
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-blue-600" />
            Auditoria Trabalhista (CLT)
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`text-2xl font-bold ${
                complianceChecks.length === 0
                  ? 'text-emerald-600'
                  : 'text-red-600'
              }`}
            >
              {complianceChecks.length}
            </span>
            <span className="text-xs text-slate-500">
              ponto(s) de atenção no mês
            </span>
          </div>
          <div className="mt-1.5 text-[11px] text-slate-500">
            Domingos, dias consecutivos, intervalo e limite HE
          </div>
        </div>
      </div>

      {/* Middle Row: Sector Breakdown + Labor Compliance */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Sector Breakdown */}
        <div className="xl:col-span-7 bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="text-sm font-bold text-slate-900 mb-3">
            Distribuição de Custo e Horas por Setor
          </h3>

          {setorBreakdown.length === 0 ? (
            <div className="text-xs text-slate-400 py-6 text-center">
              Nenhum setor cadastrado.
            </div>
          ) : (
            <div className="space-y-3">
              {setorBreakdown.map((item) => (
                <div
                  key={item.setor.id}
                  className="p-3 rounded-xl border border-slate-100 bg-slate-50/60 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-bold text-slate-800">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: item.setor.color }}
                      />
                      <span>{item.setor.name}</span>
                      <span className="text-[11px] font-medium text-slate-400">
                        ({item.clt} CLT · {item.pj} PJ)
                      </span>
                    </div>
                    <div className="font-bold text-slate-900">
                      {formatCurrencyBRL(item.cost)}{' '}
                      <span className="text-[11px] font-medium text-slate-400">
                        ({item.costPct}%)
                      </span>
                    </div>
                  </div>

                  <div className="h-2 bg-slate-200/70 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(4, item.costPct)}%`,
                        backgroundColor: item.setor.color,
                      }}
                    />
                  </div>

                  <div className="text-[11px] text-slate-500 flex justify-between">
                    <span>{item.count} colaboradores</span>
                    <span>{item.workedHours}h trabalhadas no mês</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Compliance Panel */}
        <div className="xl:col-span-5 bg-white rounded-xl border border-slate-200 p-5 flex flex-col">
          <h3 className="text-sm font-bold text-slate-900 mb-3">
            Alertas de Conformidade & Escala
          </h3>

          {complianceChecks.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mb-2" />
              <div className="text-xs font-bold text-slate-800">
                Nenhum risco trabalhista detectado
              </div>
              <p className="text-[11px] text-slate-500 mt-1 max-w-xs">
                Todos os colaboradores CLT possuem folgas dominicais, descanso semanal e intervalos dentro do padrão.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[300px] overflow-y-auto thin-scrollbar pr-1">
              {complianceChecks.map((issue, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs ${
                    issue.type === 'danger'
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      issue.type === 'danger'
                        ? 'text-red-600'
                        : 'text-amber-600'
                    }`}
                  />
                  <div>
                    <span className="font-bold">{issue.empName}: </span>
                    <span>{issue.message}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom: Average Hourly Staffing vs Minimum & Demand */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Mapa de Gargalos por Horário (Média do Mês)
            </h3>
            <p className="text-xs text-slate-500">
              Identifica em quais horários a loja opera abaixo do mínimo ({store.minPeople} pessoas) ou com excesso de equipe.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded bg-blue-600" />
              Cobertura adequada
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded bg-red-500" />
              Gargalo (abaixo do mínimo)
            </span>
          </div>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-8 lg:grid-cols-16 gap-2">
          {hourlyAverages.map((ha) => {
            const isShort = ha.isOpen && ha.avgPeople < store.minPeople;
            const maxBar = Math.max(store.minPeople + 2, 6);
            const heightPct = Math.min(100, (ha.avgPeople / maxBar) * 100);

            return (
              <div
                key={ha.hour}
                className={`p-2 rounded-lg border text-center flex flex-col items-center justify-end h-32 ${
                  !ha.isOpen
                    ? 'bg-slate-50 border-slate-100 opacity-50'
                    : isShort
                    ? 'bg-red-50/50 border-red-200'
                    : 'bg-white border-slate-200'
                }`}
              >
                <span className="text-[10px] font-bold text-slate-700 mb-1">
                  {ha.avgPeople}
                </span>
                <div className="w-4 flex-1 bg-slate-100 rounded-full overflow-hidden flex items-end">
                  <div
                    className={`w-full rounded-full transition-all ${
                      isShort ? 'bg-red-500' : 'bg-blue-600'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="text-[10px] font-semibold text-slate-500 mt-1.5">
                  {String(ha.hour).padStart(2, '0')}h
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Scenario Comparison Table */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <h3 className="text-sm font-bold text-slate-900 mb-3">
          Resumo Comparativo dos 4 Cenários 5x2
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-2.5">Cenário</th>
                <th className="px-4 py-2.5 text-right">Folha 6x1</th>
                <th className="px-4 py-2.5 text-right">Folha 5x2</th>
                <th className="px-4 py-2.5 text-right">Diferença</th>
                <th className="px-4 py-2.5 text-center">Horas Extras</th>
                <th className="px-4 py-2.5 text-center">Cobertura</th>
                <th className="px-4 py-2.5 text-center">Alertas/Mês</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summaries.map((sc) => {
                const diff = sc.simulatedMonthlyCost5x2 - sc.currentMonthlyCost6x1;
                return (
                  <tr key={sc.scenario} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      {sc.label}
                      {sc.recommended && (
                        <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                          Recomendado
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-600">
                      {formatCurrencyBRL(sc.currentMonthlyCost6x1)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-slate-900">
                      {formatCurrencyBRL(sc.simulatedMonthlyCost5x2)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-amber-700">
                      {diff > 0 ? `+${formatCurrencyBRL(diff)}` : 'R$ 0'}
                    </td>
                    <td className="px-4 py-2.5 text-center text-slate-700">
                      {sc.overtimeHoursMonth}h
                    </td>
                    <td className="px-4 py-2.5 text-center font-bold text-slate-800">
                      {sc.coveragePct}%
                    </td>
                    <td className="px-4 py-2.5 text-center font-semibold">
                      {sc.totalAlertsMonth === 0 ? (
                        <span className="text-emerald-600">0</span>
                      ) : (
                        <span className="text-red-600">{sc.totalAlertsMonth}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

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
          defaultIncludeAnalytics
          onClose={() => setPdfModalOpen(false)}
        />
      )}
    </div>
  );
};
