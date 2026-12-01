import React from 'react';
import { X, CheckCircle2, AlertTriangle } from 'lucide-react';
import {
  Employee,
  ScenarioCostSummary,
  ScenarioType,
} from '../types/schedule';
import { formatCurrencyBRL } from '../utils/time';
import { calculateEmployeeMonthlyCost } from '../engine/scheduleEngine';

interface ScenarioDetailsModalProps {
  summaries: ScenarioCostSummary[];
  activeScenario: ScenarioType;
  employees: Employee[];
  onSelectScenario: (s: ScenarioType) => void;
  onClose: () => void;
}

export const ScenarioDetailsModal: React.FC<ScenarioDetailsModalProps> = ({
  summaries,
  activeScenario,
  employees,
  onSelectScenario,
  onClose,
}) => {
  const cltCount = employees.filter((e) => e.contractType === 'CLT').length;
  const pjCount = employees.filter((e) => e.contractType === 'PJ').length;
  const cltTotalCost = employees
    .filter((e) => e.contractType === 'CLT')
    .reduce((sum, e) => sum + calculateEmployeeMonthlyCost(e), 0);
  const pjTotalCost = employees
    .filter((e) => e.contractType === 'PJ')
    .reduce((sum, e) => sum + calculateEmployeeMonthlyCost(e), 0);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Comparativo Financeiro e Operacional (6x1 → 5x2)
            </h3>
            <p className="text-xs text-slate-500">
              Equipe atual: {cltCount} CLT ({formatCurrencyBRL(cltTotalCost)}/mês com encargos) ·{' '}
              {pjCount} PJ ({formatCurrencyBRL(pjTotalCost)}/mês)
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-4">
          {summaries.map((sc) => {
            const isSel = sc.scenario === activeScenario;
            const delta = sc.simulatedMonthlyCost5x2 - sc.currentMonthlyCost6x1;

            return (
              <div
                key={sc.scenario}
                onClick={() => {
                  onSelectScenario(sc.scenario);
                  onClose();
                }}
                className={`p-4 rounded-xl border-2 cursor-pointer transition-all ${
                  isSel
                    ? 'border-blue-600 bg-blue-50/30'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-bold text-slate-900">
                    {sc.label}
                  </span>
                  {sc.recommended && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                      Recomendado
                    </span>
                  )}
                </div>

                <div className="space-y-1.5 text-xs text-slate-600">
                  <div className="flex justify-between">
                    <span>Custo mensal 5x2:</span>
                    <strong className="text-slate-900">
                      {formatCurrencyBRL(sc.simulatedMonthlyCost5x2)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Impacto vs 6x1:</span>
                    <span
                      className={`font-semibold ${
                        delta > 0 ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {delta > 0 ? `+${formatCurrencyBRL(delta)}` : 'R$ 0'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Novas contratações:</span>
                    <span className="font-semibold">{sc.extraHiresNeeded}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Horas extras / mês:</span>
                    <span className="font-semibold">
                      {sc.overtimeHoursMonth}h ({formatCurrencyBRL(sc.overtimeCostMonth)})
                    </span>
                  </div>
                  <div className="flex justify-between items-center pt-1.5 border-t border-slate-100">
                    <span>Cobertura de mínimo:</span>
                    <span className="font-bold text-slate-800">
                      {sc.coveragePct}%
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span>Alertas críticos no mês:</span>
                    {sc.totalAlertsMonth === 0 ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />0 alertas
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-600 font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {sc.totalAlertsMonth} alertas
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
