import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Info,
  Layers,
  ListOrdered,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {
  Cargo,
  Employee,
  Setor,
  StoreConfig,
  VacationPeriod,
} from '../types/schedule';
import {
  AccrualStatus,
  MoveBounds,
  YearMandatoryInfo,
  accrualStatuses,
  addDays,
  clampStart,
  conflictDays,
  diffDays,
  formatBr,
  holidayOn,
  mandatoryForYear,
  maxIso,
  minIso,
  moveBounds,
  parseIso,
  primaryAccrualStatus,
  resolvePeriodAccruals,
} from '../domain/vacationRules';
import { MONTH_NAMES } from '../utils/time';
import { personColor } from '../utils/personColors';
import type { VacationEditorTarget } from './VacationEditorModal';

export type TimelineZoom = 'year' | 'quarter' | 'month';
export type TimelineGroupBy = 'setor' | 'mandatory' | 'deadline';

interface Props {
  year: number;
  store: StoreConfig;
  employees: Employee[];
  allStoreEmployees: Employee[];
  cargos: Cargo[];
  setores: Setor[];
  periods: VacationPeriod[];
  rosterIds: string[];
  onMovePeriod: (
    periodId: string,
    newStart: string,
    newEnd: string,
    info: { employeeName: string; blocked: string | null }
  ) => void;
  onOpenEditor: (target: VacationEditorTarget) => void;
}

interface EmpRowData {
  emp: Employee;
  setor?: Setor;
  statuses: AccrualStatus[];
  primary?: AccrualStatus;
  mandatory: YearMandatoryInfo;
  myPeriods: VacationPeriod[];
  groupNames: string[];
}

