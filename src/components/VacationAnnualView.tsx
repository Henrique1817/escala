import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CalendarPlus,
  GanttChart,
  GripVertical,
  Search,
  ShieldAlert,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import type {
  Cargo,
  Employee,
  Setor,
  StoreConfig,
  VacationPeriod,
} from '../types/schedule';
import {
  MoveBounds,
  accrualStatuses,
  addDays,
  clampStart,
  conflictDays,
  diffDays,
  formatBr,
  holidayOn,
  mandatoryForYear,
  monthShort,
  moveBounds,
  primaryAccrualStatus,
  resolvePeriodAccruals,
} from '../domain/vacationRules';
import { makeVacationPeriod } from '../domain/vacations';
import { findEmployeeForKey, planForStore } from '../data/vacationReports';
import { MONTH_NAMES } from '../utils/time';
import { personColor } from '../utils/personColors';
import {
  VacationEditorModal,
  VacationEditorTarget,
} from './VacationEditorModal';
import { VacationTimelineView } from './VacationTimelineView';

interface VacationAnnualViewProps {
  year: number;
  store: StoreConfig;
  employees: Employee[];
  cargos: Cargo[];
  setores: Setor[];
  selectedSetorId?: string;
  selectedEmployeeId?: string;
  vacationPeriods: VacationPeriod[];
  onChangeVacations: (periods: VacationPeriod[]) => void;
}

type VacationViewMode = 'timeline' | 'calendar' | 'table';
type RosterFilter = 'all' | 'mandatory' | 'mandatory_pending' | 'optional';

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

