import React from 'react';
import {
  Plus,
  Pencil,
  ArrowRight,
  Sparkles,
  Layers,
  Trash2,
} from 'lucide-react';
import { Cargo, Employee, Setor, StoreConfig } from '../types/schedule';
import {
  calculateEmployeeMonthlyCost,
  convert6x1To5x2Shift,
  isFarmaceuticoEmployee,
} from '../engine/scheduleEngine';
import {
  WEEKDAY_NAMES,
  formatCurrencyBRL,
  formatMinutesToDuration,
  formatShiftParts,
} from '../utils/time';

interface TeamDirectoryViewProps {
  employees: Employee[];
  setores: Setor[];
  cargos: Cargo[];
  store: StoreConfig;
  selectedSetorId: string;
  onEditEmployee: (emp: Employee) => void;
  onDeleteEmployee: (empId: string) => void;
  onDeleteAllEmployees: () => void;
  onAddEmployee: () => void;
  onOpenSetorCargoModal: () => void;
}

function turnoLabel(emp: Employee): string {
  if (emp.turno === 'tarde') return 'Tarde';
  if (emp.turno === 'intermediario') return 'Intermediário';
  if (emp.turno === 'manha') return 'Manhã';
  return `Cód. ${emp.shiftCode}`;
}

function ShiftBreakdown({
  shift,
  accent = 'slate',
}: {
  shift: {
    start?: string;
    lunchStart?: string;
    lunchEnd?: string;
    end?: string;
  } | null;
  accent?: 'slate' | 'emerald';
}) {
  const parts = formatShiftParts(shift);
  if (!parts) {
    return <span className="text-slate-400">—</span>;
  }
  const value =
    accent === 'emerald' ? 'text-emerald-800' : 'text-slate-800';
  const muted =
    accent === 'emerald' ? 'text-emerald-700/80' : 'text-slate-500';

  return (
    <div className="space-y-0.5 min-w-[9.5rem]" title={parts.full}>
      <div className={`font-mono text-[11px] font-semibold ${value}`}>
        <span className={muted}>E</span> {parts.entrada}
      </div>
      {parts.almoco ? (
        <div className={`font-mono text-[11px] font-semibold ${value}`}>
          <span className={muted}>A</span> {parts.almoco}
        </div>
      ) : (
        <div className={`text-[10px] ${muted}`}>Sem almoço</div>
      )}
      <div className={`font-mono text-[11px] font-semibold ${value}`}>
        <span className={muted}>S</span> {parts.saida}
      </div>
    </div>
  );
}

