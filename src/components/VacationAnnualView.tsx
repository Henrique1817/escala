import React, { useMemo, useState } from 'react';
import {
  Cargo,
  Employee,
  StoreConfig,
  VacationPeriod,
} from '../types/schedule';
import {
  makeVacationPeriod,
  rangesOverlap,
  validateVacationPeriod,
} from '../domain/vacations';
import { MONTH_NAMES } from '../utils/time';

interface VacationAnnualViewProps {
  year: number;
  store: StoreConfig;
  employees: Employee[];
  cargos: Cargo[];
  vacationPeriods: VacationPeriod[];
  onChangeVacations: (periods: VacationPeriod[]) => void;
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

function iso(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export const VacationAnnualView: React.FC<VacationAnnualViewProps> = ({
  year,
  store,
  employees,
  cargos,
  vacationPeriods,
  onChangeVacations,
}) => {
  const maxPerCargo = store.maxSimultaneousVacationsPerCargo ?? 1;
  const [empId, setEmpId] = useState(employees[0]?.id ?? '');
  const [startDate, setStartDate] = useState(`${year}-01-15`);
  const [endDate, setEndDate] = useState(`${year}-01-24`);
  const [error, setError] = useState<string | null>(null);

  const storePeriods = useMemo(
    () =>
      vacationPeriods.filter(
        (p) => p.storeId === store.id && p.status !== 'cancelado'
      ),
    [vacationPeriods, store.id]
  );

  const riskByDay = useMemo(() => {
    const map: Record<string, { count: number; byCargo: Record<string, number> }> =
      {};
    for (let m = 0; m < 12; m++) {
      const dim = daysInMonth(year, m);
      for (let d = 1; d <= dim; d++) {
        const key = iso(year, m, d);
        const onVac = storePeriods.filter(
          (p) => p.startDate <= key && key <= p.endDate
        );
        const byCargo: Record<string, number> = {};
        for (const p of onVac) {
          const emp = employees.find((e) => e.id === p.employeeId);
          if (!emp) continue;
          byCargo[emp.cargoId] = (byCargo[emp.cargoId] ?? 0) + 1;
        }
        map[key] = { count: onVac.length, byCargo };
      }
    }
    return map;
  }, [storePeriods, employees, year]);

  const wouldViolate = (start: string, end: string, employeeId: string) => {
    const emp = employees.find((e) => e.id === employeeId);
    if (!emp) return 'Funcionário inválido.';
    const cargo = cargos.find((c) => c.id === emp.cargoId);
    if (!cargo?.requiredWhileOpen) return null;

    const cur = new Date(start + 'T12:00:00');
    const last = new Date(end + 'T12:00:00');
    while (cur <= last) {
      const key = cur.toISOString().slice(0, 10);
      const sameCargo = storePeriods.filter((p) => {
        if (p.employeeId === employeeId) return false;
        if (!(p.startDate <= key && key <= p.endDate)) return false;
        const other = employees.find((e) => e.id === p.employeeId);
        return other?.cargoId === emp.cargoId;
      }).length;
      if (sameCargo + 1 > maxPerCargo) {
        return `Violaria mínimo: ${cargo.name} com ${sameCargo + 1} em férias em ${key} (máx. ${maxPerCargo}).`;
      }
      cur.setDate(cur.getDate() + 1);
    }
    return null;
  };

  const handleAdd = () => {
    if (!empId) {
      setError('Selecione um colaborador.');
      return;
    }
    const draft = makeVacationPeriod({
      employeeId: empId,
      storeId: store.id,
      startDate,
      endDate,
      status: 'confirmado',
    });
    const overlap = validateVacationPeriod(draft, vacationPeriods);
    if (overlap) {
      setError(overlap);
      return;
    }
    const rule = wouldViolate(startDate, endDate, empId);
    if (rule) {
      setError(rule);
      return;
    }
    setError(null);
    onChangeVacations([...vacationPeriods, draft]);
  };

  const handleCancel = (id: string) => {
    onChangeVacations(
      vacationPeriods.map((p) =>
        p.id === id ? { ...p, status: 'cancelado' as const } : p
      )
    );
  };

  const suggestWindow = () => {
    if (!empId) return;
    const emp = employees.find((e) => e.id === empId);
    if (!emp) return;
    for (let m = 0; m < 12; m++) {
      const dim = daysInMonth(year, m);
      for (let d = 1; d <= dim - 9; d++) {
        const s = iso(year, m, d);
        const e = iso(year, m, d + 9);
        if (
          storePeriods.some(
            (p) =>
              p.employeeId === empId &&
              rangesOverlap(s, e, p.startDate, p.endDate)
          )
        ) {
          continue;
        }
        if (!wouldViolate(s, e, empId) && !validateVacationPeriod(
          { id: 'tmp', employeeId: empId, startDate: s, endDate: e, status: 'confirmado' },
          vacationPeriods
        )) {
          setStartDate(s);
          setEndDate(e);
          setError(null);
          return;
        }
      }
    }
    setError('Não achei janela de 10 dias sem violar mínimos neste ano.');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-3 justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Distribuição anual de férias — {year}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {store.name} · máx. {maxPerCargo} do mesmo cargo obrigatório em
              férias no mesmo dia
            </p>
          </div>
          <div className="flex flex-wrap gap-2 items-end">
            <label className="text-xs text-slate-600">
              Colaborador
              <select
                className="mt-1 block border border-slate-200 rounded-lg px-2 py-1.5 text-sm"
                value={empId}
                onChange={(e) => setEmpId(e.target.value)}
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-slate-600">
              Início
              <input
                type="date"
                className="mt-1 block border border-slate-200 rounded-lg px-2 py-1.5 text-sm"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </label>
            <label className="text-xs text-slate-600">
              Fim
              <input
                type="date"
                className="mt-1 block border border-slate-200 rounded-lg px-2 py-1.5 text-sm"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </label>
            <button
              type="button"
              onClick={suggestWindow}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              Sugerir 10 dias
            </button>
            <button
              type="button"
              onClick={handleAdd}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700"
            >
              Adicionar férias
            </button>
          </div>
        </div>
        {error && (
          <p className="mt-3 text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2">
            {error}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {MONTH_NAMES.map((name, m) => {
          const dim = daysInMonth(year, m);
          return (
            <div
              key={name}
              className="bg-white border border-slate-200 rounded-xl p-3"
            >
              <div className="text-xs font-semibold text-slate-800 mb-2">
                {name}
              </div>
              <div className="grid grid-cols-7 gap-0.5">
                {Array.from({ length: dim }, (_, i) => {
                  const d = i + 1;
                  const key = iso(year, m, d);
                  const info = riskByDay[key];
                  const risk = Object.entries(info?.byCargo ?? {}).some(
                    ([cargoId, n]) => {
                      const c = cargos.find((x) => x.id === cargoId);
                      return Boolean(c?.requiredWhileOpen) && n >= maxPerCargo;
                    }
                  );
                  const hasVac = (info?.count ?? 0) > 0;
                  return (
                    <div
                      key={key}
                      title={`${key}: ${info?.count ?? 0} em férias`}
                      className={`h-5 rounded-sm text-[9px] flex items-center justify-center ${
                        risk
                          ? 'bg-rose-500 text-white'
                          : hasVac
                            ? 'bg-amber-300 text-amber-950'
                            : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {d}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 text-sm font-semibold text-slate-800">
          Períodos confirmados
        </div>
        <ul className="divide-y divide-slate-100">
          {storePeriods.length === 0 && (
            <li className="px-4 py-6 text-sm text-slate-500">
              Nenhum período de férias nesta loja.
            </li>
          )}
          {storePeriods.map((p) => {
            const emp = employees.find((e) => e.id === p.employeeId);
            return (
              <li
                key={p.id}
                className="px-4 py-3 flex items-center justify-between gap-3 text-sm"
              >
                <div>
                  <div className="font-medium text-slate-900">
                    {emp?.name ?? p.employeeId}
                  </div>
                  <div className="text-xs text-slate-500">
                    {p.startDate} → {p.endDate} · {p.days} dias · {p.status}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCancel(p.id)}
                  className="text-xs font-medium text-rose-600 hover:underline"
                >
                  Cancelar
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};