function isoOf(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function shortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts[0]} ${parts[1][0]}.`;
}

interface WeekCell {
  iso: string | null;
  day: number | null;
}

function buildMonthWeeks(year: number, monthIndex: number): WeekCell[][] {
  const firstDow = new Date(year, monthIndex, 1).getDay();
  const dim = daysInMonth(year, monthIndex);
  const cells: WeekCell[] = [];
  for (let i = 0; i < firstDow; i++) cells.push({ iso: null, day: null });
  for (let d = 1; d <= dim; d++) {
    cells.push({ iso: isoOf(year, monthIndex, d), day: d });
  }
  while (cells.length % 7 !== 0) cells.push({ iso: null, day: null });
  const weeks: WeekCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

interface WeekSegment {
  period: VacationPeriod;
  startCol: number;
  spanCols: number;
  isStart: boolean;
  isEnd: boolean;
  track: number;
  startIso: string;
}

function layoutWeekSegments(
  week: WeekCell[],
  periods: VacationPeriod[]
): { segments: WeekSegment[]; trackCount: number } {
  const validCells = week
    .map((c, col) => ({ col, iso: c.iso }))
    .filter((x): x is { col: number; iso: string } => x.iso !== null);
  if (!validCells.length) return { segments: [], trackCount: 0 };

  const wStart = validCells[0].iso;
  const wEnd = validCells[validCells.length - 1].iso;

  const overlapping = periods
    .filter((p) => p.startDate <= wEnd && p.endDate >= wStart)
    .sort(
      (a, b) =>
        a.startDate.localeCompare(b.startDate) ||
        a.employeeId.localeCompare(b.employeeId)
    );

  const trackEndCols: number[] = [];
  const segments: WeekSegment[] = [];

  for (const p of overlapping) {
    const first = validCells.find((c) => c.iso >= p.startDate);
    const last = [...validCells].reverse().find((c) => c.iso <= p.endDate);
    if (!first || !last || last.col < first.col) continue;

    let track = trackEndCols.findIndex((endCol) => endCol < first.col);
    if (track === -1) {
      track = trackEndCols.length;
      trackEndCols.push(last.col);
    } else {
      trackEndCols[track] = last.col;
    }

    segments.push({
      period: p,
      startCol: first.col,
      spanCols: last.col - first.col + 1,
      isStart: p.startDate === first.iso,
      isEnd: p.endDate === last.iso,
      track,
      startIso: first.iso,
    });
  }

  return { segments, trackCount: trackEndCols.length };
}

interface DragState {
  periodId: string;
  employeeId: string;
  employeeName: string;
  days: number;
  originStart: string;
  grabOffsetDays: number;
  currentStart: string;
  blocked: string | null;
  bounds: MoveBounds;
  moved: boolean;
  startX: number;
  startY: number;
}

export const VacationAnnualView: React.FC<VacationAnnualViewProps> = ({
  year,
  store,
  employees,
  cargos,
  setores,
  selectedSetorId = 'all',
  selectedEmployeeId = 'all',
  vacationPeriods,
  onChangeVacations,
}) => {
  const [displayYear, setDisplayYear] = useState<number>(
    year < 2027 ? 2027 : year
  );
  const [viewMode, setViewMode] = useState<VacationViewMode>('timeline');
  const [editorTarget, setEditorTarget] = useState<VacationEditorTarget | null>(
    null
  );
  const [focusedEmpId, setFocusedEmpId] = useState<string | null>(null);
  const [rosterQuery, setRosterQuery] = useState('');
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>('all');
  const [drag, setDrag] = useState<DragState | null>(null);
  const [toast, setToast] = useState<{
    tone: 'error' | 'info';
    text: string;
  } | null>(null);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    dragRef.current = drag;
  }, [drag]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const storePeriods = useMemo(
    () =>
      vacationPeriods.filter(
        (p) => p.storeId === store.id && p.status !== 'cancelado'
      ),
    [vacationPeriods, store.id]
  );

  const rosterIds = useMemo(() => {
    const ids = new Set(employees.map((e) => e.id));
    for (const p of storePeriods) ids.add(p.employeeId);
    return [...ids];
  }, [employees, storePeriods]);

  const empById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
  );

  const setorById = useMemo(
    () => new Map(setores.map((s) => [s.id, s])),
    [setores]
  );

  const employeeRows = useMemo(() => {
    const refIso = `${displayYear}-01-01`;
    return employees
      .map((emp) => {
        const statuses = accrualStatuses(emp, storePeriods);
        const primary = primaryAccrualStatus(statuses, refIso);
        const mandatory = mandatoryForYear(statuses, displayYear);
        const myPeriods = storePeriods
          .filter((p) => p.employeeId === emp.id)
          .sort((a, b) => a.startDate.localeCompare(b.startDate));
        const groupNames = (store.vacationRules?.groups ?? [])
          .filter((g) => g.employeeIds.includes(emp.id))
          .map((g) => g.name);
        return {
          emp,
          statuses,
          primary,
          mandatory,
          myPeriods,
          groupNames,
          setor: setorById.get(emp.setorId),
        };
      })
      .sort((a, b) => {
        const da = a.primary?.deadline ?? '9999-12-31';
        const db = b.primary?.deadline ?? '9999-12-31';
        return da.localeCompare(db) || a.emp.name.localeCompare(b.emp.name);
      });
  }, [employees, storePeriods, displayYear, store.vacationRules, setorById]);

  const filteredRows = useMemo(() => {
    const q = rosterQuery.trim().toLowerCase();
    return employeeRows.filter((r) => {
      if (selectedSetorId !== 'all' && r.emp.setorId !== selectedSetorId) {
        return false;
      }
      if (selectedEmployeeId !== 'all' && r.emp.id !== selectedEmployeeId) {
        return false;
      }
      if (q) {
        const hay =
          `${r.emp.name} ${r.setor?.name ?? ''} ${r.groupNames.join(' ')} ${(r.emp.vacationPrefs?.tags ?? []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (rosterFilter === 'mandatory') {
        return r.mandatory.isMandatory;
      }
      if (rosterFilter === 'mandatory_pending') {
        return r.mandatory.isMandatory && r.mandatory.pendingDays > 0;
      }
      if (rosterFilter === 'optional') {
        return !r.mandatory.isMandatory;
      }
      return true;
    });
  }, [
    employeeRows,
    rosterQuery,
    rosterFilter,
    displayYear,
    selectedSetorId,
    selectedEmployeeId,
  ]);

  const filteredEmployees = useMemo(
    () => filteredRows.map((r) => r.emp),
    [filteredRows]
  );

  const filteredEmpIds = useMemo(
    () => new Set(filteredEmployees.map((e) => e.id)),
    [filteredEmployees]
  );

  // Periods shown on the Calendar view (filtered + live drag preview)
  const calendarPeriods = useMemo(() => {
    const base = storePeriods.filter((p) => filteredEmpIds.has(p.employeeId));
    if (!drag || !drag.moved) return base;
    return base.map((p) =>
      p.id === drag.periodId
        ? {
            ...p,
            startDate: drag.currentStart,
            endDate: addDays(drag.currentStart, drag.days - 1),
          }
        : p
    );
  }, [storePeriods, filteredEmpIds, drag]);

  const yearStart = `${displayYear}-01-01`;
  const yearEnd = `${displayYear}-12-31`;

  const conflictsByDay = useMemo(
    () =>
      conflictDays(
        store,
        employees,
        cargos,
        calendarPeriods,
        yearStart,
        yearEnd
      ),
    [store, employees, cargos, calendarPeriods, yearStart, yearEnd]
  );

  const activeBounds = useMemo((): {
    employeeId: string;
    deadline: string | null;
    earliest: string | null;
  } | null => {
    if (drag) {
      return {
        employeeId: drag.employeeId,
        deadline: drag.bounds.deadline,
        earliest: drag.bounds.earliest,
      };
    }
    if (focusedEmpId) {
      const row = employeeRows.find((r) => r.emp.id === focusedEmpId);
      if (row?.primary) {
        return {
          employeeId: focusedEmpId,
          deadline: row.primary.deadline,
          earliest: row.primary.earliest,
        };
      }
    }
    return null;
  }, [drag, focusedEmpId, employeeRows]);

  const handleMovePeriod = (
    periodId: string,
    newStart: string,
    newEnd: string,
    info: { employeeName: string; blocked: string | null }
  ) => {
    const cur = vacationPeriods.find((p) => p.id === periodId);
    if (cur && cur.startDate !== newStart) {
      onChangeVacations(
        vacationPeriods.map((p) =>
          p.id === periodId ? { ...p, startDate: newStart, endDate: newEnd } : p
        )
      );
      if (info.blocked) {
        setToast({ tone: 'error', text: `${info.employeeName}: ${info.blocked}` });
      } else {
        setToast({
          tone: 'info',
          text: `${info.employeeName} movido para ${formatBr(newStart)} → ${formatBr(newEnd)}`,
        });
      }
    } else if (info.blocked) {
      setToast({ tone: 'error', text: `${info.employeeName}: ${info.blocked}` });
    }
  };

  // Calendar snake drag listeners
  useEffect(() => {
    if (!drag) return;

    const handleMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur) return;
      const dist = Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY);
      const moved = cur.moved || dist >= 5;

      const el = document.elementFromPoint(e.clientX, e.clientY);
      const cell = el?.closest?.('[data-iso-day]') as HTMLElement | null;
      const hoveredIso = cell?.getAttribute('data-iso-day');
      if (!hoveredIso) {
        if (moved !== cur.moved) {
          setDrag((prev) => (prev ? { ...prev, moved } : null));
        }
        return;
      }

      const proposed = addDays(hoveredIso, -cur.grabOffsetDays);
      const clamped = clampStart(proposed, cur.bounds);

      if (
        moved !== cur.moved ||
        clamped.start !== cur.currentStart ||
        clamped.blocked !== cur.blocked
      ) {
        setDrag((prev) =>
          prev
            ? {
                ...prev,
                moved,
                currentStart: clamped.start,
                blocked: clamped.blocked,
              }
            : null
        );
      }
    };

    const handleUp = () => {
      const cur = dragRef.current;
      setDrag(null);
      if (!cur) return;

      if (!cur.moved) {
        setEditorTarget({ mode: 'edit', periodId: cur.periodId });
        return;
      }

      handleMovePeriod(
        cur.periodId,
        cur.currentStart,
        addDays(cur.currentStart, cur.days - 1),
        { employeeName: cur.employeeName, blocked: cur.blocked }
      );
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrag(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('keydown', handleKey);
    };
  }, [Boolean(drag), onChangeVacations, vacationPeriods]);

  const startCalendarDrag = (e: React.PointerEvent, seg: WeekSegment) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();

    const p = seg.period;
    const emp = empById.get(p.employeeId);
    const accrualMap = emp
      ? resolvePeriodAccruals(emp, storePeriods)
      : new Map<string, string | null>();
    const accId = p.accrualId ?? accrualMap.get(p.id) ?? undefined;
    const accrual = emp?.vacationAccruals?.find((a) => a.id === accId);
    const bounds = moveBounds(emp, p, accrual, storePeriods);

    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const ratio =
      rect.width > 0
        ? Math.max(0, Math.min(0.999, (e.clientX - rect.left) / rect.width))
        : 0;
    const colInSeg = Math.floor(ratio * seg.spanCols);
    const clickedIso = addDays(seg.startIso, colInSeg);
    const grabOffsetDays = Math.max(
      0,
      Math.min(p.days - 1, diffDays(p.startDate, clickedIso))
    );

    setDrag({
      periodId: p.id,
      employeeId: p.employeeId,
      employeeName: emp?.name ?? p.employeeId,
      days: p.days,
      originStart: p.startDate,
      grabOffsetDays,
      currentStart: p.startDate,
      blocked: null,
      bounds,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
    });
  };

  const handleSavePeriod = (saved: VacationPeriod) => {
    const exists = vacationPeriods.some((p) => p.id === saved.id);
    const next = exists
      ? vacationPeriods.map((p) => (p.id === saved.id ? saved : p))
      : [...vacationPeriods, saved];
    onChangeVacations(next);
    setEditorTarget(null);
  };

  const handleDeletePeriod = (periodId: string) => {
    onChangeVacations(vacationPeriods.filter((p) => p.id !== periodId));
    setEditorTarget(null);
  };

  const handleApplyPlan2027 = () => {
    const plan = planForStore(store.id, 2027);
    if (!plan.length) return;

    const existingPlanned = storePeriods.filter(
      (p) => p.status === 'planejado' && p.startDate >= '2027-01-01'
    );
    if (
      existingPlanned.length > 0 &&
      !window.confirm(
        `Substituir os ${existingPlanned.length} bloco(s) planejados de 2027 pela proposta aprovada? (Férias já confirmadas serão mantidas.)`
      )
    ) {
      return;
    }

    const kept = vacationPeriods.filter(
      (p) =>
        p.storeId !== store.id ||
        p.status === 'confirmado' ||
        p.startDate < '2027-01-01'
    );

    const created: VacationPeriod[] = [];
    for (const block of plan) {
      const emp = findEmployeeForKey(employees, block.employeeId, block.nameKey);
      if (!emp) continue;
      created.push(
        makeVacationPeriod({
          employeeId: emp.id,
          storeId: store.id,
          startDate: block.startDate,
          endDate: block.endDate,
          status: 'planejado',
          notes: 'Proposta 2027 aprovada',
        })
      );
    }
    onChangeVacations([...kept, ...created]);
    setDisplayYear(2027);
    setToast({
      tone: 'info',
      text: `${created.length} blocos da proposta 2027 aplicados como planejado.`,
    });
  };

  const avoidMonthsSet = useMemo(
    () => new Set(store.vacationRules?.avoidMonths ?? []),
    [store.vacationRules]
  );

  const countInYear = useMemo(
    () =>
      storePeriods.filter(
        (p) => p.startDate <= yearEnd && p.endDate >= yearStart
      ).length,
    [storePeriods, yearStart, yearEnd]
  );

  const mandatoryStats = useMemo(() => {
    const mandatory = employeeRows.filter((r) => r.mandatory.isMandatory);
    const pending = mandatory.filter((r) => r.mandatory.pendingDays > 0);
    const optional = employeeRows.length - mandatory.length;
    return {
      mandatoryCount: mandatory.length,
      pendingCount: pending.length,
      optionalCount: optional,
    };
  }, [employeeRows]);

  const planAvailable = planForStore(store.id, 2027).length > 0;

  return (
    <div className={`space-y-3 ${drag?.moved ? 'select-none cursor-grabbing' : ''}`}>
      {/* Cabeçalho compacto + barra de modos e filtros */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Férias {displayYear} · {store.name}
              </h2>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                {filteredEmployees.length}/{employees.length} colaboradores
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                {countInYear} bloco(s)
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  mandatoryStats.pendingCount > 0
                    ? 'bg-rose-50 text-rose-700'
                    : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {mandatoryStats.mandatoryCount} obrigatório(s) em {displayYear}
                {mandatoryStats.pendingCount > 0
                  ? ` · ${mandatoryStats.pendingCount} pendente(s)`
                  : ' · todos agendados ✓'}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-500">
                {mandatoryStats.optionalCount} não obrigatório(s)
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2.5 w-4 rounded-sm bg-blue-600" />
                Confirmado
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2.5 w-4 rounded-sm border border-dashed border-blue-600 bg-blue-100" />
                Planejado
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-3 w-0.5 bg-rose-500" />
                Data limite (barreira)
              </span>
              {store.vacationRules?.maxSimultaneousTotal && (
                <span className="rounded bg-blue-50 px-1.5 py-0.5 font-medium text-blue-700">
                  Máx. {store.vacationRules.maxSimultaneousTotal}/vez
                </span>
              )}
              {(store.vacationRules?.groups ?? []).map((g) => (
                <span
                  key={g.id}
                  className="rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700"
                >
                  {g.name}: {g.minGapDays}d livres
                </span>
              ))}
              {store.vacationRules?.avoidMonths?.length ? (
                <span className="rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800">
                  Evitar: {store.vacationRules.avoidMonths.map(monthShort).join('/')}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Ano */}
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              {[2026, 2027, 2028].map((y) => (
                <button
                  key={y}
                  type="button"
                  onClick={() => setDisplayYear(y)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    displayYear === y
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {y}
                </button>
              ))}
            </div>

            {planAvailable && (
              <button
                type="button"
                onClick={handleApplyPlan2027}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Proposta 2027
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setEditorTarget({
                  mode: 'new',
                  date: `${displayYear}-01-04`,
                  employeeId: focusedEmpId ?? undefined,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              Agendar férias
            </button>
          </div>
        </div>

        {/* Linha 2: Troca de visualização + busca e filtros */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          {/* Modo de visualização */}
          <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('timeline')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                viewMode === 'timeline'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <GanttChart className="h-3.5 w-3.5" />
              Timeline
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                viewMode === 'calendar'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Calendário
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Tabela completa
            </button>
          </div>

          {/* Filtros */}
          <div className="flex flex-wrap items-center gap-2">
            {focusedEmpId && viewMode === 'calendar' && (
              <button
                type="button"
                onClick={() => setFocusedEmpId(null)}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
              >
                Destacando: {empById.get(focusedEmpId)?.name}
                <X className="h-3 w-3" />
              </button>
            )}
            <div className="inline-flex flex-wrap rounded-lg bg-slate-100 p-0.5 text-[11px]">
              {(
                [
                  ['all', `Todos (${employeeRows.length})`],
                  ['mandatory', `Obrigatórios ${displayYear} (${mandatoryStats.mandatoryCount})`],
                  [
                    'mandatory_pending',
                    `Pendentes ${displayYear} (${mandatoryStats.pendingCount})`,
                  ],
                  ['optional', `Não obrigatórios (${mandatoryStats.optionalCount})`],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setRosterFilter(k)}
                  className={`rounded-md px-2.5 py-1 font-semibold transition ${
                    rosterFilter === k
                      ? k === 'mandatory_pending'
                        ? 'bg-rose-600 text-white shadow-sm'
                        : k === 'mandatory'
                          ? 'bg-slate-900 text-white shadow-sm'
                          : 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs focus-within:border-blue-400">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <input
                value={rosterQuery}
                onChange={(e) => setRosterQuery(e.target.value)}
                placeholder="Buscar colaborador ou setor..."
                className="w-44 bg-transparent outline-none placeholder:text-slate-400"
              />
              {rosterQuery && (
                <button
                  type="button"
                  onClick={() => setRosterQuery('')}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </label>
          </div>
        </div>
      </div>

      {/* MODO 1: TIMELINE / GANTT (Padrão grande escala) */}
      {viewMode === 'timeline' && (
        <VacationTimelineView
          year={displayYear}
          store={store}
          employees={filteredEmployees}
          allStoreEmployees={employees}
          cargos={cargos}
          setores={setores}
          periods={storePeriods}
          rosterIds={rosterIds}
          onMovePeriod={handleMovePeriod}
          onOpenEditor={setEditorTarget}
        />
      )}

      {/* MODO 2: TABELA COMPLETA */}
      {viewMode === 'table' && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Colaborador</th>
                  <th className="px-3 py-2.5">Obrigatório {displayYear}?</th>
                  <th className="px-3 py-2.5">Admissão</th>
                  <th className="px-3 py-2.5">Período aquisitivo</th>
                  <th className="px-3 py-2.5">Data limite / Lim.S/Dobra</th>
                  <th className="px-3 py-2.5">Saldo</th>
                  <th className="px-4 py-2.5">Férias agendadas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map(
                  ({ emp, statuses, primary, mandatory, myPeriods, groupNames, setor }) => {
                    const color = personColor(emp.id, rosterIds);
                    const secondary = statuses.find((s) => s !== primary);
                    const pct =
                      primary && primary.entitled > 0
                        ? Math.min(
                            100,
                            Math.round((primary.used / primary.entitled) * 100)
                          )
                        : 0;
                    const urgent =
                      primary &&
                      primary.remaining > 0 &&
                      primary.deadline.startsWith(String(displayYear));

                    return (
                      <tr key={emp.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-2.5">
                          <div className="flex items-start gap-2.5">
                            <span
                              className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                              style={{
                                backgroundColor: color.soft,
                                color: color.fg,
                                boxShadow: `inset 0 0 0 1.5px ${color.border}`,
                              }}
                            >
                              {emp.name.slice(0, 1)}
                            </span>
                            <div>
                              <div className="font-semibold text-slate-900">
                                {emp.name}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1">
                                {setor && (
                                  <span className="text-[11px] text-slate-500">
                                    {setor.name}
                                  </span>
                                )}
                                {groupNames.map((g) => (
                                  <span
                                    key={g}
                                    className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700"
                                  >
                                    {g}
                                  </span>
                                ))}
                                {(emp.vacationPrefs?.tags ?? []).map((t) => (
                                  <span
                                    key={t}
                                    className="rounded bg-pink-50 px-1.5 py-0.5 text-[10px] font-semibold text-pink-700"
                                  >
                                    {t}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          {mandatory.isMandatory ? (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                mandatory.pendingDays > 0
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {mandatory.pendingDays > 0
                                ? `Sim · faltam ${mandatory.pendingDays}d`
                                : 'Sim · agendado ✓'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                              {mandatory.nextDeadline
                                ? `Não · prazo ${mandatory.nextDeadline.slice(0, 4)}`
                                : 'Não · sem saldo'}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                          {emp.admissionDate ? formatBr(emp.admissionDate) : '—'}
                        </td>
                        <td className="px-3 py-2.5">
                          {primary ? (
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                    primary.accrual.kind === 'V'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {primary.accrual.kind === 'V'
                                    ? 'Vencido'
                                    : 'Aberto'}
                                </span>
                                <span className="text-slate-700">
                                  {formatBr(primary.accrual.periodStart, false)}/
                                  {primary.accrual.periodStart.slice(2, 4)} →{' '}
                                  {formatBr(primary.accrual.periodEnd, false)}/
                                  {primary.accrual.periodEnd.slice(2, 4)}
                                </span>
                              </div>
                              {primary.accrual.absences ||
                              primary.accrual.leaveDays ? (
                                <div className="mt-0.5 text-[10px] text-slate-500">
                                  {primary.accrual.absences
                                    ? `${primary.accrual.absences} falta(s)`
                                    : ''}
                                  {primary.accrual.absences &&
                                  primary.accrual.leaveDays
                                    ? ' · '
                                    : ''}
                                  {primary.accrual.leaveDays
                                    ? `${primary.accrual.leaveDays}d afast.`
                                    : ''}
                                </div>
                              ) : null}
                              {secondary && (
                                <div className="mt-0.5 text-[10px] text-slate-400">
                                  Próx.:{' '}
                                  {formatBr(
                                    secondary.accrual.periodStart,
                                    false
                                  )}
                                  /{secondary.accrual.periodStart.slice(2, 4)} →{' '}
                                  {formatBr(secondary.accrual.periodEnd, false)}/
                                  {secondary.accrual.periodEnd.slice(2, 4)}{' '}
                                  (limite {formatBr(secondary.deadline)})
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">Sem período</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          {primary ? (
                            <div>
                              <span
                                className={`inline-flex items-center gap-1 font-bold ${
                                  urgent ? 'text-rose-700' : 'text-slate-800'
                                }`}
                              >
                                {formatBr(primary.deadline)}
                                {urgent && (
                                  <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                    pendente
                                  </span>
                                )}
                              </span>
                              <div className="text-[10px] text-slate-500">
                                Lim.S/Dobra: {formatBr(primary.accrual.limitDate)}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          {primary ? (
                            <div className="w-36">
                              <div className="flex items-baseline justify-between text-[11px]">
                                <span className="font-semibold text-slate-800">
                                  {primary.used}/{primary.entitled}d
                                </span>
                                <span
                                  className={`font-semibold ${
                                    primary.remaining > 0
                                      ? 'text-blue-700'
                                      : 'text-emerald-700'
                                  }`}
                                >
                                  {primary.remaining > 0
                                    ? `restam ${primary.remaining}d`
                                    : 'completo'}
                                </span>
                              </div>
                              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className="h-full rounded-full transition-all"
                                  style={{
                                    width: `${pct}%`,
                                    backgroundColor:
                                      primary.remaining === 0
                                        ? '#059669'
                                        : color.bg,
                                  }}
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {myPeriods.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() =>
                                  setEditorTarget({ mode: 'edit', periodId: p.id })
                                }
                                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition hover:brightness-95 ${
                                  p.status === 'planejado'
                                    ? 'border border-dashed'
                                    : 'border'
                                }`}
                                style={{
                                  backgroundColor:
                                    p.status === 'planejado'
                                      ? color.soft
                                      : color.bg,
                                  color:
                                    p.status === 'planejado'
                                      ? color.fg
                                      : '#FFFFFF',
                                  borderColor: color.border,
                                }}
                                title={`${formatBr(p.startDate)} a ${formatBr(p.endDate)} (${p.status})`}
                              >
                                {formatBr(p.startDate, false)}–
                                {formatBr(p.endDate, false)} · {p.days}d
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() =>
                                setEditorTarget({
                                  mode: 'new',
                                  date:
                                    primary &&
                                    primary.earliest > `${displayYear}-01-04`
                                      ? primary.earliest
                                      : `${displayYear}-01-04`,
                                  employeeId: emp.id,
                                })
                              }
                              className="rounded-md border border-slate-200 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                              title={`Agendar férias para ${emp.name}`}
                            >
                              +
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODO 3: CALENDÁRIO DE 12 MESES (Cobrinha) */}
      {viewMode === 'calendar' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {MONTH_NAMES.map((monthName, m) => {
            const weeks = buildMonthWeeks(displayYear, m);
            const mStart = isoOf(displayYear, m, 1);
            const mEnd = isoOf(displayYear, m, daysInMonth(displayYear, m));
            const monthPeriods = calendarPeriods
              .filter((p) => p.startDate <= mEnd && p.endDate >= mStart)
              .sort((a, b) => a.startDate.localeCompare(b.startDate));
            const isAvoid = avoidMonthsSet.has(m);
            const isPriorityMonth = m === 0 || m === 6;

            return (
              <div
                key={monthName}
                className={`flex flex-col rounded-2xl border bg-white p-3.5 transition ${
                  isAvoid ? 'border-amber-200/80' : 'border-slate-200'
                }`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-slate-900">
                      {monthName}
                    </span>
                    {isAvoid && (
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                        2º tri · evitar
                      </span>
                    )}
                    {isPriorityMonth && (
                      <span className="rounded bg-pink-50 px-1.5 py-0.5 text-[10px] font-semibold text-pink-700">
                        prioridade mães
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-medium text-slate-400">
                    {monthPeriods.length > 0
                      ? `${monthPeriods.length} bloco(s)`
                      : 'livre'}
                  </span>
                </div>

                <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-semibold text-slate-400">
                  {WEEKDAYS.map((w, idx) => (
                    <div key={idx} className={idx === 0 ? 'text-rose-400' : ''}>
                      {w}
                    </div>
                  ))}
                </div>

                <div className="space-y-1">
                  {weeks.map((week, wIdx) => {
                    const { segments, trackCount } = layoutWeekSegments(
                      week,
                      monthPeriods
                    );
                    const minH = 26 + Math.max(1, trackCount) * 20;

                    return (
                      <div
                        key={wIdx}
                        className="relative"
                        style={{ minHeight: `${minH}px` }}
                      >
                        <div className="grid h-full grid-cols-7 gap-px">
                          {week.map((cell, cIdx) => {
                            if (!cell.iso || cell.day === null) {
                              return (
                                <div
                                  key={cIdx}
                                  className="rounded-md bg-slate-50/40"
                                  style={{ minHeight: `${minH}px` }}
                                />
                              );
                            }
                            const hol = holidayOn(cell.iso);
                            const conflicts = conflictsByDay.get(cell.iso);
                            const isDeadline =
                              activeBounds?.deadline === cell.iso;
                            const isOutOfBounds =
                              Boolean(drag) &&
                              ((activeBounds?.deadline &&
                                cell.iso > activeBounds.deadline) ||
                                (activeBounds?.earliest &&
                                  cell.iso < activeBounds.earliest));

                            return (
                              <button
                                key={cell.iso}
                                type="button"
                                data-iso-day={cell.iso}
                                onClick={() => {
                                  if (drag) return;
                                  setEditorTarget({
                                    mode: 'new',
                                    date: cell.iso!,
                                    employeeId: focusedEmpId ?? undefined,
                                  });
                                }}
                                title={[
                                  formatBr(cell.iso),
                                  hol ? `Feriado: ${hol.name}` : null,
                                  isDeadline
                                    ? 'DATA LIMITE (fim concessivo)'
                                    : null,
                                  conflicts?.length
                                    ? `Aviso: ${conflicts.join(' · ')}`
                                    : null,
                                  'Clique para agendar férias a partir deste dia',
                                ]
                                  .filter(Boolean)
                                  .join('\n')}
                                style={{ minHeight: `${minH}px` }}
                                className={`group relative flex flex-col items-start rounded-md border p-1 text-left transition ${
                                  isDeadline
                                    ? 'border-rose-500 bg-rose-50/80 ring-1 ring-rose-400'
                                    : conflicts?.length
                                      ? 'border-amber-300 bg-amber-50/50 hover:border-blue-300'
                                      : isOutOfBounds
                                        ? 'border-rose-100 bg-[repeating-linear-gradient(45deg,#fff1f2_0_4px,#ffffff_4px_8px)]'
                                        : 'border-slate-100 bg-slate-50/40 hover:border-blue-300 hover:bg-blue-50/40'
                                }`}
                              >
                                <div className="flex w-full items-center justify-between leading-none">
                                  <span
                                    className={`text-[10px] font-semibold ${
                                      isDeadline
                                        ? 'text-rose-700'
                                        : hol
                                          ? 'text-violet-700'
                                          : cIdx === 0
                                            ? 'text-rose-400'
                                            : 'text-slate-600'
                                    }`}
                                  >
                                    {cell.day}
                                  </span>
                                  {isDeadline && (
                                    <span className="rounded bg-rose-600 px-1 text-[7px] font-bold uppercase text-white">
                                      LIM
                                    </span>
                                  )}
                                  {!isDeadline && hol && !hol.optional && (
                                    <span
                                      className="h-1.5 w-1.5 rounded-full bg-violet-500"
                                      title={hol.name}
                                    />
                                  )}
                                  {!isDeadline && conflicts?.length ? (
                                    <AlertTriangle className="h-2.5 w-2.5 text-amber-600" />
                                  ) : null}
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        <div className="pointer-events-none absolute inset-x-0 top-[20px] bottom-1">
                          {segments.map((seg) => {
                            const p = seg.period;
                            const emp = empById.get(p.employeeId);
                            const color = personColor(p.employeeId, rosterIds);
                            const isDraggingThis = drag?.periodId === p.id;
                            const isBlockedThis =
                              isDraggingThis && Boolean(drag?.blocked);
                            const dimmed =
                              (focusedEmpId && focusedEmpId !== p.employeeId) ||
                              (drag && drag.periodId !== p.id);

                            const leftPct = (seg.startCol / 7) * 100;
                            const widthPct = (seg.spanCols / 7) * 100;
                            const topPx = seg.track * 20;
                            const isPlanned = p.status === 'planejado';

                            return (
                              <div
                                key={`${p.id}-${wIdx}`}
                                onPointerDown={(e) => startCalendarDrag(e, seg)}
                                title={`${emp?.name ?? p.employeeId}\n${formatBr(p.startDate)} → ${formatBr(p.endDate)} · ${p.days} dias (${p.status})\nArraste para mover ou clique para editar`}
                                style={{
                                  left: `calc(${leftPct}% + ${seg.isStart ? 2 : 0}px)`,
                                  width: `calc(${widthPct}% - ${(seg.isStart ? 2 : 0) + (seg.isEnd ? 2 : 0)}px)`,
                                  top: `${topPx}px`,
                                  height: '18px',
                                  backgroundColor: isBlockedThis
                                    ? '#FFE4E6'
                                    : isPlanned
                                      ? color.soft
                                      : color.bg,
                                  color: isBlockedThis
                                    ? '#9F1239'
                                    : isPlanned
                                      ? color.fg
                                      : '#FFFFFF',
                                  borderColor: isBlockedThis
                                    ? '#E11D48'
                                    : color.border,
                                }}
                                className={`pointer-events-auto absolute flex items-center gap-0.5 overflow-hidden px-1 text-[10px] font-semibold leading-none transition-opacity ${
                                  isDraggingThis
                                    ? 'z-30 cursor-grabbing shadow-md ring-2 ring-offset-1 ' +
                                      (isBlockedThis
                                        ? 'ring-rose-600'
                                        : 'ring-blue-500')
                                    : 'z-10 cursor-grab hover:z-20 hover:brightness-95'
                                } ${seg.isStart ? 'rounded-l-md border-l' : 'rounded-l-none'} ${
                                  seg.isEnd ? 'rounded-r-md border-r' : 'rounded-r-none'
                                } ${isPlanned ? 'border-y border-dashed' : 'border-y'} ${
                                  dimmed ? 'opacity-30' : 'opacity-100'
                                }`}
                              >
                                {seg.isStart && (
                                  <GripVertical className="h-2.5 w-2.5 shrink-0 opacity-60" />
                                )}
                                <span className="truncate">
                                  {seg.isStart
                                    ? `${shortName(emp?.name ?? p.employeeId)} · ${p.days}d`
                                    : seg.spanCols >= 2
                                      ? `↳ ${shortName(emp?.name ?? p.employeeId)}`
                                      : ''}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {monthPeriods.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1 border-t border-slate-100 pt-2">
                    {monthPeriods.map((p) => {
                      const emp = empById.get(p.employeeId);
                      const color = personColor(p.employeeId, rosterIds);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            setEditorTarget({ mode: 'edit', periodId: p.id })
                          }
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium hover:brightness-95"
                          style={{
                            backgroundColor: color.soft,
                            color: color.fg,
                          }}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: color.bg }}
                          />
                          <span className="font-semibold">
                            {shortName(emp?.name ?? p.employeeId)}
                          </span>
                          <span className="opacity-75">
                            {formatBr(p.startDate, false)}–
                            {formatBr(p.endDate, false)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Banner flutuante durante arraste no calendário */}
      {drag?.moved && (
        <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2">
          <div
            className={`flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold shadow-xl ${
              drag.blocked
                ? 'bg-rose-600 text-white'
                : 'bg-slate-900 text-white'
            }`}
          >
            {drag.blocked && <ShieldAlert className="h-4 w-4 shrink-0" />}
            <span>
              {drag.employeeName}: {formatBr(drag.currentStart)} →{' '}
              {formatBr(addDays(drag.currentStart, drag.days - 1))} ({drag.days}
              d){drag.blocked ? ` · ${drag.blocked}` : ''}
            </span>
          </div>
        </div>
      )}

      {/* Toast pós-ação */}
      {!drag?.moved && toast && (
        <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2">
          <div
            className={`flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold shadow-lg ${
              toast.tone === 'error'
                ? 'bg-rose-600 text-white'
                : 'bg-slate-900 text-white'
            }`}
          >
            {toast.tone === 'error' && (
              <ShieldAlert className="h-4 w-4 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      {/* Modal de edição / agendamento */}
      {editorTarget && (
        <VacationEditorModal
          target={editorTarget}
          store={store}
          employees={employees}
          cargos={cargos}
          setores={setores}
          periods={storePeriods}
          rosterIds={rosterIds}
          onSave={handleSavePeriod}
          onDelete={handleDeletePeriod}
          onClose={() => setEditorTarget(null)}
        />
      )}
    </div>
  );
};
