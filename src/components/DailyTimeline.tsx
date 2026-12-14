import React, { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Clock,
  Pencil,
  Sparkles,
  GripVertical,
  UserMinus,
} from 'lucide-react';
import {
  Cargo,
  DayAnalysis,
  DayEmployeeSchedule,
  Employee,
  ScheduleMode,
  ShiftWindow,
  StoreConfig,
  WorkTurno,
} from '../types/schedule';
import {
  MONTH_NAMES,
  WEEKDAY_NAMES,
  formatMinutesToDuration,
  formatMinutesToTime,
  formatShiftParts,
  parseTimeToMinutes,
} from '../utils/time';
import { getWorkedMinutes } from '../engine/scheduleEngine';
import { inferTurnoFromShift } from '../engine/aiSchedule';
import { QuickPjCoverRequest } from './QuickPjCoverModal';

/** Cores das barras = turno (não cargo) */
const TURNO_BAR: Record<
  WorkTurno,
  { fill: string; border: string; label: string }
> = {
  manha: { fill: '#EAB30855', border: '#CA8A04', label: 'Manhã' },
  intermediario: { fill: '#3B82F655', border: '#2563EB', label: 'Intermediário' },
  tarde: { fill: '#10B98155', border: '#059669', label: 'Tarde' },
};

/** Coringas / essenciais — azul forte */
const CORINGA_BAR = {
  fill: '#2563EB66',
  border: '#1D4ED8',
  label: 'Coringa',
};

function resolveBarTurno(
  emp: Employee,
  shift: ShiftWindow | null,
  store: StoreConfig
): WorkTurno {
  // Preferência do cadastro; senão infere pelo horário do dia
  if (emp.turno) return emp.turno;
  if (!shift?.start) return 'manha';
  const startMin = parseTimeToMinutes(shift.start);
  // Tarde típica entra ~11:30+ (fecha a loja); intermediário ~09:30–11:00
  if (startMin >= 11 * 60) return 'tarde';
  if (startMin >= 9 * 60 + 30) return 'intermediario';
  return inferTurnoFromShift(shift.start, store);
}

interface DailyTimelineProps {
  year: number;
  monthIndex: number;
  analysis: DayAnalysis;
  store: StoreConfig;
  cargos: Cargo[];
  selectedSetorId: string;
  mode: ScheduleMode;
  onPrevDay: () => void;
  onNextDay: () => void;
  onEditEmployee: (emp: Employee) => void;
  onToggleDayOff: (empId: string, day: number) => void;
  onUpdateDayShift: (empId: string, day: number, shift: ShiftWindow) => void;
  onAssignPjShift: (emp: Employee, day: number) => void;
  onQuickCoverPj: (req: QuickPjCoverRequest) => void;
}

const START_MIN = 7 * 60; // 07:00
const END_MIN = 22 * 60; // 22:00
const SPAN_MIN = END_MIN - START_MIN;

function pct(min: number): number {
  const clamped = Math.max(START_MIN, Math.min(END_MIN, min));
  return ((clamped - START_MIN) / SPAN_MIN) * 100;
}

/** True se a pessoa está de fato trabalhando em algum minuto do intervalo. */
function isWorkingDuringInterval(
  shift: ShiftWindow,
  fromMin: number,
  toMin: number
): boolean {
  const start = parseTimeToMinutes(shift.start);
  const end = parseTimeToMinutes(shift.end);
  const lStart = shift.lunchStart ? parseTimeToMinutes(shift.lunchStart) : -1;
  const lEnd = shift.lunchEnd ? parseTimeToMinutes(shift.lunchEnd) : -1;
  for (let m = fromMin; m < toMin; m += 10) {
    if (m < start || m >= end) continue;
    if (lEnd > lStart && m >= lStart && m < lEnd) continue;
    return true;
  }
  return false;
}

