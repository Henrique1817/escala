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
} from '../engine/scheduleEngine';
import {
  WEEKDAY_NAMES,
  formatCurrencyBRL,
  formatMinutesToDuration,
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
      <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Equipe, Salários e Conversão 6x1 → 5x2
          </h2>
          <p className="text-xs text-slate-500">
            {filtered.length} colaboradores · Custo mensal total (com encargos CLT):{' '}
            <strong className="text-slate-900">
              {formatCurrencyBRL(totalCost)}
            </strong>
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

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <th className="px-6 py-3">Colaborador</th>
              <th className="px-4 py-3">Setor / Cargo</th>
              <th className="px-4 py-3">Regime</th>
              <th className="px-4 py-3">Salário / Custo</th>
              <th className="px-4 py-3">Horário Atual (6x1)</th>
              <th className="px-4 py-3">Convertido (5x2)</th>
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
                        <span>
                          {emp.turno === 'tarde'
                            ? 'Tarde'
                            : emp.turno === 'intermediario'
                              ? 'Intermediário'
                              : emp.turno === 'manha'
                                ? 'Manhã'
                                : `Cód. ${emp.shiftCode}`}
                        </span>
                        {emp.turno && (
                          <span className="text-slate-300">·</span>
                        )}
                        {emp.turno && (
                          <span>#{emp.shiftCode}</span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: cargo?.color ?? '#94a3b8' }}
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

                    <td className="px-4 py-3.5">
                      {isPJ && emp.pjNoFixedSchedule ? (
                        <span className="text-purple-700 font-medium">
                          Sem horário fixo
                        </span>
                      ) : (
                        <div>
                          <div className="font-mono font-semibold text-slate-700">
                            {emp.current6x1.start}–{emp.current6x1.end}
                          </div>
                          {emp.current6x1.saturday && (
                            <div className="font-mono text-[11px] text-amber-700">
                              Sáb {emp.current6x1.saturday.start}–{emp.current6x1.saturday.end}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-400">
                            {emp.restMode === 'fixa' ? 'Fixa: ' : 'Rotativa (Sem.1: '}
                            {WEEKDAY_NAMES[emp.current6x1.restDayOfWeek].slice(0, 3)}
                            {emp.restMode === 'fixa' ? '' : ')'} ·{' '}
                            {formatMinutesToDuration(
                              Math.round(emp.current6x1.weeklyHours * 60)
                            )}
                          </div>
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5">
                      {isPJ && emp.pjNoFixedSchedule ? (
                        <span className="text-[11px] text-purple-600 bg-purple-50 px-2 py-1 rounded-lg border border-purple-200">
                          Alocação flexível / sob demanda
                        </span>
                      ) : (
                        <div>
                          <div className="font-mono font-bold text-emerald-700 flex items-center gap-1">
                            <ArrowRight className="w-3 h-3 text-emerald-500" />
                            {converted5x2.start}–{converted5x2.end}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Dom +{' '}
                            {WEEKDAY_NAMES[
                              emp.restDays5x2.find((d) => d !== 0) ??
                                emp.restDays5x2[1] ??
                                2
                            ].slice(0, 3)}
                            {emp.restMode === 'fixa' ? ' (fixa)' : ' (rot.)'}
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
