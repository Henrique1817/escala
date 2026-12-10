import React from 'react';
import { Info } from 'lucide-react';
import {
  ScenarioCostSummary,
  ScenarioType,
  ScheduleMode,
  isFiveByTwoMode,
} from '../types/schedule';
import { formatCurrencyBRL } from '../utils/time';

interface ScenarioTabsProps {
  mode: ScheduleMode;
  activeScenario: ScenarioType;
  onSelectScenario: (s: ScenarioType) => void;
  summaries: ScenarioCostSummary[];
  onOpenDetails: () => void;
}

export const ScenarioTabs: React.FC<ScenarioTabsProps> = ({
  mode,
  activeScenario,
  onSelectScenario,
  summaries,
  onOpenDetails,
}) => {
  const currentSummary = summaries.find((s) => s.scenario === activeScenario);
  const delta = currentSummary
    ? currentSummary.simulatedMonthlyCost5x2 - currentSummary.currentMonthlyCost6x1
    : 0;

  return (
    <div className="bg-white border-b border-slate-200 px-4 lg:px-6">
      {/* Tabs Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-6 overflow-x-auto">
          {summaries.map((sc) => {
            const isActive = sc.scenario === activeScenario;
            return (
              <button
                key={sc.scenario}
                onClick={() => onSelectScenario(sc.scenario)}
                disabled={mode === '6x1'}
                className={`relative py-3 text-xs font-medium whitespace-nowrap flex items-center gap-1.5 transition-colors ${
                  mode === '6x1'
                    ? 'text-slate-400 cursor-not-allowed'
                    : isActive
                    ? 'text-slate-900 font-semibold'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <span>{sc.label}</span>
                {sc.recommended && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 border border-blue-100">
                    Recomendado
                  </span>
                )}
                {isActive && isFiveByTwoMode(mode) && (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 rounded-full" />
                  </>
                )}
              </button>
            );
          })}
        </div>

        {/* Quick cost indicator */}
        {currentSummary && (
          <div className="flex items-center gap-3 py-2">
            <button
              onClick={onOpenDetails}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
            >
              <Info className="w-3.5 h-3.5 text-slate-500" />
              <span>Ver detalhes</span>
            </button>
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-500">
              <span>Folha 6x1:</span>
              <strong className="text-slate-800">
                {formatCurrencyBRL(currentSummary.currentMonthlyCost6x1)}
              </strong>
              <span className="text-slate-300">→</span>
              <span>5x2:</span>
              <strong className="text-slate-900">
                {formatCurrencyBRL(currentSummary.simulatedMonthlyCost5x2)}
              </strong>
              {delta > 0 && (
                <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
                  +{formatCurrencyBRL(delta)}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
