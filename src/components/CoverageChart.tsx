import React, { useId } from 'react';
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
/** Horário de pico operacional da farmácia */
const PEAK_START_HOUR = 12;
const PEAK_END_HOUR = 18;

function buildSmoothPath(
  points: { x: number; y: number }[]
): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? i : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

export const CoverageChart: React.FC<CoverageChartProps> = ({
  analysis,
  store,
  compact = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const width = 960;
  const height = compact ? 132 : 168;
  const padTop = 18;
  const padBottom = 26;
  const padLeft = 4;
  const padRight = 4;
  const innerH = height - padTop - padBottom;
  const chartW = width - padLeft - padRight;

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
    return (
      padLeft +
      ((clamped - CHART_START_HOUR * 60) / (TOTAL_HOURS * 60)) * chartW
    );
  };

  const yForVal = (val: number) => {
    return padTop + innerH - (val / maxPeople) * innerH;
  };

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
  areaPoints.push(`L ${xForMin(CHART_END_HOUR * 60)} ${yForVal(0)} Z`);

  const demandPoints = store.demandCurve.map((val, idx) => ({
    x: xForMin((CHART_START_HOUR + idx) * 60 + 30),
    y: yForVal(val),
  }));
  const demandPath = buildSmoothPath(demandPoints);
  const demandAreaPath =
    demandPoints.length > 0
      ? `${demandPath} L ${demandPoints[demandPoints.length - 1].x} ${yForVal(0)} L ${demandPoints[0].x} ${yForVal(0)} Z`
      : '';

  const minY = yForVal(store.minPeople);
  const peakDemand = Math.max(...store.demandCurve)
    .toFixed(1)
    .replace('.', ',');
  const peakX1 = xForMin(PEAK_START_HOUR * 60);
  const peakX2 = xForMin(PEAK_END_HOUR * 60);
  const peakW = Math.max(2, peakX2 - peakX1);
  const peakLabelX = peakX1 + peakW / 2;

  const criticalIntervals = analysis.criticalGaps.flatMap((g) => g.intervals);
  const openX = xForMin(parseTimeToMinutes(analysis.effectiveOpenTime));
  const closeX = xForMin(parseTimeToMinutes(analysis.effectiveCloseTime));

  const peopleGradId = `peopleGrad-${uid}`;
  const demandGradId = `demandGrad-${uid}`;
  const peakGradId = `peakGrad-${uid}`;
  const gridId = `grid-${uid}`;

  return (
    <div
      className={
        compact
          ? 'relative overflow-hidden rounded-xl border border-slate-200/90 bg-gradient-to-b from-white to-slate-50/90 p-3 shadow-sm'
          : 'relative overflow-hidden rounded-2xl border border-slate-200/90 bg-gradient-to-b from-white via-white to-slate-50 p-4 shadow-sm'
      }
    >
      {/* Soft atmospheric wash */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{
          background:
            'radial-gradient(ellipse 70% 55% at 55% 0%, rgba(251, 146, 60, 0.08), transparent 55%), radial-gradient(ellipse 50% 40% at 15% 100%, rgba(37, 99, 235, 0.06), transparent 50%)',
        }}
      />

      <div
        className={
          compact
            ? 'relative space-y-2.5'
            : 'relative flex flex-wrap items-start justify-between gap-4'
        }
      >
        {/* Header / Legend */}
        <div
          className={
            compact
              ? 'flex items-center justify-between gap-2 text-[10px] text-slate-600'
              : 'flex flex-col gap-2.5 text-[11px] text-slate-600 min-w-[132px] pt-1'
          }
        >
          {!compact && (
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                Cobertura do dia
              </div>
              <div className="mt-0.5 text-sm font-semibold text-slate-800">
                Pessoas × demanda
              </div>
            </div>
          )}

          <div className="flex items-center gap-x-3 gap-y-1.5 flex-wrap">
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-3 rounded-sm bg-blue-500/25 ring-1 ring-blue-600/70" />
              <span className="font-medium">Equipe</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-3 rounded-full bg-slate-700" />
              <span className="font-medium">Demanda</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-3 border-t-2 border-dashed border-amber-500" />
              <span className="font-medium">Mín ({store.minPeople})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-3 rounded-sm bg-orange-400/35 ring-1 ring-orange-500/50" />
              <span className="font-medium text-orange-800">
                Pico 12–18h
              </span>
            </div>
          </div>

          {compact && (
            <span className="shrink-0 rounded-full bg-slate-900/5 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
              pico {analysis.peakPeople} pess.
            </span>
          )}
        </div>

        {/* SVG Chart */}
        <div
          className={
            compact ? 'w-full' : 'flex-1 min-w-[540px] overflow-x-auto'
          }
        >
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className={
              compact
                ? 'w-full h-[7.25rem] overflow-visible'
                : 'w-full h-40 overflow-visible'
            }
            preserveAspectRatio="none"
            role="img"
            aria-label={`Cobertura e demanda das ${CHART_START_HOUR}h às ${CHART_END_HOUR}h, com pico marcado das ${PEAK_START_HOUR}h às ${PEAK_END_HOUR}h`}
          >
            <defs>
              <linearGradient id={peopleGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.32" />
                <stop offset="55%" stopColor="#3B82F6" stopOpacity="0.1" />
                <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.02" />
              </linearGradient>
              <linearGradient id={demandGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#334155" stopOpacity="0.1" />
                <stop offset="100%" stopColor="#334155" stopOpacity="0" />
              </linearGradient>
              <linearGradient id={peakGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FB923C" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#F97316" stopOpacity="0.05" />
              </linearGradient>
              <pattern
                id={gridId}
                width={chartW / TOTAL_HOURS}
                height={innerH / 4}
                patternUnits="userSpaceOnUse"
                x={padLeft}
                y={padTop}
              >
                <path
                  d={`M ${chartW / TOTAL_HOURS} 0 L 0 0 0 ${innerH / 4}`}
                  fill="none"
                  stroke="#E2E8F0"
                  strokeWidth="0.6"
                />
              </pattern>
            </defs>

            {/* Baseline */}
            <rect
              x={padLeft}
              y={padTop}
              width={chartW}
              height={innerH}
              fill={`url(#${gridId})`}
              opacity="0.55"
            />

            {/* Peak hours band 12–18h */}
            <rect
              x={peakX1}
              y={padTop}
              width={peakW}
              height={innerH}
              fill={`url(#${peakGradId})`}
              rx="3"
            />
            <line
              x1={peakX1}
              y1={padTop}
              x2={peakX1}
              y2={padTop + innerH}
              stroke="#F97316"
              strokeWidth="1.25"
              strokeOpacity="0.55"
            />
            <line
              x1={peakX2}
              y1={padTop}
              x2={peakX2}
              y2={padTop + innerH}
              stroke="#F97316"
              strokeWidth="1.25"
              strokeOpacity="0.55"
            />
            <rect
              x={peakLabelX - 52}
              y={padTop + 2}
              width={104}
              height={16}
              rx={8}
              fill="#FFF7ED"
              stroke="#FDBA74"
              strokeWidth="1"
            />
            <text
              x={peakLabelX}
              y={padTop + 13.5}
              textAnchor="middle"
              className="fill-orange-800"
              style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.04em' }}
            >
              PICO 12h–18h
            </text>

            {/* Below-min / critical overlays */}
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
                  fillOpacity="0.12"
                />
              );
            })}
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
                  fillOpacity="0.12"
                />
              );
            })}

            {/* Open / close guides */}
            <line
              x1={openX}
              y1={padTop}
              x2={openX}
              y2={padTop + innerH}
              stroke="#94A3B8"
              strokeDasharray="3 4"
              strokeOpacity="0.7"
            />
            <line
              x1={closeX}
              y1={padTop}
              x2={closeX}
              y2={padTop + innerH}
              stroke="#94A3B8"
              strokeDasharray="3 4"
              strokeOpacity="0.7"
            />

            {/* Minimum line */}
            <line
              x1={padLeft}
              y1={minY}
              x2={padLeft + chartW}
              y2={minY}
              stroke="#F59E0B"
              strokeWidth="1.6"
              strokeDasharray="5 4"
            />

            {/* Demand area + smooth curve */}
            {demandAreaPath && (
              <path d={demandAreaPath} fill={`url(#${demandGradId})`} />
            )}
            <path
              d={demandPath}
              fill="none"
              stroke="#1E293B"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* People area & step line */}
            <path d={areaPoints.join(' ')} fill={`url(#${peopleGradId})`} />
            <path
              d={stepPoints.join(' ')}
              fill="none"
              stroke="#2563EB"
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* X-axis */}
            <line
              x1={padLeft}
              y1={padTop + innerH}
              x2={padLeft + chartW}
              y2={padTop + innerH}
              stroke="#CBD5E1"
              strokeWidth="1"
            />

            {Array.from({ length: TOTAL_HOURS + 1 }, (_, i) => {
              const hour = CHART_START_HOUR + i;
              const x = xForMin(hour * 60);
              const inPeak = hour >= PEAK_START_HOUR && hour <= PEAK_END_HOUR;
              const isEdge = hour === PEAK_START_HOUR || hour === PEAK_END_HOUR;
              return (
                <g key={hour}>
                  <line
                    x1={x}
                    y1={padTop + innerH}
                    x2={x}
                    y2={padTop + innerH + (isEdge ? 6 : 4)}
                    stroke={isEdge ? '#F97316' : '#CBD5E1'}
                    strokeWidth={isEdge ? 1.4 : 1}
                  />
                  <text
                    x={x}
                    y={height - 5}
                    textAnchor="middle"
                    className={
                      inPeak ? 'fill-orange-700' : 'fill-slate-400'
                    }
                    style={{
                      fontSize: 10,
                      fontWeight: inPeak ? 700 : 500,
                    }}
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
          <div className="min-w-[120px] space-y-2 pt-1 text-right">
            <div className="rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 shadow-xs">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Equipe
              </div>
              <div className="text-lg font-bold tabular-nums text-slate-800 leading-tight">
                {analysis.peakPeople}
                <span className="ml-1 text-xs font-semibold text-slate-500">
                  pess.
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-orange-200/70 bg-orange-50/70 px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-orange-600/80">
                Demanda
              </div>
              <div className="text-sm font-bold tabular-nums text-orange-950">
                {peakDemand}
                <span className="ml-1 text-[10px] font-semibold text-orange-700/80">
                  vendas/h
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
