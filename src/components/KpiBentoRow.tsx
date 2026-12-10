import React from 'react';
import {
  TrendingUp,
  ShieldCheck,
  AlertTriangle,
  Users,
  ArrowUpRight,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Employee,
  ScenarioCostSummary,
  ScenarioType,
  ScheduleMode,
  Setor,
  isFiveByTwoMode,
} from '../types/schedule';
import { formatCurrencyBRL } from '../utils/time';

interface KpiBentoRowProps {
  mode: ScheduleMode;
  activeScenario: ScenarioType;
  onSelectScenario: (s: ScenarioType) => void;
  summaries: ScenarioCostSummary[];
  employees: Employee[];
  setores: Setor[];
  onOpenDetails: () => void;
  onOpenOvertimeModal: () => void;
}

export const KpiBentoRow: React.FC<KpiBentoRowProps> = ({
  mode,
  activeScenario,
  onSelectScenario,
  summaries,
  employees,
  setores,
  onOpenDetails,
  onOpenOvertimeModal,
}) => {
  const activeSummary =
    summaries.find((s) => s.scenario === activeScenario) ?? summaries[0];
  const delta = activeSummary
    ? activeSummary.simulatedMonthlyCost5x2 -
      activeSummary.currentMonthlyCost6x1
    : 0;

  const cltCount = employees.filter((e) => e.contractType === 'CLT').length;
  const pjCount = employees.filter((e) => e.contractType === 'PJ').length;

  return (
    <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
      {/* Card 1: Scenario Switcher */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
            Cenário 5x2
          </span>
          <div className="flex items-center gap-2">
            {isFiveByTwoMode(mode) && (
              <button
                onClick={onOpenOvertimeModal}
                className="text-[10px] font-semibold text-blue-600 hover:text-blue-700 hover:underline"
              >
                Configurar HE
              </button>
            )}
            <span
              className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                isFiveByTwoMode(mode)
                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              {isFiveByTwoMode(mode)
                ? mode === '5x2_9h'
                  ? 'Simulação 9h'
                  : 'Simulação 8h24'
                : 'Modo 6x1'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {summaries.map((sc) => {
            const isSel = sc.scenario === activeScenario;
            return (
              <button
                key={sc.scenario}
                onClick={() => onSelectScenario(sc.scenario)}
                disabled={mode === '6x1'}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-left transition-colors flex items-center justify-between border ${
                  mode === '6x1'
                    ? 'bg-slate-50 text-slate-400 border-slate-100 cursor-not-allowed'
                    : isSel
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className="truncate">{sc.label}</span>
                {sc.recommended && !isSel && (
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0 ml-1" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Card 2: Payroll Impact */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-slate-400" />
            Folha Mensal Estimada
          </span>
          <button
            onClick={onOpenDetails}
            className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-0.5"
          >
            Comparar <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>

        <div className="mt-2 flex items-baseline gap-2.5">
          <span className="text-2xl font-bold text-slate-900 tracking-tight">
            {formatCurrencyBRL(
              mode === '6x1'
                ? activeSummary?.currentMonthlyCost6x1 ?? 0
                : activeSummary?.simulatedMonthlyCost5x2 ?? 0
            )}
          </span>
          {isFiveByTwoMode(mode) && delta > 0 && (
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200">
              +{formatCurrencyBRL(delta)}
            </span>
          )}
        </div>

        <div className="mt-1.5 text-[11px] text-slate-500 flex items-center gap-2">
          <span>
            Base 6x1:{' '}
            <strong className="text-slate-700">
              {formatCurrencyBRL(activeSummary?.currentMonthlyCost6x1 ?? 0)}
            </strong>
          </span>
          {isFiveByTwoMode(mode) &&
            activeSummary &&
            activeSummary.extraHiresNeeded > 0 && (
            <span className="text-blue-600 font-semibold">
              · +{activeSummary.extraHiresNeeded} vaga(s)
            </span>
          )}
        </div>
      </div>

      {/* Card 3: Coverage Health */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
            Cobertura da Operação
          </span>
          {activeSummary && activeSummary.totalAlertsMonth > 0 ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-red-50 text-red-700 border border-red-200">
              <AlertTriangle className="w-3 h-3" />
              {activeSummary.totalAlertsMonth} alertas
            </span>
          ) : (
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
              Sem alertas
            </span>
          )}
        </div>

        <div className="mt-2 flex items-center gap-3">
          <span className="text-2xl font-bold text-slate-900">
            {activeSummary?.coveragePct ?? 100}%
          </span>
          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                (activeSummary?.coveragePct ?? 100) >= 90
                  ? 'bg-emerald-500'
                  : (activeSummary?.coveragePct ?? 100) >= 70
                  ? 'bg-amber-500'
                  : 'bg-red-500'
              }`}
              style={{ width: `${activeSummary?.coveragePct ?? 100}%` }}
            />
          </div>
        </div>

        <div className="mt-1.5 text-[11px] text-slate-500">
          Horários com equipe igual ou acima do mínimo
        </div>
      </div>

      {/* Card 4: Team Composition */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-slate-400" />
            Equipe & Regimes
          </span>
          <span className="text-[11px] font-medium text-slate-400">
            {setores.length} setores
          </span>
        </div>

        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-2xl font-bold text-slate-900">
            {employees.length}
          </span>
          <span className="text-xs font-medium text-slate-500">
            colaboradores
          </span>
        </div>

        <div className="mt-2 flex items-center gap-2">
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
            {cltCount} CLT
          </span>
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
            {pjCount} PJ Flexível
          </span>
        </div>
      </div>
    </section>
  );
};
