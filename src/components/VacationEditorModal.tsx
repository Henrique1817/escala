import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarRange, Search, Trash2, X, XCircle } from 'lucide-react';
import type {
  Cargo,
  Employee,
  Setor,
  StoreConfig,
  VacationPeriod,
  VacationStatus,
} from '../types/schedule';
import {
  AccrualStatus,
  accrualStatuses,
  addDays,
  diffDays,
  formatBr,
  maxIso,
  minIso,
  validateCandidate,
} from '../domain/vacationRules';
import { makeVacationPeriod } from '../domain/vacations';
import { personColor } from '../utils/personColors';

export type VacationEditorTarget =
  | { mode: 'new'; date: string; employeeId?: string }
  | { mode: 'edit'; periodId: string };

interface Props {
  target: VacationEditorTarget;
  store: StoreConfig;
  employees: Employee[];
  cargos: Cargo[];
  setores: Setor[];
  periods: VacationPeriod[];
  rosterIds: string[];
  onSave: (period: VacationPeriod) => void;
  onDelete: (periodId: string) => void;
  onClose: () => void;
}

interface Availability {
  status?: AccrualStatus;
  maxDays: number;
  maxEnd: string | null;
  reason: string | null;
}

/** Quanto dá para dar a partir de `start` para esta pessoa (melhor período aquisitivo). */
function availabilityFor(
  emp: Employee,
  start: string,
  periods: VacationPeriod[],
  excludeId?: string,
  preferAccrualId?: string
): Availability {
  const others = periods.filter((p) => p.id !== excludeId);
  const statuses = accrualStatuses(emp, others);
  if (!statuses.length) {
    return { maxDays: 30, maxEnd: null, reason: 'Sem saldo cadastrado' };
  }
  const own = others
    .filter((p) => p.employeeId === emp.id && p.status !== 'cancelado')
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const inside = own.find((p) => p.startDate <= start && start <= p.endDate);
  if (inside) {
    return {
      maxDays: 0,
      maxEnd: null,
      reason: `Já de férias (${formatBr(inside.startDate, false)} → ${formatBr(inside.endDate, false)})`,
    };
  }
  const nextOwn = own.find((p) => p.startDate > start);
  const ordered = preferAccrualId
    ? [
        ...statuses.filter((s) => s.accrual.id === preferAccrualId),
        ...statuses.filter((s) => s.accrual.id !== preferAccrualId),
      ]
    : statuses;
  let lastReason = 'Sem saldo disponível';
  for (const s of ordered) {
    if (s.remaining <= 0) {
      lastReason = 'Saldo já todo agendado';
      continue;
    }
    if (start < s.earliest) {
      lastReason = `Só a partir de ${formatBr(s.earliest)}`;
      continue;
    }
    if (start > s.deadline) {
      lastReason = `Prazo venceu em ${formatBr(s.deadline)}`;
      continue;
    }
    let maxEnd = minIso(s.deadline, addDays(start, s.remaining - 1));
    if (nextOwn) maxEnd = minIso(maxEnd, addDays(nextOwn.startDate, -1));
    return {
      status: s,
      maxDays: diffDays(start, maxEnd) + 1,
      maxEnd,
      reason: null,
    };
  }
  return { maxDays: 0, maxEnd: null, reason: lastReason };
}

