import React, { useState } from 'react';
import { X, UserPlus } from 'lucide-react';
import { Cargo, Employee, Setor, ShiftWindow } from '../types/schedule';
import {
  defaultPjCanCoverCargoIds,
  employeeCanCoverCargo,
} from '../engine/scheduleEngine';
import { formatMinutesToTime } from '../utils/time';

export interface QuickPjCoverRequest {
  day: number;
  cargoId?: string;
  startMin: number;
  endMin: number;
  reason: string;
}

interface QuickPjCoverModalProps {
  request: QuickPjCoverRequest;
  employees: Employee[];
  cargos: Cargo[];
  setores: Setor[];
  onAssignExistingPj: (
    empId: string,
    day: number,
    shift: ShiftWindow,
    coversCargoId?: string
  ) => void;
  onCreateAndAssignPj: (
    emp: Employee,
    day: number,
    shift: ShiftWindow,
    coversCargoId?: string
  ) => void;
  onClose: () => void;
}

export const QuickPjCoverModal: React.FC<QuickPjCoverModalProps> = ({
  request,
  employees,
  cargos,
  setores,
  onAssignExistingPj,
  onCreateAndAssignPj,
  onClose,
}) => {
  const pjEmployees = employees.filter((e) => e.contractType === 'PJ');
  const matchingPj =
    pjEmployees.find((e) => e.cargoId === request.cargoId) ??
    pjEmployees.find(
      (e) =>
        request.cargoId && employeeCanCoverCargo(e, request.cargoId, cargos)
    );

  const defaultCargoId = request.cargoId ?? cargos[0]?.id ?? '';
  const [cargoId, setCargoId] = useState(defaultCargoId);

  const [mode, setMode] = useState<'existing' | 'new'>(
    matchingPj ? 'existing' : 'new'
  );
  const [selectedPjId, setSelectedPjId] = useState(
    matchingPj?.id ?? pjEmployees[0]?.id ?? ''
  );

  const selectedCargoName =
    cargos.find((c) => c.id === cargoId)?.name ?? 'Apoio';

  const [newName, setNewName] = useState(`PJ ${selectedCargoName}`);
  const [hourlyRate, setHourlyRate] = useState(35);

  const [start, setStart] = useState(formatMinutesToTime(request.startMin));
  const [end, setEnd] = useState(formatMinutesToTime(request.endMin));
  const hasLongSpan = request.endMin - request.startMin > 360;
  const midLunch = request.startMin + Math.floor((request.endMin - request.startMin - 60) / 2);
  const [lunchStart, setLunchStart] = useState(
    hasLongSpan ? formatMinutesToTime(midLunch) : ''
  );
  const [lunchEnd, setLunchEnd] = useState(
    hasLongSpan ? formatMinutesToTime(midLunch + 60) : ''
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const shift: ShiftWindow = {
      start,
      lunchStart,
      lunchEnd,
      end,
    };

    const coverTarget = request.cargoId || cargoId;

    if (mode === 'existing' && selectedPjId) {
      onAssignExistingPj(selectedPjId, request.day, shift, coverTarget);
      return;
    }

    const cargoObj = cargos.find((c) => c.id === cargoId);
    const setorId = cargoObj?.setorId ?? setores[0]?.id ?? '';
    const newEmp: Employee = {
      id: `emp-pj-${Date.now()}`,
      name: newName.trim() || `PJ ${selectedCargoName}`,
      storeId: employees[0]?.storeId ?? 'store-1',
      setorId,
      cargoId,
      contractType: 'PJ',
      salary: Number(hourlyRate) * 40 || 1400,
      cltChargesPct: 0,
      current6x1: {
        start,
        lunchStart,
        lunchEnd,
        end,
        weeklyHours: 40,
        restDayOfWeek: 0,
      },
      restDays5x2: [0, 3],
      restMode: 'rotativa',
      shiftCode: 'PJ',
      pjNoFixedSchedule: true,
      pjAvailability: 'Alocado para cobertura de lacuna',
      pjHourlyRate: Number(hourlyRate) || 35,
      pjCanCoverCargoIds: defaultPjCanCoverCargoIds(
        { cargoId, contractType: 'PJ' },
        cargos
      ),
      allowOvertime: false,
    };
    onCreateAndAssignPj(newEmp, request.day, shift, coverTarget);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-blue-600" />
              Cobrir Horário com PJ — Dia {request.day}
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {request.reason}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Mode Switch if PJs already exist */}
          {pjEmployees.length > 0 && (
            <div className="inline-flex w-full bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setMode('existing')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'existing'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Usar PJ cadastrado
              </button>
              <button
                type="button"
                onClick={() => setMode('new')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'new'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                + Novo PJ rápido
              </button>
            </div>
          )}

          {mode === 'existing' && pjEmployees.length > 0 ? (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Selecionar PJ
              </label>
              <select
                value={selectedPjId}
                onChange={(e) => setSelectedPjId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {pjEmployees.map((pj) => {
                  const cName =
                    cargos.find((c) => c.id === pj.cargoId)?.name ?? '';
                  const extras = (pj.pjCanCoverCargoIds ?? [])
                    .map((id) => cargos.find((c) => c.id === id)?.name)
                    .filter(Boolean);
                  const extraLabel =
                    extras.length > 0 ? ` · cobre: ${extras.join(', ')}` : '';
                  return (
                    <option key={pj.id} value={pj.id}>
                      {pj.name} ({cName}{extraLabel})
                    </option>
                  );
                })}
              </select>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nome do PJ
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cargo
                  </label>
                  <select
                    value={cargoId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setCargoId(nextId);
                      const nextName =
                        cargos.find((c) => c.id === nextId)?.name ?? 'Apoio';
                      if (newName.startsWith('PJ ')) {
                        setNewName(`PJ ${nextName}`);
                      }
                    }}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    {cargos.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Valor/hora PJ (R$) — opcional
                </label>
                <input
                  type="number"
                  min={0}
                  value={hourlyRate}
                  onChange={(e) => setHourlyRate(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          {/* Pre-filled Shift Window */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="text-[11px] font-semibold text-slate-600">
              Horário sugerido para cobrir a lacuna (editável):
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Entrada
                </label>
                <input
                  type="time"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Saída
                </label>
                <input
                  type="time"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Início Almoço (opcional)
                </label>
                <input
                  type="time"
                  value={lunchStart}
                  onChange={(e) => setLunchStart(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Fim Almoço (opcional)
                </label>
                <input
                  type="time"
                  value={lunchEnd}
                  onChange={(e) => setLunchEnd(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              Confirmar Cobertura PJ
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