/** Texto curto de onde o PJ está cobrindo (cargo ou almoço de alguém). */
function describePjCover(
  row: DayEmployeeSchedule,
  all: DayEmployeeSchedule[],
  cargos: Cargo[]
): string | null {
  if (row.coversCargoId) {
    const name =
      cargos.find((c) => c.id === row.coversCargoId)?.name ?? 'outro cargo';
    return `Cobre: ${name}`;
  }
  if (row.employee.contractType !== 'PJ' || !row.shift || row.isOff) {
    return null;
  }
  const covered: string[] = [];
  for (const other of all) {
    if (other.employee.id === row.employee.id) continue;
    if (!other.shift?.lunchStart || !other.shift?.lunchEnd) continue;
    if (other.cargo.id !== row.cargo.id) continue;
    const ls = parseTimeToMinutes(other.shift.lunchStart);
    const le = parseTimeToMinutes(other.shift.lunchEnd);
    if (le <= ls) continue;
    // Só conta se este PJ está trabalhando durante o almoço do outro
    if (isWorkingDuringInterval(row.shift, ls, le)) {
      covered.push(other.employee.name);
    }
  }
  if (covered.length === 0) return null;
  return `Cobre almoço de ${covered.join(', ')}`;
}

function snap15(min: number): number {
  return Math.round(min / 15) * 15;
}

interface DragState {
  empId: string;
  mode: 'move' | 'resize-start' | 'resize-end';
  startX: number;
  trackWidth: number;
  origShift: ShiftWindow;
  previewShift: ShiftWindow;
  moved: boolean;
}