export const VacationEditorModal: React.FC<Props> = ({
  target,
  store,
  employees,
  cargos,
  setores,
  periods,
  rosterIds,
  onSave,
  onDelete,
  onClose,
}) => {
  const editing =
    target.mode === 'edit'
      ? periods.find((p) => p.id === target.periodId)
      : undefined;

  const [employeeId, setEmployeeId] = useState<string>(
    editing?.employeeId ?? (target.mode === 'new' ? target.employeeId ?? '' : '')
  );
  const [startDate, setStartDate] = useState<string>(
    editing?.startDate ?? (target.mode === 'new' ? target.date : '')
  );
  const [days, setDays] = useState<number>(editing?.days ?? 15);
  const [accrualId, setAccrualId] = useState<string | undefined>(
    editing?.accrualId
  );
  const [status, setStatus] = useState<VacationStatus>(
    editing?.status ?? 'planejado'
  );
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const emp = employees.find((e) => e.id === employeeId);
  const setorName = (e: Employee) =>
    setores.find((s) => s.id === e.setorId)?.name ?? '';

  const availability = useMemo(
    () =>
      emp && startDate
        ? availabilityFor(emp, startDate, periods, editing?.id, accrualId)
        : null,
    [emp, startDate, periods, editing?.id, accrualId]
  );

  // Ao escolher pessoa nova: ajusta dias para o bloco preferido/limite
  const pickEmployee = (id: string) => {
    setEmployeeId(id);
    setAccrualId(undefined);
    const e = employees.find((x) => x.id === id);
    if (!e || !startDate) return;
    const av = availabilityFor(e, startDate, periods, editing?.id);
    const pref =
      e.vacationPrefs?.splitDays?.[0] ??
      store.vacationRules?.defaultSplitDays?.[0] ??
      15;
    if (av.maxDays > 0) setDays(Math.min(pref, av.maxDays));
  };

  const effectiveAccrualId = accrualId ?? availability?.status?.accrual.id ?? null;
  const endDate = startDate && days > 0 ? addDays(startDate, days - 1) : startDate;

  const issues = useMemo(() => {
    if (!emp || !startDate || days < 1) return [];
    return validateCandidate({
      candidate: {
        id: editing?.id ?? '__new__',
        employeeId: emp.id,
        startDate,
        endDate,
      },
      accrualId: effectiveAccrualId,
      employees,
      cargos,
      store,
      periods,
    });
  }, [emp, startDate, endDate, days, effectiveAccrualId, employees, cargos, store, periods, editing?.id]);

  const errors = issues.filter((i) => i.level === 'error');
  const warns = issues.filter((i) => i.level === 'warn');

  const statuses = useMemo(
    () =>
      emp
        ? accrualStatuses(
            emp,
            periods.filter((p) => p.id !== editing?.id)
          )
        : [],
    [emp, periods, editing?.id]
  );

  const filteredEmployees = employees
    .filter((e) => e.name.toLowerCase().includes(query.toLowerCase()))
    .map((e) => ({
      e,
      av: startDate ? availabilityFor(e, startDate, periods, editing?.id) : null,
    }))
    .sort((a, b) => {
      const ao = (a.av?.maxDays ?? 0) > 0 ? 0 : 1;
      const bo = (b.av?.maxDays ?? 0) > 0 ? 0 : 1;
      return ao - bo || a.e.name.localeCompare(b.e.name);
    });

  const quickDays = useMemo(() => {
    const set = new Set<number>([
      ...(emp?.vacationPrefs?.splitDays ?? store.vacationRules?.defaultSplitDays ?? []),
      5,
      10,
      15,
      20,
      30,
    ]);
    if (availability?.maxDays) set.add(availability.maxDays);
    return [...set]
      .filter((n) => n > 0 && (!availability?.maxEnd || n <= availability.maxDays))
      .sort((a, b) => a - b);
  }, [emp, store.vacationRules, availability]);

  const handleSave = () => {
    if (!emp || errors.length) return;
    const p = makeVacationPeriod({
      id: editing?.id,
      employeeId: emp.id,
      storeId: store.id,
      startDate,
      endDate,
      status,
      notes: notes.trim() || undefined,
      parcel: editing?.parcel,
    });
    onSave({ ...p, accrualId: effectiveAccrualId ?? undefined });
  };

  const color = emp ? personColor(emp.id, rosterIds) : null;
  const win = availability?.status;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-3 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <CalendarRange className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {editing ? 'Editar férias' : 'Agendar férias'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {startDate ? `A partir de ${formatBr(startDate)}` : 'Escolha uma data'} · {store.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-[280px_1fr]">
          {/* Lista de colaboradores */}
          <div className="flex min-h-0 flex-col border-b border-slate-100 md:border-b-0 md:border-r">
            <div className="p-3">
              <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm focus-within:border-blue-400">
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar colaborador"
                  className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
                />
              </label>
            </div>
            <ul className="max-h-56 min-h-0 flex-1 overflow-y-auto px-2 pb-2 md:max-h-none">
              {filteredEmployees.map(({ e, av }) => {
                const c = personColor(e.id, rosterIds);
                const selected = e.id === employeeId;
                const ok = (av?.maxDays ?? 0) > 0;
                return (
                  <li key={e.id}>
                    <button
                      type="button"
                      onClick={() => pickEmployee(e.id)}
                      className={`mb-1 flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                        selected
                          ? 'bg-blue-50 ring-1 ring-blue-300'
                          : 'hover:bg-slate-50'
                      } ${ok || selected ? '' : 'opacity-55'}`}
                    >
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                        style={{ backgroundColor: c.soft, color: c.fg, boxShadow: `inset 0 0 0 1.5px ${c.border}` }}
                      >
                        {e.name.slice(0, 1)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-slate-800">
                          {e.name}
                        </span>
                        <span className={`block truncate text-[11px] ${ok ? 'text-emerald-700' : 'text-slate-400'}`}>
                          {ok
                            ? av?.maxEnd
                              ? `até ${av.maxDays} dias · fim ≤ ${formatBr(av.maxEnd, false)}`
                              : 'sem saldo cadastrado'
                            : av?.reason ?? setorName(e)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Formulário */}
          <div className="min-h-0 overflow-y-auto p-5">
            {!emp ? (
              <div className="flex h-full min-h-48 flex-col items-center justify-center text-center text-sm text-slate-500">
                <CalendarRange className="mb-2 h-8 w-8 text-slate-300" />
                Escolha o colaborador ao lado.
                <span className="mt-1 text-xs text-slate-400">
                  Em verde estão os que podem sair em {startDate ? formatBr(startDate) : 'esta data'}.
                </span>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="rounded-lg px-2.5 py-1 text-sm font-semibold"
                    style={{ backgroundColor: color?.soft, color: color?.fg }}
                  >
                    {emp.name}
                  </span>
                  <span className="text-xs text-slate-500">{setorName(emp)}</span>
                  {emp.admissionDate && (
                    <span className="text-xs text-slate-500">
                      · admissão {formatBr(emp.admissionDate)}
                    </span>
                  )}
                  {(emp.vacationPrefs?.tags ?? []).map((t) => (
                    <span
                      key={t}
                      className="rounded-full bg-pink-50 px-2 py-0.5 text-[10px] font-semibold text-pink-700"
                    >
                      {t}
                    </span>
                  ))}
                </div>

                {statuses.length > 1 && (
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Período aquisitivo
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {statuses.map((s) => {
                        const active = s.accrual.id === effectiveAccrualId;
                        return (
                          <button
                            key={s.accrual.id}
                            type="button"
                            onClick={() => setAccrualId(s.accrual.id)}
                            className={`rounded-xl border px-3 py-1.5 text-left text-[11px] transition ${
                              active
                                ? 'border-blue-400 bg-blue-50 text-blue-900'
                                : 'border-slate-200 text-slate-600 hover:border-slate-300'
                            }`}
                          >
                            <span className="block font-semibold">
                              {formatBr(s.accrual.periodStart, false)}/{s.accrual.periodStart.slice(2, 4)} →{' '}
                              {formatBr(s.accrual.periodEnd, false)}/{s.accrual.periodEnd.slice(2, 4)}
                              <span className="ml-1 font-normal text-slate-400">
                                {s.accrual.kind === 'V' ? 'vencido' : 'em aquisição'}
                              </span>
                            </span>
                            <span>
                              restam {s.remaining} · {formatBr(s.earliest, false)} até {formatBr(s.deadline)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Números grandes */}
                {win ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <Stat label="Direito no período" value={`${win.entitled} d`} />
                    <Stat label="Já agendado" value={`${win.used} d`} />
                    <Stat
                      label="Restam"
                      value={`${win.remaining} d`}
                      tone={win.remaining > 0 ? 'blue' : 'slate'}
                    />
                    <Stat
                      label="Pode terminar até"
                      value={availability?.maxEnd ? formatBr(availability.maxEnd) : '—'}
                      tone="rose"
                      hint={`limite ${formatBr(win.deadline)}`}
                    />
                  </div>
                ) : (
                  availability?.reason && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      {availability.reason}
                    </div>
                  )
                )}

                {win && (
                  <WindowBar
                    earliest={maxIso(win.earliest, `${startDate.slice(0, 4)}-01-01` < win.earliest ? win.earliest : addDays(win.deadline, -364))}
                    deadline={win.deadline}
                    blocks={win.periods}
                    candidateStart={startDate}
                    candidateEnd={endDate}
                    color={color?.bg ?? '#2563EB'}
                    invalid={errors.length > 0}
                  />
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="text-[11px] font-medium text-slate-600">
                    Início
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => e.target.value && setStartDate(e.target.value)}
                      className="mt-1 block w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-slate-600">
                    Dias
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={days}
                      onChange={(e) => setDays(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
                      className="mt-1 block w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-slate-600">
                    Fim
                    <input
                      type="date"
                      value={endDate}
                      min={startDate}
                      onChange={(e) => {
                        if (!e.target.value) return;
                        const n = diffDays(startDate, e.target.value) + 1;
                        if (n >= 1) setDays(Math.min(30, n));
                      }}
                      className="mt-1 block w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] text-slate-500">Rápido:</span>
                  {quickDays.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setDays(n)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        n === days
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {n === availability?.maxDays && availability?.maxEnd ? `${n} (máx.)` : `${n} d`}
                    </button>
                  ))}
                </div>

                {(errors.length > 0 || warns.length > 0) && (
                  <ul className="space-y-1.5">
                    {errors.map((i) => (
                      <li
                        key={i.text}
                        className="flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-800"
                      >
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        {i.text}
                      </li>
                    ))}
                    {warns.map((i) => (
                      <li
                        key={i.text}
                        className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800"
                      >
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        {i.text}
                      </li>
                    ))}
                  </ul>
                )}

                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <div className="mb-1 text-[11px] font-medium text-slate-600">Status</div>
                    <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                      {(['planejado', 'confirmado'] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setStatus(s)}
                          className={`rounded-md px-3 py-1 text-xs font-semibold capitalize transition ${
                            status === s ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="min-w-48 flex-1 text-[11px] font-medium text-slate-600">
                    Observação
                    <input
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Opcional"
                      className="mt-1 block w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">
          <div>
            {editing && (
              <button
                type="button"
                onClick={() => onDelete(editing.id)}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Excluir férias
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            {emp && startDate && (
              <span className="hidden text-xs text-slate-500 sm:inline">
                {formatBr(startDate)} → {formatBr(endDate)} · {days} dias
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!emp || errors.length > 0}
              onClick={handleSave}
              className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {editing ? 'Salvar' : 'Agendar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const Stat: React.FC<{
  label: string;
  value: string;
  tone?: 'slate' | 'blue' | 'rose';
  hint?: string;
}> = ({ label, value, tone = 'slate', hint }) => {
  const toneCls =
    tone === 'blue'
      ? 'bg-blue-50 text-blue-900'
      : tone === 'rose'
        ? 'bg-rose-50 text-rose-900'
        : 'bg-slate-50 text-slate-900';
  return (
    <div className={`rounded-xl px-3 py-2 ${toneCls}`}>
      <div className="text-[10px] font-medium uppercase tracking-wide opacity-70">{label}</div>
      <div className="text-base font-bold leading-tight">{value}</div>
      {hint && <div className="text-[10px] opacity-70">{hint}</div>}
    </div>
  );
};

/** Barra da janela permitida (início possível → data limite) com blocos e o candidato. */
const WindowBar: React.FC<{
  earliest: string;
  deadline: string;
  blocks: VacationPeriod[];
  candidateStart: string;
  candidateEnd: string;
  color: string;
  invalid: boolean;
}> = ({ earliest, deadline, blocks, candidateStart, candidateEnd, color, invalid }) => {
  const from = minIso(earliest, candidateStart);
  const to = maxIso(deadline, candidateEnd);
  const total = Math.max(1, diffDays(from, to) + 1);
  const pos = (iso: string) => (diffDays(from, iso) / total) * 100;
  const width = (s: string, e: string) => ((diffDays(s, e) + 1) / total) * 100;
  return (
    <div>
      <div className="relative h-7 overflow-hidden rounded-lg bg-slate-100">
        {/* fora da janela */}
        {from < earliest && (
          <div
            className="absolute inset-y-0 left-0 bg-[repeating-linear-gradient(45deg,#e2e8f0_0_4px,#f8fafc_4px_8px)]"
            style={{ width: `${pos(earliest)}%` }}
          />
        )}
        {to > deadline && (
          <div
            className="absolute inset-y-0 right-0 bg-[repeating-linear-gradient(45deg,#fecdd3_0_4px,#fff1f2_4px_8px)]"
            style={{ left: `${pos(addDays(deadline, 1))}%` }}
          />
        )}
        {blocks.map((b) => (
          <div
            key={b.id}
            className="absolute inset-y-1.5 rounded opacity-35"
            style={{ left: `${pos(b.startDate)}%`, width: `${width(b.startDate, b.endDate)}%`, backgroundColor: color }}
          />
        ))}
        <div
          className={`absolute inset-y-1 rounded-md ring-2 ${invalid ? 'ring-rose-500' : 'ring-white'}`}
          style={{
            left: `${pos(candidateStart)}%`,
            width: `${Math.max(0.8, width(candidateStart, candidateEnd))}%`,
            backgroundColor: invalid ? '#F43F5E' : color,
          }}
        />
        <div
          className="absolute inset-y-0 w-0.5 bg-rose-600"
          style={{ left: `calc(${pos(deadline) + width(deadline, deadline)}% - 1px)` }}
        />
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-slate-500">
        <span>Pode sair a partir de {formatBr(earliest)}</span>
        <span className="font-semibold text-rose-600">Limite {formatBr(deadline)}</span>
      </div>
    </div>
  );
};
