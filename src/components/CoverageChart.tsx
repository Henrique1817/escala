import React from 'react';
import { DayAnalysis, StoreConfig } from '../types/schedule';
import { parseTimeToMinutes } from '../utils/time';

interface CoverageChartProps {
  analysis: DayAnalysis;
  store: StoreConfig;
  compact?: boolean;
}

const CHART_START_HOUR = 7;
const CHART_END_HOUR = 22;
const TOTAL_HOURS = CHART_END_HOUR - CHART_START_HOUR; // 15h

export const CoverageChart: React.FC<CoverageChartProps> = ({
  analysis,
  store,
  compact = false,
}) => {
  const width = 960;
  const height = 150;
  const padTop = 14;
  const padBottom = 22;
  const innerH = height - padTop - padBottom;

  const maxPeople = Math.max(
    6,
    analysis.peakPeople + 1,
    store.minPeople + 2,
    Math.ceil(Math.max(...store.demandCurve, 5))
  );

  const xForMin = (min: number) => {
    const clamped = Math.max(
      CHART_START_HOUR * 60,
      Math.min(CHART_END_HOUR * 60, min)
    );
    return ((clamped - CHART_START_HOUR * 60) / (TOTAL_HOURS * 60)) * width;
  };

  const yForVal = (val: number) => {
    return padTop + innerH - (val / maxPeople) * innerH;
  };

  // Stepped path for Pessoas na loja
  const stepPoints: string[] = [];
  const areaPoints: string[] = [];

  analysis.hourlyCoverage.forEach((pt, idx) => {
    const x1 = xForMin(pt.hour * 60);
    const x2 = xForMin((pt.hour + 1) * 60);
    const y = yForVal(pt.total);
    if (idx === 0) {
      stepPoints.push(`M ${x1} ${y}`);
      areaPoints.push(`M ${x1} ${yForVal(0)} L ${x1} ${y}`);
    } else {
      stepPoints.push(`L ${x1} ${y}`);
      areaPoints.push(`L ${x1} ${y}`);
    }
    stepPoints.push(`L ${x2} ${y}`);
    areaPoints.push(`L ${x2} ${y}`);
  });
  areaPoints.push(`L ${width} ${yForVal(0)} Z`);

  // Smooth curve for Vendas PEC/h
  const demandPath = store.demandCurve
    .map((val, idx) => {
      const hour = CHART_START_HOUR + idx;
      const x = xForMin(hour * 60 + 30);
      const y = yForVal(val);
      return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`;
    })
    .join(' ');

  const minY = yForVal(store.minPeople);
  const peakDemand = Math.max(...store.demandCurve).toFixed(1).replace('.', ',');

  // All critical gap intervals merged for red shading
  const criticalIntervals = analysis.criticalGaps.flatMap((g) => g.intervals);

  return (
    <div
      className={
        compact
          ? 'bg-slate-50/70 rounded-xl border border-slate-200/80 p-3'
          : 'bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs'
      }
    >
      <div
        className={
          compact
            ? 'space-y-2'
            : 'flex flex-wrap items-start justify-between gap-4'
        }
      >
        {/* Legend */}
        <div
          className={
            compact
              ? 'flex items-center justify-between text-[10px] text-slate-500'
              : 'flex flex-col gap-1.5 text-[11px] text-slate-600 min-w-[120px] pt-2'
          }
        >
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2 rounded-xs bg-blue-200 border border-blue-600 inline-block" />
              <span>Pessoas</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-slate-600 inline-block" />
              <span>Demanda</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 border-t-2 border-dashed border-amber-500 inline-block" />
              <span>Mín ({store.minPeople})</span>
            </div>
          </div>
          {compact && (
            <span className="font-semibold text-slate-700">
              pico {analysis.peakPeople} pess.
            </span>
          )}
        </div>

        {/* SVG Chart */}
        <div className={compact ? 'w-full' : 'flex-1 min-w-[540px] overflow-x-auto'}>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className={compact ? 'w-full h-24 overflow-visible' : 'w-full h-36 overflow-visible'}
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="peopleGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.03" />
              </linearGradient>
            </defs>

            {/* Below-min amber shading */}
            {analysis.belowMinIntervals.map((iv, idx) => {
              const x1 = xForMin(iv.startMin);
              const x2 = xForMin(iv.endMin);
              return (
                <rect
                  key={`amb-${idx}`}
                  x={x1}
                  y={padTop}
                  width={Math.max(2, x2 - x1)}
                  height={innerH}
                  fill="#F59E0B"
                  fillOpacity="0.14"
                />
              );
            })}

            {/* Critical gap red shading */}
            {criticalIntervals.map((iv, idx) => {
              const x1 = xForMin(iv.startMin);
              const x2 = xForMin(iv.endMin);
              return (
                <rect
                  key={`red-${idx}`}
                  x={x1}
                  y={padTop}
                  width={Math.max(2, x2 - x1)}
                  height={innerH}
                  fill="#EF4444"
                  fillOpacity="0.13"
                />
              );
            })}

            {/* Open/close vertical guide lines */}
            <line
              x1={xForMin(parseTimeToMinutes(analysis.effectiveOpenTime))}
              y1={padTop}
              x2={xForMin(parseTimeToMinutes(analysis.effectiveOpenTime))}
              y2={padTop + innerH}
              stroke="#CBD5E1"
              strokeDasharray="3 3"
            />
            <line
              x1={xForMin(parseTimeToMinutes(analysis.effectiveCloseTime))}
              y1={padTop}
              x2={xForMin(parseTimeToMinutes(analysis.effectiveCloseTime))}
              y2={padTop + innerH}
              stroke="#CBD5E1"
              strokeDasharray="3 3"
            />

            {/* Minimum dashed line */}
            <line
              x1={0}
              y1={minY}
              x2={width}
              y2={minY}
              stroke="#F59E0B"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />

            {/* People area & step line */}
            <path d={areaPoints.join(' ')} fill="url(#peopleGrad)" />
            <path
              d={stepPoints.join(' ')}
              fill="none"
              stroke="#2563EB"
              strokeWidth="2"
            />

            {/* Demand curve */}
            <path
              d={demandPath}
              fill="none"
              stroke="#475569"
              strokeWidth="1.5"
            />

            {/* X-axis labels */}
            {Array.from({ length: TOTAL_HOURS + 1 }, (_, i) => {
              const hour = CHART_START_HOUR + i;
              const x = xForMin(hour * 60);
              return (
                <g key={hour}>
                  <line
                    x1={x}
                    y1={padTop + innerH}
                    x2={x}
                    y2={padTop + innerH + 4}
                    stroke="#CBD5E1"
                  />
                  <text
                    x={x}
                    y={height - 4}
                    textAnchor="middle"
                    className="fill-slate-400 text-[10px]"
                  >
                    {String(hour).padStart(2, '0')}h
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Right KPI */}
        {!compact && (
          <div className="text-right text-[11px] text-slate-500 min-w-[110px] pt-2">
            <div className="font-semibold text-slate-700">
              até {analysis.peakPeople} pessoas
            </div>
            <div>pico {peakDemand} vendas/h</div>
          </div>
        )}
      </div>
    </div>
  );
};