export const DailyTimeline: React.FC<DailyTimelineProps> = ({
  monthIndex,
  analysis,
  store,
  cargos,
  selectedSetorId,
  mode,
  onPrevDay,
  onNextDay,
  onEditEmployee,
  onToggleDayOff,
  onUpdateDayShift,
  onAssignPjShift,
  onQuickCoverPj,
}) => {
  const visibleCargos =
    selectedSetorId === 'all'
      ? cargos
      : cargos.filter((c) => c.setorId === selectedSetorId);

  // Farmacêutico (PJ) no final da lista; demais cargos na ordem cadastrada
  const timelineSections: {
    key: string;
    name: string;
    color: string;
    rows: DayEmployeeSchedule[];
    gapName?: string;
  }[] = visibleCargos
    .slice()
    .sort((a, b) => {
      const aFarma = /farmac|farma/i.test(a.name) || /farma/i.test(a.id) ? 1 : 0;
      const bFarma = /farmac|farma/i.test(b.name) || /farma/i.test(b.id) ? 1 : 0;
      return aFarma - bFarma;
    })
    .map((cargo) => {
      const rows = analysis.schedules
        .filter((s) => s.cargo.id === cargo.id)
        .slice()
        .sort((a, b) => {
          const aPj = a.employee.contractType === 'PJ' ? 1 : 0;
          const bPj = b.employee.contractType === 'PJ' ? 1 : 0;
          if (aPj !== bPj) return aPj - bPj;
          const aStart = a.shift
            ? parseTimeToMinutes(a.shift.start)
            : Number.MAX_SAFE_INTEGER;
          const bStart = b.shift
            ? parseTimeToMinutes(b.shift.start)
            : Number.MAX_SAFE_INTEGER;
          if (aStart !== bStart) return aStart - bStart;
          return a.employee.name.localeCompare(b.employee.name, 'pt-BR');
        });
      return {
        key: cargo.id,
        name: cargo.name,
        color: cargo.color,
        rows,
        gapName: cargo.name,
      };
    })
    .filter(
      (s) =>
        s.rows.length > 0 ||
        analysis.criticalGaps.some((g) => g.cargoName === s.gapName)
    );

  const [dragState, setDragState] = useState<DragState | null>(null);
  const trackRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const computeNewShift = (
    orig: ShiftWindow,
    dragMode: DragState['mode'],
    deltaMin: number
  ): ShiftWindow => {
    const oStart = parseTimeToMinutes(orig.start);
    const oEnd = parseTimeToMinutes(orig.end);
    const hasLunch = Boolean(orig.lunchStart && orig.lunchEnd);
    const oLStart = hasLunch ? parseTimeToMinutes(orig.lunchStart) : oEnd;
    const oLEnd = hasLunch ? parseTimeToMinutes(orig.lunchEnd) : oEnd;

    if (dragMode === 'move') {
      const dur = oEnd - oStart;
      let newStart = snap15(oStart + deltaMin);
      newStart = Math.max(START_MIN, Math.min(END_MIN - dur, newStart));
      const actualDelta = newStart - oStart;
      return {
        start: formatMinutesToTime(newStart),
        lunchStart: hasLunch ? formatMinutesToTime(oLStart + actualDelta) : '',
        lunchEnd: hasLunch ? formatMinutesToTime(oLEnd + actualDelta) : '',
        end: formatMinutesToTime(oEnd + actualDelta),
      };
    }

    if (dragMode === 'resize-start') {
      const maxStart = hasLunch ? oLStart - 60 : oEnd - 60;
      let newStart = snap15(oStart + deltaMin);
      newStart = Math.max(START_MIN, Math.min(maxStart, newStart));
      return {
        ...orig,
        start: formatMinutesToTime(newStart),
      };
    }

    // resize-end
    const minEnd = hasLunch ? oLEnd + 60 : oStart + 60;
    let newEnd = snap15(oEnd + deltaMin);
    newEnd = Math.max(minEnd, Math.min(END_MIN, newEnd));
    return {
      ...orig,
      end: formatMinutesToTime(newEnd),
    };
  };

  const handlePointerDown = (
    e: React.PointerEvent,
    empId: string,
    origShift: ShiftWindow,
    dragMode: DragState['mode']
  ) => {
    e.stopPropagation();
    const trackEl = trackRefs.current[empId];
    if (!trackEl) return;
    const rect = trackEl.getBoundingClientRect();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    setDragState({
      empId,
      mode: dragMode,
      startX: e.clientX,
      trackWidth: Math.max(100, rect.width),
      origShift,
      previewShift: origShift,
      moved: false,
    });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragState) return;
    const dx = e.clientX - dragState.startX;
    const deltaMin = (dx / dragState.trackWidth) * SPAN_MIN;
    const nextShift = computeNewShift(
      dragState.origShift,
      dragState.mode,
      deltaMin
    );
    setDragState((prev) =>
      prev
        ? {
            ...prev,
            previewShift: nextShift,
            moved: prev.moved || Math.abs(dx) > 3,
          }
        : null
    );
  };

  const handlePointerUp = () => {
    if (!dragState) return;
    if (
      dragState.moved &&
      (dragState.previewShift.start !== dragState.origShift.start ||
        dragState.previewShift.end !== dragState.origShift.end)
    ) {
      onUpdateDayShift(dragState.empId, analysis.day, dragState.previewShift);
    }
    setDragState(null);
  };

  return (
    <div className="space-y-3">
      {/* Day Header + Alert Badges */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 mr-1">
            <button
              onClick={onPrevDay}
              className="p-1 rounded-md hover:bg-slate-200/70 text-slate-500"
              aria-label="Dia anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h2 className="text-sm font-bold text-slate-900">
              {WEEKDAY_NAMES[analysis.dayOfWeek]}, {analysis.day} de{' '}
              {MONTH_NAMES[monthIndex].toLowerCase()}
            </h2>
            <button
              onClick={onNextDay}
              className="p-1 rounded-md hover:bg-slate-200/70 text-slate-500"
              aria-label="Próximo dia"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <span className="text-xs text-slate-500 font-medium mr-1">
            Loja {analysis.effectiveOpenTime}–{analysis.effectiveCloseTime}
            {analysis.isHoliday
              ? ' (Feriado)'
              : analysis.dayOfWeek === 6
              ? ' (Sábado)'
              : ''}
          </span>

          {analysis.criticalGaps.map((cg) => {
            const cargoObj = cargos.find((c) => c.name === cg.cargoName);
            const firstStart = cg.intervals[0]?.startMin ?? 8 * 60;
            const lastEnd =
              cg.intervals[cg.intervals.length - 1]?.endMin ?? 21 * 60;
            return (
              <span
                key={cg.cargoName}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-red-600 text-white"
              >
                <AlertTriangle className="w-3 h-3" />
                Loja aberta sem {cg.cargoName.toLowerCase()}:{' '}
                {cg.intervals.map((i) => i.label).join(' · ')}
                <button
                  type="button"
                  onClick={() =>
                    onQuickCoverPj({
                      day: analysis.day,
                      cargoId: cargoObj?.id,
                      startMin: firstStart,
                      endMin: lastEnd,
                      reason: `Sem ${cg.cargoName.toLowerCase()}: ${cg.intervals
                        .map((i) => i.label)
                        .join(' · ')}`,
                    })
                  }
                  className="ml-1 px-1.5 py-0.5 rounded bg-white text-red-700 hover:bg-red-50 text-[10px] font-bold transition-colors"
                >
                  + Cobrir com PJ
                </button>
              </span>
            );
          })}

          {analysis.lunchAloneAlerts.map((la) => (
            <span
              key={la.cargoName}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-orange-50 text-orange-900 border border-orange-200"
            >
              <Clock className="w-3 h-3 text-orange-600" />
              Almoço deixa {la.cargoName} descoberto:{' '}
              {la.intervals.map((i) => i.label).join(' · ')}
            </span>
          ))}

          {analysis.belowMinIntervals.length > 0 && (() => {
            const firstStart =
              analysis.belowMinIntervals[0]?.startMin ?? 8 * 60;
            const lastEnd =
              analysis.belowMinIntervals[
                analysis.belowMinIntervals.length - 1
              ]?.endMin ?? 21 * 60;
            return (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-amber-400/90 text-amber-950">
                <AlertTriangle className="w-3 h-3" />
                Abaixo do mínimo de pessoas:{' '}
                {analysis.belowMinIntervals.map((i) => i.label).join(' · ')}
                <button
                  type="button"
                  onClick={() =>
                    onQuickCoverPj({
                      day: analysis.day,
                      startMin: firstStart,
                      endMin: lastEnd,
                      reason: `Abaixo do mínimo: ${analysis.belowMinIntervals
                        .map((i) => i.label)
                        .join(' · ')}`,
                    })
                  }
                  className="ml-1 px-1.5 py-0.5 rounded bg-amber-950 text-white hover:bg-amber-900 text-[10px] font-bold transition-colors"
                >
                  + Cobrir com PJ
                </button>
              </span>
            );
          })()}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 font-medium">
          <span className="text-slate-400">Cores = turno:</span>
          {(Object.keys(TURNO_BAR) as WorkTurno[]).map((key) => (
            <span key={key} className="inline-flex items-center gap-1.5">
              <span
                className="w-3 h-2.5 rounded-sm border"
                style={{
                  backgroundColor: TURNO_BAR[key].fill,
                  borderColor: TURNO_BAR[key].border,
                }}
              />
              {TURNO_BAR[key].label}
            </span>
          ))}
          <span className="text-slate-400 hidden sm:inline">
            · arraste a barra ou as bordas para ajustar
          </span>
        </div>
      </div>

      {/* Relatório de almoço — só leitura, não altera horários */}
      {analysis.lunchReport && (
        <div
          className={`rounded-xl border p-3 ${
            analysis.lunchReport.hasIntercorrencia
              ? 'border-orange-300 bg-orange-50/80'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Almoço do dia
              </div>
              <div className="text-sm font-bold text-slate-800">
                Pico de {analysis.lunchReport.peakAtLunch} pessoa
                {analysis.lunchReport.peakAtLunch === 1 ? '' : 's'} em almoço
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                analysis.lunchReport.hasIntercorrencia
                  ? 'bg-orange-600 text-white'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {analysis.lunchReport.hasIntercorrencia
                ? 'Intercorrência / risco de falta'
                : 'Sem falta de cargo no almoço'}
            </span>
          </div>

          {analysis.lunchReport.concurrentLunches.length > 0 && (
            <div className="space-y-1 mb-2">
              <div className="text-[11px] font-semibold text-slate-600">
                Quem almoça junto
              </div>
              {analysis.lunchReport.concurrentLunches.map((iv) => (
                <div
                  key={`${iv.label}-${iv.peopleCount}`}
                  className="text-[11px] text-slate-700 flex flex-wrap gap-x-1.5"
                >
                  <span className="font-mono font-semibold text-slate-900">
                    {iv.label}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span>
                    {iv.peopleCount} pessoa{iv.peopleCount === 1 ? '' : 's'}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span>{iv.names.join(', ')}</span>
                </div>
              ))}
            </div>
          )}

          {analysis.lunchReport.coverageRisks.length > 0 ? (
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-orange-800">
                Cargos obrigatórios descobertos no almoço
              </div>
              {analysis.lunchReport.coverageRisks.map((r) => (
                <div
                  key={r.cargoName}
                  className="text-[11px] text-orange-950 flex flex-wrap gap-x-1.5"
                >
                  <span className="font-bold">{r.cargoName}</span>
                  <span className="text-orange-400">·</span>
                  <span>
                    {r.intervals.map((i) => i.label).join(' · ')}
                  </span>
                  {r.atLunchNames.length > 0 && (
                    <>
                      <span className="text-orange-400">·</span>
                      <span className="text-orange-800/80">
                        em almoço: {r.atLunchNames.join(', ')}
                      </span>
                    </>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-slate-500">
              Nenhuma função obrigatória fica sem cobertura só por causa do
              almoço neste dia.
            </p>
          )}
        </div>
      )}

      {/* Role Groups Timeline */}
      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 select-none overflow-x-auto">
        {timelineSections.map((section) => {
          const rows = section.rows;
          const workingCount = rows.filter(
            (r) => !r.isOff && (!r.isPjFlexible || r.shift !== null)
          ).length;
          const cargoGap = section.gapName
            ? analysis.criticalGaps.find((g) => g.cargoName === section.gapName)
            : undefined;

          return (
            <div
              key={section.key}
              className="p-3 sm:p-4 min-w-[720px]"
            >
              {/* Role Header + Gap Bar */}
              <div className="flex items-center gap-3 mb-2.5">
                <div className="w-44 sm:w-56 lg:w-64 shrink-0 flex items-center gap-2">
                  <span
                    className="w-1 h-4 rounded-full"
                    style={{ backgroundColor: section.color }}
                  />
                  <span className="text-xs font-bold text-slate-900">
                    {section.name}
                  </span>
                  <span className="text-[11px] text-slate-400 font-medium">
                    {workingCount} de {rows.length}
                  </span>
                </div>

                {/* Role-level gap indicator bar */}
                <div className="flex-1 relative h-3">
                  {cargoGap?.intervals.map((iv, idx) => {
                    const left = pct(iv.startMin);
                    const width = pct(iv.endMin) - left;
                    return (
                      <div
                        key={idx}
                        style={{ left: `${left}%`, width: `${width}%` }}
                        className="absolute top-1 h-1.5 rounded-full bg-red-600"
                        title={`Sem ${section.name.toLowerCase()}: ${iv.label}`}
                      />
                    );
                  })}
                  {cargoGap && cargoGap.intervals.length > 0 && (
                    <span
                      style={{
                        left: `${Math.min(
                          85,
                          pct(
                            cargoGap.intervals[cargoGap.intervals.length - 1]
                              .endMin
                          ) + 1
                        )}%`,
                      }}
                      className="absolute -top-0.5 text-[10px] font-semibold text-red-600 whitespace-nowrap"
                    >
                      sem {section.name.toLowerCase()}
                    </span>
                  )}
                </div>
              </div>

              {/* Employee Rows */}
              {rows.length === 0 ? (
                <div className="text-xs text-slate-400 pl-3 py-1">
                  Nenhum funcionário cadastrado neste cargo.
                </div>
              ) : (
                <div className="space-y-2">
                  {rows.map((row) => {
                    const emp = row.employee;
                    const isPJ = emp.contractType === 'PJ';
                    const isDraggingThis = dragState?.empId === emp.id;
                    const activeShift = isDraggingThis
                      ? dragState.previewShift
                      : row.shift;
                    const activeWorkedMin = isDraggingThis
                      ? getWorkedMinutes(activeShift)
                      : row.workedMinutes;

                    const shiftParts = formatShiftParts(activeShift);
                    const cover = describePjCover(
                      row,
                      analysis.schedules,
                      cargos
                    );

                    return (
                      <div
                        key={emp.id}
                        className="flex items-start sm:items-center gap-2 sm:gap-3 group min-h-[36px]"
                      >
                        {/* Employee Label */}
                        <div className="w-44 sm:w-56 lg:w-64 shrink-0 pr-1">
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="text-[11px] text-slate-400 w-3 text-right shrink-0">
                              {!row.isOff && !row.isPjFlexible
                                ? emp.shiftCode
                                : ''}
                            </span>
                            <span
                              className={`text-xs truncate ${
                                row.isOff
                                  ? 'text-slate-400'
                                  : 'text-slate-800 font-medium'
                              }`}
                              title={emp.name}
                            >
                              {emp.name}
                            </span>
                            {emp.isCoringa && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-600 text-white shrink-0">
                                Coringa
                              </span>
                            )}
                            {isPJ ? (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 shrink-0">
                                PJ
                              </span>
                            ) : (
                              <span className="text-[9px] font-medium px-1 py-0.5 rounded bg-slate-100 text-slate-500 shrink-0">
                                {emp.isSimulatedHire ? 'Novo 5x2' : mode}
                              </span>
                            )}
                            {!emp.isSimulatedHire && (
                              <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition-opacity ml-auto shrink-0">
                                {!row.isOff && activeShift && (
                                  <button
                                    onClick={() =>
                                      onToggleDayOff(emp.id, analysis.day)
                                    }
                                    className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-amber-600"
                                    title="Dar folga neste dia"
                                  >
                                    <UserMinus className="w-3 h-3" />
                                  </button>
                                )}
                                <button
                                  onClick={() => onEditEmployee(emp)}
                                  className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700"
                                  title="Editar funcionário"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                          {shiftParts && !row.isOff && (
                            <div
                              className="pl-4 text-[10px] font-mono text-slate-500 leading-tight truncate"
                              title={shiftParts.full}
                            >
                              E {shiftParts.entrada}
                              {shiftParts.almoco
                                ? ` · A ${shiftParts.almoco}`
                                : ''}
                              {` · S ${shiftParts.saida}`}
                            </div>
                          )}
                          {cover && (
                            <div className="pl-4 flex flex-wrap gap-1 mt-0.5">
                              <span
                                className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200"
                                title={cover}
                              >
                                {cover}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Timeline Bar Area */}
                        <div
                          ref={(el) => {
                            trackRefs.current[emp.id] = el;
                          }}
                          className="flex-1 relative h-6 flex items-center"
                        >
                          {row.isPjFlexible && !activeShift ? (
                            <div className="w-full flex items-center justify-between px-3 py-1 rounded-md border border-dashed border-purple-300 bg-purple-50/50 text-[11px] text-purple-700">
                              <span className="flex items-center gap-1.5">
                                <Sparkles className="w-3 h-3" />
                                Sem horário fixo (PJ flexível
                                {emp.pjAvailability
                                  ? ` · ${emp.pjAvailability}`
                                  : ''}
                                )
                              </span>
                              <button
                                onClick={() => onAssignPjShift(emp, analysis.day)}
                                className="text-[10px] font-semibold px-2 py-0.5 rounded bg-purple-600 text-white hover:bg-purple-700 transition-colors"
                              >
                                + Alocar turno hoje
                              </button>
                            </div>
                          ) : row.isOff ? (
                            <div
                              onClick={() => {
                                if (row.absenceReason === 'ferias') return;
                                if (!emp.isSimulatedHire) {
                                  onToggleDayOff(emp.id, analysis.day);
                                }
                              }}
                              className={`w-full h-5 rounded flex items-center ${
                                row.absenceReason === 'ferias'
                                  ? 'cursor-default'
                                  : 'cursor-pointer'
                              }`}
                              title={
                                row.absenceReason === 'ferias'
                                  ? 'Férias (somente pelo período)'
                                  : 'Clique para escalar este colaborador hoje'
                              }
                            >
                              <div
                                className={`w-[10%] h-full rounded-l ${
                                  row.absenceReason === 'ferias'
                                    ? 'bg-amber-200'
                                    : 'hatched-bg'
                                }`}
                              />
                              <span
                                className={`px-2 text-[11px] font-medium ${
                                  row.absenceReason === 'ferias'
                                    ? 'text-amber-800'
                                    : 'text-slate-400'
                                }`}
                              >
                                {row.absenceReason === 'ferias'
                                  ? 'Férias'
                                  : 'Folga (clique para escalar)'}
                              </span>
                              <div
                                className={`flex-1 h-full rounded-r ${
                                  row.absenceReason === 'ferias'
                                    ? 'bg-amber-200'
                                    : 'hatched-bg'
                                }`}
                              />
                            </div>
                          ) : activeShift ? (
                            <div className="w-full h-6 relative">
                              {/* Pre-shift hatched */}
                              <div
                                style={{
                                  left: '0%',
                                  width: `${pct(
                                    parseTimeToMinutes(activeShift.start)
                                  )}%`,
                                }}
                                className="absolute top-0.5 h-5 hatched-bg rounded-l opacity-60 pointer-events-none"
                              />

                              {(() => {
                                const sMin = parseTimeToMinutes(
                                  activeShift.start
                                );
                                const eMin = parseTimeToMinutes(
                                  activeShift.end
                                );
                                const lStart = activeShift.lunchStart
                                  ? parseTimeToMinutes(activeShift.lunchStart)
                                  : eMin;
                                const lEnd = activeShift.lunchEnd
                                  ? parseTimeToMinutes(activeShift.lunchEnd)
                                  : eMin;

                                const hasLunch =
                                  Boolean(
                                    activeShift.lunchStart &&
                                      activeShift.lunchEnd
                                  ) && lEnd > lStart;

                                const b1Left = pct(sMin);
                                const b1Width =
                                  pct(hasLunch ? lStart : eMin) - b1Left;

                                const b2Left = pct(lEnd);
                                const b2Width = pct(eMin) - b2Left;

                                const canDrag = !emp.isSimulatedHire;
                                const barTurno = resolveBarTurno(
                                  emp,
                                  activeShift,
                                  store
                                );
                                const barColors = emp.isCoringa
                                  ? CORINGA_BAR
                                  : TURNO_BAR[barTurno];

                                return (
                                  <>
                                    {/* Block 1 (draggable) */}
                                    <div
                                      onPointerDown={(e) =>
                                        canDrag &&
                                        handlePointerDown(
                                          e,
                                          emp.id,
                                          activeShift,
                                          'move'
                                        )
                                      }
                                      onPointerMove={handlePointerMove}
                                      onPointerUp={handlePointerUp}
                                      style={{
                                        left: `${b1Left}%`,
                                        width: `${Math.max(2, b1Width)}%`,
                                        backgroundColor: barColors.fill,
                                        borderColor: isDraggingThis
                                          ? '#2563EB'
                                          : barColors.border,
                                      }}
                                      className={`absolute top-0.5 h-5 rounded-md border flex items-center px-1.5 text-[10px] font-semibold text-slate-800 whitespace-nowrap overflow-hidden ${
                                        canDrag
                                          ? 'cursor-grab active:cursor-grabbing'
                                          : ''
                                      } ${isDraggingThis ? 'ring-2 ring-blue-500/40 z-20' : ''}`}
                                    >
                                      {/* Left resize handle */}
                                      {canDrag && (
                                        <div
                                          onPointerDown={(e) =>
                                            handlePointerDown(
                                              e,
                                              emp.id,
                                              activeShift,
                                              'resize-start'
                                            )
                                          }
                                          onPointerMove={handlePointerMove}
                                          onPointerUp={handlePointerUp}
                                          className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-blue-500/30"
                                          title="Arraste para ajustar entrada"
                                        />
                                      )}
                                      <GripVertical className="w-2.5 h-2.5 text-slate-500/60 mr-0.5 shrink-0" />
                                      <span>
                                        {activeShift.start}–
                                        {hasLunch
                                          ? activeShift.lunchStart
                                          : activeShift.end}
                                      </span>
                                      {/* Right resize handle if no lunch */}
                                      {canDrag && !hasLunch && (
                                        <div
                                          onPointerDown={(e) =>
                                            handlePointerDown(
                                              e,
                                              emp.id,
                                              activeShift,
                                              'resize-end'
                                            )
                                          }
                                          onPointerMove={handlePointerMove}
                                          onPointerUp={handlePointerUp}
                                          className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-blue-500/30"
                                          title="Arraste para ajustar saída"
                                        />
                                      )}
                                    </div>

                                    {hasLunch && (
                                      <>
                                        {/* Lunch window label */}
                                        <div
                                          style={{
                                            left: `${pct(lStart)}%`,
                                            width: `${Math.max(
                                              3,
                                              pct(lEnd) - pct(lStart)
                                            )}%`,
                                          }}
                                          className="absolute top-0 h-6 flex flex-col items-center justify-center pointer-events-none z-10"
                                          title={`Almoço ${activeShift.lunchStart}–${activeShift.lunchEnd}`}
                                        >
                                          <div className="w-full border-t border-dashed border-amber-500/80" />
                                          <span className="text-[8px] sm:text-[9px] font-bold text-amber-700 bg-white/90 px-0.5 rounded whitespace-nowrap leading-none -mt-0.5">
                                            A {activeShift.lunchStart}–
                                            {activeShift.lunchEnd}
                                          </span>
                                        </div>
                                        {/* Block 2 (draggable) */}
                                        <div
                                          onPointerDown={(e) =>
                                            canDrag &&
                                            handlePointerDown(
                                              e,
                                              emp.id,
                                              activeShift,
                                              'move'
                                            )
                                          }
                                          onPointerMove={handlePointerMove}
                                          onPointerUp={handlePointerUp}
                                          style={{
                                            left: `${b2Left}%`,
                                            width: `${Math.max(2, b2Width)}%`,
                                            backgroundColor: barColors.fill,
                                            borderColor: isDraggingThis
                                              ? '#2563EB'
                                              : barColors.border,
                                          }}
                                          className={`absolute top-0.5 h-5 rounded-md border flex items-center px-2 text-[10px] font-semibold text-slate-800 whitespace-nowrap overflow-hidden ${
                                            canDrag
                                              ? 'cursor-grab active:cursor-grabbing'
                                              : ''
                                          } ${isDraggingThis ? 'ring-2 ring-blue-500/40 z-20' : ''}`}
                                        >
                                          <span>
                                            {activeShift.lunchEnd}–
                                            {activeShift.end}
                                          </span>
                                          {/* Right resize handle */}
                                          {canDrag && (
                                            <div
                                              onPointerDown={(e) =>
                                                handlePointerDown(
                                                  e,
                                                  emp.id,
                                                  activeShift,
                                                  'resize-end'
                                                )
                                              }
                                              onPointerMove={handlePointerMove}
                                              onPointerUp={handlePointerUp}
                                              className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-blue-500/30"
                                              title="Arraste para ajustar saída"
                                            />
                                          )}
                                        </div>
                                      </>
                                    )}

                                    {/* Duration */}
                                    <span
                                      style={{
                                        left: `${pct(eMin) + 0.8}%`,
                                      }}
                                      className="absolute top-1 text-[10px] font-medium text-slate-500 whitespace-nowrap pointer-events-none"
                                    >
                                      {formatMinutesToDuration(activeWorkedMin)}
                                      {row.isOvertime && (
                                        <span className="ml-1 text-amber-600 font-bold">
                                          HE
                                        </span>
                                      )}
                                    </span>
                                  </>
                                );
                              })()}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