interface TimelineDrag {
  periodId: string;
  employeeId: string;
  employeeName: string;
  days: number;
  originStart: string;
  currentStart: string;
  blocked: string | null;
  bounds: MoveBounds;
  moved: boolean;
  startX: number;
  startY: number;
  trackWidth: number;
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

function isoOf(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function shortMonth(m: number): string {
  return MONTH_NAMES[m]?.slice(0, 3) ?? '';
}

export const VacationTimelineView: React.FC<Props> = ({
  year,
  store,
  employees,
  allStoreEmployees,
  cargos,
  setores,
  periods,
  rosterIds,
  onMovePeriod,
  onOpenEditor,
}) => {
  const [zoom, setZoom] = useState<TimelineZoom>('year');
  const [quarter, setQuarter] = useState<number>(0); // 0..3
  const [month, setMonth] = useState<number>(0); // 0..11
  const [groupBy, setGroupBy] = useState<TimelineGroupBy>('setor');
  const [collapsedSetores, setCollapsedSetores] = useState<Set<string>>(
    () => new Set()
  );
  const [expandedEmpId, setExpandedEmpId] = useState<string | null>(null);
  const [drag, setDrag] = useState<TimelineDrag | null>(null);
  const dragRef = useRef<TimelineDrag | null>(null);

  useEffect(() => {
    dragRef.current = drag;
  }, [drag]);

  // Range displayed on the horizontal axis
  const { rangeStart, rangeEnd, totalDays, columns } = useMemo(() => {
    if (zoom === 'year') {
      const start = `${year}-01-01`;
      const end = `${year}-12-31`;
      const total = diffDays(start, end) + 1;
      const cols = Array.from({ length: 12 }, (_, m) => {
        const s = isoOf(year, m, 1);
        const dim = daysInMonth(year, m);
        return {
          key: `m-${m}`,
          label: shortMonth(m),
          sub: '',
          monthIndex: m,
          startIso: s,
          days: dim,
          leftPct: (diffDays(start, s) / total) * 100,
          widthPct: (dim / total) * 100,
          isWeekend: false,
          holidayName: undefined as string | undefined,
        };
      });
      return { rangeStart: start, rangeEnd: end, totalDays: total, columns: cols };
    }

    if (zoom === 'quarter') {
      const startM = quarter * 3;
      const endM = startM + 2;
      const start = isoOf(year, startM, 1);
      const end = isoOf(year, endM, daysInMonth(year, endM));
      const total = diffDays(start, end) + 1;
      const cols = [startM, startM + 1, startM + 2].map((m) => {
        const s = isoOf(year, m, 1);
        const dim = daysInMonth(year, m);
        return {
          key: `q-${m}`,
          label: MONTH_NAMES[m],
          sub: '',
          monthIndex: m,
          startIso: s,
          days: dim,
          leftPct: (diffDays(start, s) / total) * 100,
          widthPct: (dim / total) * 100,
          isWeekend: false,
          holidayName: undefined as string | undefined,
        };
      });
      return { rangeStart: start, rangeEnd: end, totalDays: total, columns: cols };
    }

    // month zoom (day by day)
    const dim = daysInMonth(year, month);
    const start = isoOf(year, month, 1);
    const end = isoOf(year, month, dim);
    const wdShort = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
    const cols = Array.from({ length: dim }, (_, i) => {
      const d = i + 1;
      const s = isoOf(year, month, d);
      const dow = parseIso(s).getDay();
      const hol = holidayOn(s);
      return {
        key: s,
        label: String(d),
        sub: wdShort[dow],
        monthIndex: month,
        startIso: s,
        days: 1,
        leftPct: (i / dim) * 100,
        widthPct: (1 / dim) * 100,
        isWeekend: dow === 0 || dow === 6,
        holidayName: hol?.name,
      };
    });
    return { rangeStart: start, rangeEnd: end, totalDays: dim, columns: cols };
  }, [year, zoom, quarter, month]);

  const renderedPeriods = useMemo(() => {
    if (!drag || !drag.moved) return periods;
    return periods.map((p) =>
      p.id === drag.periodId
        ? {
            ...p,
            startDate: drag.currentStart,
            endDate: addDays(drag.currentStart, drag.days - 1),
          }
        : p
    );
  }, [periods, drag]);

  const setorById = useMemo(
    () => new Map(setores.map((s) => [s.id, s])),
    [setores]
  );

  const avoidMonthsSet = useMemo(
    () => new Set(store.vacationRules?.avoidMonths ?? []),
    [store.vacationRules]
  );

  // Conflicts in visible range
  const conflictsByDay = useMemo(
    () =>
      conflictDays(
        store,
        allStoreEmployees,
        cargos,
        renderedPeriods,
        rangeStart,
        rangeEnd
      ),
    [store, allStoreEmployees, cargos, renderedPeriods, rangeStart, rangeEnd]
  );

  // Monthly headcount strip across the entire year (for quick executive overview)
  const monthlyStats = useMemo(() => {
    const visibleEmpIds = new Set(employees.map((e) => e.id));
    return Array.from({ length: 12 }, (_, m) => {
      const ms = isoOf(year, m, 1);
      const me = isoOf(year, m, daysInMonth(year, m));
      const people = new Set(
        renderedPeriods
          .filter(
            (p) =>
              visibleEmpIds.has(p.employeeId) &&
              p.startDate <= me &&
              p.endDate >= ms
          )
          .map((p) => p.employeeId)
      );
      return {
        monthIndex: m,
        count: people.size,
        isAvoid: avoidMonthsSet.has(m),
        isPriority: m === 0 || m === 6,
      };
    });
  }, [employees, renderedPeriods, year, avoidMonthsSet]);

  const rows: EmpRowData[] = useMemo(() => {
    const refIso = `${year}-01-01`;
    return employees.map((emp) => {
      const statuses = accrualStatuses(emp, renderedPeriods);
      const primary = primaryAccrualStatus(statuses, refIso);
      const mandatory = mandatoryForYear(statuses, year);
      const myPeriods = renderedPeriods
        .filter((p) => p.employeeId === emp.id)
        .sort((a, b) => a.startDate.localeCompare(b.startDate));
      const groupNames = (store.vacationRules?.groups ?? [])
        .filter((g) => g.employeeIds.includes(emp.id))
        .map((g) => g.name);
      return {
        emp,
        setor: setorById.get(emp.setorId),
        statuses,
        primary,
        mandatory,
        myPeriods,
        groupNames,
      };
    });
  }, [employees, renderedPeriods, year, setorById, store.vacationRules]);

  const groupedSections = useMemo(() => {
    if (groupBy === 'mandatory') {
      const sortByDeadline = (a: EmpRowData, b: EmpRowData) => {
        const da = a.mandatory.nextDeadline ?? a.primary?.deadline ?? '9999-12-31';
        const db = b.mandatory.nextDeadline ?? b.primary?.deadline ?? '9999-12-31';
        return da.localeCompare(db) || a.emp.name.localeCompare(b.emp.name);
      };
      const mandatoryRows = rows.filter((r) => r.mandatory.isMandatory).sort(sortByDeadline);
      const optionalRows = rows.filter((r) => !r.mandatory.isMandatory).sort(sortByDeadline);
      const sections: { id: string; name: string; color: string; rows: EmpRowData[] }[] = [];
      if (mandatoryRows.length) {
        sections.push({
          id: '__mandatory__',
          name: `Obrigatórios em ${year} (vence sem dobra em ${year})`,
          color: '#E11D48',
          rows: mandatoryRows,
        });
      }
      if (optionalRows.length) {
        sections.push({
          id: '__optional__',
          name: `Não obrigatórios em ${year} (prazo ${year + 1}+ ou PJ)`,
          color: '#64748B',
          rows: optionalRows,
        });
      }
      return sections;
    }

    if (groupBy === 'deadline') {
      const sorted = [...rows].sort((a, b) => {
        const da = a.primary?.deadline ?? '9999-12-31';
        const db = b.primary?.deadline ?? '9999-12-31';
        return da.localeCompare(db) || a.emp.name.localeCompare(b.emp.name);
      });
      return [
        {
          id: '__all__',
          name: 'Todos os colaboradores (ordenados por data limite)',
          color: '#2563EB',
          rows: sorted,
        },
      ];
    }

    const bySetor = new Map<string, EmpRowData[]>();
    for (const r of rows) {
      const sid = r.emp.setorId || '__none__';
      const arr = bySetor.get(sid) ?? [];
      arr.push(r);
      bySetor.set(sid, arr);
    }

    return [...bySetor.entries()]
      .map(([sid, list]) => {
        const s = setorById.get(sid);
        return {
          id: sid,
          name: s?.name ?? 'Sem setor',
          color: s?.color ?? '#64748B',
          rows: list.sort((a, b) => {
            const da = a.primary?.deadline ?? '9999-12-31';
            const db = b.primary?.deadline ?? '9999-12-31';
            return da.localeCompare(db) || a.emp.name.localeCompare(b.emp.name);
          }),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [rows, groupBy, setorById]);

  // Global pointer drag listeners
  useEffect(() => {
    if (!drag) return;

    const handleMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur) return;
      const dist = Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY);
      const moved = cur.moved || dist >= 4;
      if (!moved) return;

      const dx = e.clientX - cur.startX;
      const dayDelta = Math.round((dx / Math.max(1, cur.trackWidth)) * totalDays);
      const proposed = addDays(cur.originStart, dayDelta);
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
        onOpenEditor({ mode: 'edit', periodId: cur.periodId });
        return;
      }

      if (cur.currentStart !== cur.originStart || cur.blocked) {
        const newEnd = addDays(cur.currentStart, cur.days - 1);
        onMovePeriod(cur.periodId, cur.currentStart, newEnd, {
          employeeName: cur.employeeName,
          blocked: cur.blocked,
        });
      }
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
  }, [Boolean(drag), totalDays, onMovePeriod, onOpenEditor]);

  const startBarDrag = (
    e: React.PointerEvent,
    period: VacationPeriod,
    row: EmpRowData
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();

    const trackEl = (e.currentTarget as HTMLElement).closest(
      '[data-timeline-track]'
    ) as HTMLElement | null;
    const trackWidth = trackEl?.getBoundingClientRect().width ?? 600;

    const accrualMap = resolvePeriodAccruals(row.emp, periods);
    const accId = period.accrualId ?? accrualMap.get(period.id) ?? undefined;
    const accrual = row.emp.vacationAccruals?.find((a) => a.id === accId);
    const bounds = moveBounds(row.emp, period, accrual, periods);

    setDrag({
      periodId: period.id,
      employeeId: row.emp.id,
      employeeName: row.emp.name,
      days: period.days,
      originStart: period.startDate,
      currentStart: period.startDate,
      blocked: null,
      bounds,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      trackWidth,
    });
  };

  const handleTrackClick = (
    e: React.MouseEvent<HTMLDivElement>,
    empId: string
  ) => {
    if (drag?.moved) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const dayIdx = Math.floor(ratio * totalDays);
    const clickedIso = addDays(rangeStart, dayIdx);
    onOpenEditor({ mode: 'new', date: clickedIso, employeeId: empId });
  };

  const toggleSetor = (id: string) => {
    setCollapsedSetores((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const posPct = (iso: string) => (diffDays(rangeStart, iso) / totalDays) * 100;
  const spanPct = (s: string, e: string) =>
    ((diffDays(s, e) + 1) / totalDays) * 100;

  return (
    <div className={`space-y-3 ${drag?.moved ? 'select-none cursor-grabbing' : ''}`}>
      {/* Barra de resumo mensal (mini mapa de calor clicável) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Zoom */}
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs">
              {(
                [
                  ['year', 'Ano (12m)'],
                  ['quarter', 'Trimestre'],
                  ['month', 'Mês (dia a dia)'],
                ] as const
              ).map(([z, label]) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZoom(z)}
                  className={`rounded-md px-2.5 py-1 font-semibold transition ${
                    zoom === z
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {zoom === 'quarter' && (
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-1 py-0.5 text-xs">
                {[0, 1, 2, 3].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setQuarter(q)}
                    className={`rounded-md px-2 py-0.5 font-semibold ${
                      quarter === q
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    T{q + 1}
                  </button>
                ))}
              </div>
            )}

            {zoom === 'month' && (
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-xs font-semibold text-slate-800">
                <button
                  type="button"
                  onClick={() => setMonth((m) => (m === 0 ? 11 : m - 1))}
                  className="rounded p-0.5 hover:bg-slate-100"
                  aria-label="Mês anterior"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-24 text-center">{MONTH_NAMES[month]}</span>
                <button
                  type="button"
                  onClick={() => setMonth((m) => (m === 11 ? 0 : m + 1))}
                  className="rounded p-0.5 hover:bg-slate-100"
                  aria-label="Próximo mês"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Agrupamento */}
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setGroupBy('setor')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition ${
                  groupBy === 'setor'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Por setor
              </button>
              <button
                type="button"
                onClick={() => setGroupBy('mandatory')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition ${
                  groupBy === 'mandatory'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Obrigatório {year}
              </button>
              <button
                type="button"
                onClick={() => setGroupBy('deadline')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition ${
                  groupBy === 'deadline'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <ListOrdered className="h-3.5 w-3.5" />
                Por prazo
              </button>
            </div>
          </div>
        </div>

        {/* 12 pílulas de carga mensal (clicar abre o mês no zoom dia-a-dia) */}
        <div className="grid grid-cols-6 gap-1 sm:grid-cols-12">
          {monthlyStats.map((st) => {
            const active =
              (zoom === 'month' && month === st.monthIndex) ||
              (zoom === 'quarter' &&
                st.monthIndex >= quarter * 3 &&
                st.monthIndex <= quarter * 3 + 2);
            return (
              <button
                key={st.monthIndex}
                type="button"
                onClick={() => {
                  setMonth(st.monthIndex);
                  setZoom('month');
                }}
                title={`Abrir ${MONTH_NAMES[st.monthIndex]} dia a dia · ${st.count} pessoa(s) de férias`}
                className={`rounded-lg border px-1.5 py-1 text-center transition ${
                  active
                    ? 'border-blue-400 bg-blue-50'
                    : st.isAvoid && st.count > 0
                      ? 'border-amber-300 bg-amber-50/70 hover:border-amber-400'
                      : 'border-slate-100 bg-slate-50/70 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-600">
                  <span>{shortMonth(st.monthIndex)}</span>
                  {st.isPriority && (
                    <span className="h-1.5 w-1.5 rounded-full bg-pink-400" title="Prioridade mães" />
                  )}
                  {st.isAvoid && (
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" title="2º tri · evitar" />
                  )}
                </div>
                <div
                  className={`text-xs font-bold ${
                    st.count === 0
                      ? 'text-slate-300'
                      : st.isAvoid
                        ? 'text-amber-700'
                        : 'text-slate-800'
                  }`}
                >
                  {st.count}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Container da Timeline (scroll horizontal apenas se tela estreita) */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <div className="min-w-[920px]">
            {/* Cabeçalho fixo de tempo */}
            <div className="grid grid-cols-[290px_1fr] border-b border-slate-200 bg-slate-50/90">
              <div className="sticky left-0 z-20 flex items-center justify-between border-r border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <span>Colaborador ({employees.length})</span>
                <span>Saldo · Limite</span>
              </div>
              <div className="relative h-9">
                {columns.map((c) => {
                  const isAvoid = avoidMonthsSet.has(c.monthIndex);
                  const isPriority = c.monthIndex === 0 || c.monthIndex === 6;
                  return (
                    <div
                      key={c.key}
                      onClick={() => {
                        if (zoom === 'year' || zoom === 'quarter') {
                          setMonth(c.monthIndex);
                          setZoom('month');
                        }
                      }}
                      title={
                        c.holidayName
                          ? `${formatBr(c.startIso)} · ${c.holidayName}`
                          : zoom !== 'month'
                            ? `Clique para abrir ${MONTH_NAMES[c.monthIndex]} dia a dia`
                            : formatBr(c.startIso)
                      }
                      style={{
                        left: `${c.leftPct}%`,
                        width: `${c.widthPct}%`,
                      }}
                      className={`absolute inset-y-0 flex flex-col items-center justify-center text-[11px] font-semibold select-none ${
                        zoom === 'month'
                          ? 'border-r border-slate-200/80'
                          : 'border-r-2 border-slate-300/90'
                      } ${
                        zoom !== 'month' ? 'cursor-pointer hover:bg-blue-50/60' : ''
                      } ${
                        c.isWeekend
                          ? 'bg-slate-100/80 text-slate-400'
                          : isAvoid
                            ? 'bg-amber-50/60 text-amber-900'
                            : zoom !== 'month' && c.monthIndex % 2 === 1
                              ? 'bg-slate-100/70 text-slate-800'
                              : 'bg-slate-50/90 text-slate-800'
                      }`}
                    >
                      {zoom !== 'month' && isPriority && (
                        <span className="absolute inset-x-0 top-0 h-0.5 bg-pink-400" />
                      )}
                      {zoom !== 'month' && isAvoid && (
                        <span className="absolute inset-x-0 top-0 h-0.5 bg-amber-400" />
                      )}
                      <span className="leading-none">{c.label}</span>
                      {c.sub && (
                        <span
                          className={`mt-0.5 text-[9px] leading-none ${
                            c.holidayName ? 'font-bold text-violet-600' : 'opacity-65'
                          }`}
                        >
                          {c.holidayName ? '●' : c.sub}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Seções (Setores ou lista ordenada) */}
            {groupedSections.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500">
                Nenhum colaborador corresponde aos filtros selecionados.
              </div>
            ) : (
              groupedSections.map((sec) => {
                const isCollapsed = collapsedSetores.has(sec.id);
                const secEmpIds = new Set(sec.rows.map((r) => r.emp.id));

                // Conta conflitos no setor dentro do período visível
                const secPeriods = renderedPeriods.filter(
                  (p) =>
                    secEmpIds.has(p.employeeId) &&
                    p.startDate <= rangeEnd &&
                    p.endDate >= rangeStart
                );
                const secHasConflict = [...conflictsByDay.keys()].some((day) =>
                  secPeriods.some((p) => p.startDate <= day && day <= p.endDate)
                );

                return (
                  <div key={sec.id} className="border-b border-slate-200 last:border-b-0">
                    {/* Cabeçalho do setor com resumo de carga por coluna */}
                    <div className="grid grid-cols-[290px_1fr] bg-slate-50/70">
                      <button
                        type="button"
                        onClick={() =>
                          (groupBy === 'setor' || groupBy === 'mandatory') &&
                          toggleSetor(sec.id)
                        }
                        className="sticky left-0 z-10 flex items-center justify-between gap-2 border-r border-slate-200 bg-slate-50 px-3.5 py-1.5 text-left hover:bg-slate-100/80"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {(groupBy === 'setor' || groupBy === 'mandatory') &&
                            (isCollapsed ? (
                              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            ))}
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: sec.color }}
                          />
                          <span className="truncate text-xs font-bold text-slate-800">
                            {sec.name}
                          </span>
                          <span className="rounded-full bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 ring-1 ring-slate-200">
                            {sec.rows.length}
                          </span>
                        </div>
                        {secHasConflict && (
                          <span
                            className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
                            title="Há sobreposição ou aviso de regra neste setor no período visível"
                          >
                            <AlertTriangle className="h-3 w-3" />
                            aviso
                          </span>
                        )}
                      </button>

                      {/* Mini contadores por coluna no cabeçalho do setor */}
                      <div className="relative h-7">
                        {columns.map((c) => {
                          const cEnd = addDays(c.startIso, c.days - 1);
                          const count = new Set(
                            secPeriods
                              .filter((p) => p.startDate <= cEnd && p.endDate >= c.startIso)
                              .map((p) => p.employeeId)
                          ).size;
                          return (
                            <div
                              key={c.key}
                              style={{ left: `${c.leftPct}%`, width: `${c.widthPct}%` }}
                              className={`absolute inset-y-0 flex items-center justify-center text-[10px] font-semibold ${
                                zoom === 'month'
                                  ? 'border-r border-slate-200/60'
                                  : 'border-r-2 border-slate-300/80'
                              } ${
                                zoom !== 'month' && c.monthIndex % 2 === 1
                                  ? 'bg-slate-100/50'
                                  : ''
                              }`}
                            >
                              {count > 0 && (
                                <span
                                  className={`rounded px-1.5 py-0.2 ${
                                    count >= 2 && zoom === 'month'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  {zoom === 'month' ? count : `${count} fora`}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Linhas dos colaboradores */}
                    {!isCollapsed &&
                      sec.rows.map((row) => {
                        const { emp, primary, myPeriods, groupNames, statuses } = row;
                        const color = personColor(emp.id, rosterIds);
                        const isExpanded = expandedEmpId === emp.id;
                        const urgent =
                          primary &&
                          primary.remaining > 0 &&
                          primary.deadline.startsWith(String(year));
                        const deadline = primary?.deadline ?? null;
                        const earliest = primary?.earliest ?? null;

                        // Visible bars for this employee
                        const visiblePeriods = myPeriods.filter(
                          (p) => p.startDate <= rangeEnd && p.endDate >= rangeStart
                        );

                        return (
                          <div
                            key={emp.id}
                            className="border-t border-slate-100 first:border-t-slate-200"
                          >
                            <div className="grid grid-cols-[290px_1fr] hover:bg-slate-50/50">
                              {/* Coluna esquerda fixa */}
                              <div className="sticky left-0 z-10 flex items-center justify-between gap-2 border-r border-slate-200 bg-white px-3 py-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedEmpId((prev) =>
                                      prev === emp.id ? null : emp.id
                                    )
                                  }
                                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                                  title="Clique para ver admissão, período aquisitivo e detalhes"
                                >
                                  <span
                                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
                                    style={{
                                      backgroundColor: color.soft,
                                      color: color.fg,
                                      boxShadow: `inset 0 0 0 1.5px ${color.border}`,
                                    }}
                                  >
                                    {emp.name.slice(0, 1)}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1">
                                      <span className="truncate text-xs font-semibold text-slate-900">
                                        {emp.name}
                                      </span>
                                      <Info className="h-3 w-3 shrink-0 text-slate-300" />
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1">
                                      {row.mandatory.isMandatory ? (
                                        <span
                                          className={`rounded px-1 text-[9px] font-bold ${
                                            row.mandatory.pendingDays > 0
                                              ? 'bg-rose-100 text-rose-700'
                                              : 'bg-emerald-50 text-emerald-700'
                                          }`}
                                          title={
                                            row.mandatory.pendingDays > 0
                                              ? `Obrigatório em ${year}: faltam ${row.mandatory.pendingDays}d até ${formatBr(row.mandatory.nextDeadline ?? '')}`
                                              : `Obrigatório em ${year}: saldo já agendado`
                                          }
                                        >
                                          {row.mandatory.pendingDays > 0
                                            ? `Obrig. ${year} · falta ${row.mandatory.pendingDays}d`
                                            : `Obrig. ${year} ✓`}
                                        </span>
                                      ) : (
                                        <span
                                          className="rounded bg-slate-100 px-1 text-[9px] font-medium text-slate-500"
                                          title={
                                            row.mandatory.nextDeadline
                                              ? `Não obrigatório em ${year} (prazo até ${formatBr(row.mandatory.nextDeadline)})`
                                              : `Sem obrigação cadastrada em ${year}`
                                          }
                                        >
                                          Não obrig.
                                        </span>
                                      )}
                                      {groupNames.map((g) => (
                                        <span
                                          key={g}
                                          className="rounded bg-emerald-50 px-1 text-[9px] font-semibold text-emerald-700"
                                        >
                                          {g}
                                        </span>
                                      ))}
                                      {(emp.vacationPrefs?.tags ?? []).map((t) => (
                                        <span
                                          key={t}
                                          className="rounded bg-pink-50 px-1 text-[9px] font-semibold text-pink-700"
                                        >
                                          {t.replace(' · prioridade jan/jul', '')}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                </button>

                                {/* Saldo + Limite compactos */}
                                <div className="shrink-0 text-right leading-tight">
                                  {primary ? (
                                    <>
                                      <div
                                        className={`text-[11px] font-bold ${
                                          primary.remaining === 0
                                            ? 'text-emerald-700'
                                            : 'text-blue-700'
                                        }`}
                                      >
                                        {primary.used}/{primary.entitled}d
                                      </div>
                                      <div
                                        className={`text-[10px] font-semibold ${
                                          urgent ? 'text-rose-600' : 'text-slate-400'
                                        }`}
                                        title={`Data limite (fim concessivo): ${formatBr(primary.deadline)}\nLim.S/Dobra: ${formatBr(primary.accrual.limitDate)}`}
                                      >
                                        {formatBr(primary.deadline, false)}/
                                        {primary.deadline.slice(2, 4)}
                                      </div>
                                    </>
                                  ) : (
                                    <span className="text-[10px] text-slate-300">—</span>
                                  )}
                                </div>
                              </div>

                              {/* Trilha horizontal da pessoa */}
                              <div
                                data-timeline-track
                                onClick={(e) => handleTrackClick(e, emp.id)}
                                className="relative h-10 cursor-crosshair overflow-hidden"
                              >
                                {/* Fundo alternado das colunas */}
                                {columns.map((c) => (
                                  <div
                                    key={c.key}
                                    style={{ left: `${c.leftPct}%`, width: `${c.widthPct}%` }}
                                    className={`pointer-events-none absolute inset-y-0 ${
                                      c.isWeekend
                                        ? 'bg-slate-100/70 border-r border-slate-200/70'
                                        : avoidMonthsSet.has(c.monthIndex)
                                          ? 'bg-amber-50/35'
                                          : zoom !== 'month' && c.monthIndex % 2 === 1
                                            ? 'bg-slate-50/70'
                                            : ''
                                    }`}
                                  />
                                ))}

                                {/* Área bloqueada antes do início do concessivo */}
                                {earliest && earliest > rangeStart && (
                                  <div
                                    className="pointer-events-none absolute inset-y-0 left-0 bg-[repeating-linear-gradient(45deg,#e2e8f0_0_4px,#f8fafc_4px_8px)] opacity-60"
                                    style={{
                                      width: `${Math.min(100, Math.max(0, posPct(earliest)))}%`,
                                    }}
                                    title={`Período aquisitivo fecha antes de ${formatBr(earliest)}`}
                                  />
                                )}

                                {/* Área bloqueada após a data limite + parede vermelha */}
                                {deadline && deadline < rangeEnd && (
                                  <>
                                    <div
                                      className="pointer-events-none absolute inset-y-0 right-0 bg-[repeating-linear-gradient(45deg,#fecdd3_0_4px,#fff1f2_4px_8px)] opacity-55"
                                      style={{
                                        left: `${Math.max(0, Math.min(100, posPct(addDays(deadline, 1))))}%`,
                                      }}
                                    />
                                    {deadline >= rangeStart && (
                                      <div
                                        className="pointer-events-none absolute inset-y-0 z-10 w-[2px] bg-rose-500"
                                        style={{
                                          left: `calc(${posPct(addDays(deadline, 1))}% - 1px)`,
                                        }}
                                        title={`Data limite: ${formatBr(deadline)}`}
                                      />
                                    )}
                                  </>
                                )}

                                {/* Linhas divisórias nítidas dos meses/dias (acima do hachurado) */}
                                {columns.map((c) => (
                                  <div
                                    key={`div-${c.key}`}
                                    style={{ left: `${c.leftPct}%`, width: `${c.widthPct}%` }}
                                    className={`pointer-events-none absolute inset-y-0 z-[5] ${
                                      zoom === 'month'
                                        ? 'border-r border-slate-200/70'
                                        : 'border-r-2 border-slate-300/85'
                                    }`}
                                  >
                                    {zoom === 'quarter' && (
                                      <span className="absolute inset-y-0 left-1/2 border-l border-dashed border-slate-200/90" />
                                    )}
                                  </div>
                                ))}

                                {/* Barras de férias da pessoa */}
                                {visiblePeriods.map((p) => {
                                  const visStart = maxIso(p.startDate, rangeStart);
                                  const visEnd = minIso(p.endDate, rangeEnd);
                                  const leftPct = posPct(visStart);
                                  const widthPct = Math.max(0.8, spanPct(visStart, visEnd));
                                  const isStartClipped = p.startDate < rangeStart;
                                  const isEndClipped = p.endDate > rangeEnd;
                                  const isPlanned = p.status === 'planejado';
                                  const isDraggingThis = drag?.periodId === p.id;
                                  const isBlockedThis =
                                    isDraggingThis && Boolean(drag?.blocked);

                                  return (
                                    <div
                                      key={p.id}
                                      onPointerDown={(e) => startBarDrag(e, p, row)}
                                      onClick={(e) => e.stopPropagation()}
                                      title={`${emp.name}\n${formatBr(p.startDate)} → ${formatBr(p.endDate)} · ${p.days} dias (${p.status})\nArraste na horizontal para mover ou clique para editar`}
                                      style={{
                                        left: `${leftPct}%`,
                                        width: `${widthPct}%`,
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
                                      className={`absolute top-1.5 bottom-1.5 flex items-center gap-0.5 overflow-hidden px-1.5 text-[10px] font-semibold leading-none transition-shadow ${
                                        isDraggingThis
                                          ? 'z-30 cursor-grabbing shadow-md ring-2 ring-offset-1 ' +
                                            (isBlockedThis
                                              ? 'ring-rose-600'
                                              : 'ring-blue-500')
                                          : 'z-20 cursor-grab hover:brightness-95'
                                      } ${isStartClipped ? 'rounded-l-none' : 'rounded-l-md border-l'} ${
                                        isEndClipped ? 'rounded-r-none' : 'rounded-r-md border-r'
                                      } ${isPlanned ? 'border-y border-dashed' : 'border-y'}`}
                                    >
                                      <GripVertical className="h-3 w-3 shrink-0 opacity-60" />
                                      <span className="truncate">
                                        {zoom === 'year'
                                          ? `${p.days}d`
                                          : `${formatBr(p.startDate, false)}–${formatBr(p.endDate, false)} · ${p.days}d`}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Gaveta inline de detalhes do colaborador (ao clicar no nome) */}
                            {isExpanded && (
                              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-blue-50/40 px-4 py-2.5 text-xs">
                                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                                  <div>
                                    <span className="text-slate-500">Admissão: </span>
                                    <strong className="text-slate-800">
                                      {emp.admissionDate ? formatBr(emp.admissionDate) : '—'}
                                    </strong>
                                  </div>
                                  {statuses.map((s) => (
                                    <div key={s.accrual.id} className="flex items-center gap-1.5">
                                      <span
                                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                          s.accrual.kind === 'V'
                                            ? 'bg-amber-100 text-amber-800'
                                            : 'bg-slate-200/80 text-slate-700'
                                        }`}
                                      >
                                        {s.accrual.kind === 'V' ? 'Vencido' : 'Aberto'}
                                      </span>
                                      <span className="text-slate-700">
                                        {formatBr(s.accrual.periodStart, false)}/
                                        {s.accrual.periodStart.slice(2, 4)}→
                                        {formatBr(s.accrual.periodEnd, false)}/
                                        {s.accrual.periodEnd.slice(2, 4)}
                                      </span>
                                      <span className="text-slate-500">
                                        · Lim.S/Dobra{' '}
                                        <strong className="text-slate-800">
                                          {formatBr(s.accrual.limitDate)}
                                        </strong>
                                      </span>
                                      <span className="text-rose-700">
                                        · Limite{' '}
                                        <strong>{formatBr(s.deadline)}</strong>
                                      </span>
                                      <span className="font-semibold text-blue-700">
                                        · restam {s.remaining}d
                                      </span>
                                      {s.accrual.absences ? (
                                        <span className="text-slate-500">
                                          ({s.accrual.absences} falta(s))
                                        </span>
                                      ) : null}
                                    </div>
                                  ))}
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenEditor({
                                      mode: 'new',
                                      date:
                                        primary && primary.earliest > rangeStart
                                          ? primary.earliest
                                          : rangeStart,
                                      employeeId: emp.id,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
                                >
                                  <CalendarPlus className="h-3.5 w-3.5" />
                                  Agendar para {emp.name.split(' ')[0]}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Banner flutuante durante o arraste */}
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
              {formatBr(addDays(drag.currentStart, drag.days - 1))} ({drag.days}d)
              {drag.blocked ? ` · ${drag.blocked}` : ''}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
