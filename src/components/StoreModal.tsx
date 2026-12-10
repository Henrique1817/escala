import React, { useState } from 'react';
import { X } from 'lucide-react';
import { StoreConfig } from '../types/schedule';

interface StoreModalProps {
  store: StoreConfig;
  onSave: (store: StoreConfig) => void;
  onClose: () => void;
}

export const StoreModal: React.FC<StoreModalProps> = ({
  store,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState(store.name);
  const [openTime, setOpenTime] = useState(store.openTime);
  const [closeTime, setCloseTime] = useState(store.closeTime);
  const [saturdayOpenTime, setSaturdayOpenTime] = useState(
    store.saturdayOpenTime ?? '08:00'
  );
  const [saturdayCloseTime, setSaturdayCloseTime] = useState(
    store.saturdayCloseTime ?? '20:00'
  );
  const [minPeople, setMinPeople] = useState(store.minPeople);
  const [targetWeeklyHours5x2, setTargetWeeklyHours5x2] = useState(
    store.targetWeeklyHours5x2
  );
  const [overtimeMult, setOvertimeMult] = useState(
    store.overtimeHourlyMultiplier
  );
  const [holidaysText, setHolidaysText] = useState(store.holidays.join(', '));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const holidays = holidaysText
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n) && n >= 1 && n <= 31);

    onSave({
      ...store,
      name: name.trim() || store.name,
      openTime,
      closeTime,
      saturdayOpenTime,
      saturdayCloseTime,
      minPeople: Math.max(1, Number(minPeople) || 1),
      targetWeeklyHours5x2: Number(targetWeeklyHours5x2) || 42,
      overtimeHourlyMultiplier: Number(overtimeMult) || 1.5,
      holidays,
      closedWeekdays: store.closedWeekdays ?? [0],
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            Configurações da Loja & 5x2
          </h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            Domingo: loja fechada. Todos têm 2 folgas/semana (domingo fixo + 1 dia rotativo).
          </p>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nome da Unidade / Loja
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Abertura (Seg–Sex)
              </label>
              <input
                type="time"
                value={openTime}
                onChange={(e) => setOpenTime(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Fechamento (Seg–Sex)
              </label>
              <input
                type="time"
                value={closeTime}
                onChange={(e) => setCloseTime(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Abertura (Sábados e Feriados)
              </label>
              <input
                type="time"
                value={saturdayOpenTime}
                onChange={(e) => setSaturdayOpenTime(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Fechamento (Sábados e Feriados)
              </label>
              <input
                type="time"
                value={saturdayCloseTime}
                onChange={(e) => setSaturdayCloseTime(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mínimo de pessoas/hora
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={minPeople}
                onChange={(e) => setMinPeople(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jornada alvo 5x2 (h/sem)
              </label>
              <select
                value={targetWeeklyHours5x2}
                onChange={(e) =>
                  setTargetWeeklyHours5x2(Number(e.target.value))
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                <option value={42}>42h (8h24/dia)</option>
                <option value={40}>40h (8h00/dia)</option>
                <option value={36}>36h (7h12/dia)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Fator Hora Extra (ex: 1.5 = +50%)
              </label>
              <input
                type="number"
                step={0.1}
                min={1}
                max={3}
                value={overtimeMult}
                onChange={(e) => setOvertimeMult(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Feriados (dias do mês)
              </label>
              <input
                type="text"
                value={holidaysText}
                onChange={(e) => setHolidaysText(e.target.value)}
                placeholder="Ex: 25, 1"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Loja trabalha nesses dias (horário de sábado). Só o Natal (25)
                é folga de todo mundo — nessa semana a 2ª folga é o dia 25.
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              Salvar Loja
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