export const TeamDirectoryView: React.FC<TeamDirectoryViewProps> = ({
  employees,
  setores,
  cargos,
  store,
  selectedSetorId,
  onEditEmployee,
  onDeleteEmployee,
  onDeleteAllEmployees,
  onAddEmployee,
  onOpenSetorCargoModal,
}) => {
  const filtered =
    selectedSetorId === 'all'
      ? employees
      : employees.filter((e) => e.setorId === selectedSetorId);

  const totalCost = filtered.reduce(
    (sum, emp) => sum + calculateEmployeeMonthlyCost(emp),
    0
  );

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
      <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900">
            Equipe, Salários e Conversão 6x1 → 5x2
          </h2>
          <p className="text-xs text-slate-500">
            {filtered.length} colaboradores · Custo mensal total (com encargos
            CLT):{' '}
            <strong className="text-slate-900">
              {formatCurrencyBRL(totalCost)}
            </strong>
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            E = entrada · A = almoço · S = saída — horários convertidos são
            respeitados na escala e na distribuição de almoços.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {employees.length > 0 && (
            <button
              onClick={onDeleteAllEmployees}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Apagar todos
            </button>
          )}
          <button
            onClick={onOpenSetorCargoModal}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
          >
            <Layers className="w-3.5 h-3.5" />
            Setores & Cargos
          </button>
          <button
            onClick={onAddEmployee}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Novo Funcionário
          </button>
        </div>
      </div>

      {/* Mobile cards */}
      <div className="md:hidden divide-y divide-slate-100">
        {filtered.length === 0 ? (
          <div className="px-4 py-10 text-center text-xs text-slate-400">
            Nenhum funcionário cadastrado.
          </div>
        ) : (
          filtered.map((emp) => {
            const cargo = cargos.find((c) => c.id === emp.cargoId);
            const setor = setores.find((s) => s.id === emp.setorId);
            const isPJ = emp.contractType === 'PJ';
            const converted5x2 = convert6x1To5x2Shift(emp, store);
            return (
              <div key={emp.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900">{emp.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {turnoLabel(emp)}
                      {emp.turno ? ` · #${emp.shiftCode}` : ''}
                      {' · '}
                      {cargo?.name ?? 'Sem cargo'}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      isPJ
                        ? 'bg-purple-100 text-purple-700'
                        : 'bg-blue-50 text-blue-700 border border-blue-200'
                    }`}
                  >
                    {isPJ ? 'PJ' : 'CLT'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <div className="text-[10px] uppercase font-bold text-slate-400 mb-1">
                      6x1
                    </div>
                    {isPJ && emp.pjNoFixedSchedule ? (
                      <span className="text-purple-700 text-[11px]">
                        Sem horário fixo
                      </span>
                    ) : (
                      <ShiftBreakdown shift={emp.current6x1} />
                    )}
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-bold text-emerald-600 mb-1">
                      5x2
                    </div>
                    {isPJ && emp.pjNoFixedSchedule ? (
                      <div className="space-y-0.5">
                        <span className="text-[11px] text-purple-600">
                          {emp.pjAvailability ?? 'Flexível / sob demanda'}
                        </span>
                        {isFarmaceuticoEmployee(emp, cargos) && (
                          <div className="text-[10px] font-semibold text-emerald-700">
                            Todos os dias · sem 2ª folga
                          </div>
                        )}
                      </div>
                    ) : (
                      <ShiftBreakdown shift={converted5x2} accent="emerald" />
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">
                    {formatCurrencyBRL(emp.salary)}
                  </span>
                  <div className="flex gap-1">
                    <button
                      onClick={() => onEditEmployee(emp)}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 border border-slate-200"
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => onDeleteEmployee(emp.id)}
                      className="p-1.5 rounded-lg text-slate-400 border border-slate-200"
                      title="Excluir"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="text-[10px] text-slate-400">
                  {setor?.name ?? 'Sem setor'}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full min-w-[1100px] text-left border-collapse">
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <th className="px-6 py-3">Colaborador</th>
              <th className="px-4 py-3">Setor / Cargo</th>
              <th className="px-4 py-3">Regime</th>
              <th className="px-4 py-3">Salário / Custo</th>
              <th className="px-4 py-3">
                Horário 6x1
                <span className="block font-medium normal-case tracking-normal text-slate-400">
                  E · A · S
                </span>
              </th>
              <th className="px-4 py-3">
                Convertido 5x2
                <span className="block font-medium normal-case tracking-normal text-emerald-600/80">
                  E · A · S (respeitado na escala)
                </span>
              </th>
              <th className="px-6 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-6 py-10 text-center text-xs text-slate-400"
                >
                  Nenhum funcionário cadastrado. Clique em{' '}
                  <strong className="text-slate-600">+ Novo Funcionário</strong>{' '}
                  para começar do zero.
                </td>
              </tr>
            ) : (
              filtered.map((emp) => {
                const cargo = cargos.find((c) => c.id === emp.cargoId);
                const setor = setores.find((s) => s.id === emp.setorId);
                const isPJ = emp.contractType === 'PJ';
                const totalEmpCost = calculateEmployeeMonthlyCost(emp);
                const converted5x2 = convert6x1To5x2Shift(emp, store);

                return (
                  <tr
                    key={emp.id}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="px-6 py-3.5">
                      <div className="font-bold text-slate-900">{emp.name}</div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-1.5 flex-wrap">
                        <span>{turnoLabel(emp)}</span>
                        {emp.turno && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span>#{emp.shiftCode}</span>
                          </>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{
                            backgroundColor: cargo?.color ?? '#94a3b8',
                          }}
                        />
                        <span className="font-semibold text-slate-800">
                          {cargo?.name ?? 'Sem cargo'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 pl-4">
                        {setor?.name ?? 'Sem setor'}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      {isPJ ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-purple-100 text-purple-700">
                          <Sparkles className="w-3 h-3" />
                          PJ
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                          CLT
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="font-bold text-slate-900">
                        {formatCurrencyBRL(emp.salary)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {isPJ
                          ? 'Sem encargos CLT'
                          : emp.cltChargesPct > 0
                            ? `Custo: ${formatCurrencyBRL(totalEmpCost)} (+${emp.cltChargesPct}%)`
                            : 'Sem encargos aplicados'}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      {isPJ && emp.pjNoFixedSchedule ? (
                        <span className="text-purple-700 font-medium">
                          Sem horário fixo
                        </span>
                      ) : (
                        <div>
                          <ShiftBreakdown shift={emp.current6x1} />
                          {emp.current6x1.saturday && (
                            <div className="font-mono text-[10px] text-amber-700 mt-1">
                              Sáb {emp.current6x1.saturday.start}–
                              {emp.current6x1.saturday.end}
                            </div>
                          )}
                          <div className="text-[10px] text-slate-400 mt-1">
                            {emp.restMode === 'fixa'
                              ? 'Fixa: '
                              : 'Rotativa (Sem.1: '}
                            {WEEKDAY_NAMES[
                              emp.current6x1.restDayOfWeek
                            ].slice(0, 3)}
                            {emp.restMode === 'fixa' ? '' : ')'} ·{' '}
                            {formatMinutesToDuration(
                              Math.round(emp.current6x1.weeklyHours * 60)
                            )}
                          </div>
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      {isPJ && emp.pjNoFixedSchedule ? (
                        <div className="space-y-1">
                          <span className="text-[11px] text-purple-600 bg-purple-50 px-2 py-1 rounded-lg border border-purple-200 inline-block">
                            Alocação flexível / sob demanda
                          </span>
                          {emp.pjAvailability && (
                            <div className="text-[10px] text-purple-700/80">
                              {emp.pjAvailability}
                            </div>
                          )}
                          {isFarmaceuticoEmployee(emp, cargos) && (
                            <div className="text-[10px] font-semibold text-emerald-700">
                              Todos os dias · sem 2ª folga
                            </div>
                          )}
                        </div>
                      ) : (
                        <div>
                          <div className="flex items-start gap-1">
                            <ArrowRight className="w-3 h-3 text-emerald-500 mt-0.5 shrink-0" />
                            <ShiftBreakdown
                              shift={converted5x2}
                              accent="emerald"
                            />
                          </div>
                          <div className="text-[10px] text-slate-400 mt-1 pl-4">
                            {isFarmaceuticoEmployee(emp, cargos) ? (
                              <span className="font-semibold text-emerald-700">
                                Todos os dias · sem 2ª folga
                              </span>
                            ) : (
                              <>
                                Dom +{' '}
                                {WEEKDAY_NAMES[
                                  emp.restDays5x2.find((d) => d !== 0) ??
                                    emp.restDays5x2[1] ??
                                    2
                                ].slice(0, 3)}
                                {emp.restMode === 'fixa'
                                  ? ' (fixa)'
                                  : ' (rot.)'}
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </td>

                    <td className="px-6 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => onEditEmployee(emp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-blue-700 hover:bg-blue-50 border border-slate-200 transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Editar
                        </button>
                        <button
                          onClick={() => onDeleteEmployee(emp.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 border border-slate-200 transition-colors"
                          title="Excluir funcionário"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
