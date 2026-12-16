import React, { useState } from 'react';
import { Copy, Plus, Trash2, X } from 'lucide-react';
import { Cargo, Setor } from '../types/schedule';
import { nextNumberedCargoName } from '../utils/cargoNames';

interface SetorCargoModalProps {
  setores: Setor[];
  cargos: Cargo[];
  onSaveSetores: (setores: Setor[]) => void;
  onSaveCargos: (cargos: Cargo[]) => void;
  onClose: () => void;
}

const COLOR_PALETTE = [
  '#EAB308',
  '#34D399',
  '#60A5FA',
  '#F59E0B',
  '#EC4899',
  '#8B5CF6',
  '#14B8A6',
  '#EF4444',
];

export const SetorCargoModal: React.FC<SetorCargoModalProps> = ({
  setores,
  cargos,
  onSaveSetores,
  onSaveCargos,
  onClose,
}) => {
  const [tab, setTab] = useState<'setores' | 'cargos'>('setores');

  // New Setor state
  const [newSetorName, setNewSetorName] = useState('');
  const [newSetorColor, setNewSetorColor] = useState(COLOR_PALETTE[0]);

  // New Cargo state
  const [newCargoName, setNewCargoName] = useState('');
  const [newCargoSetorId, setNewCargoSetorId] = useState(setores[0]?.id ?? '');
  const [newCargoColor, setNewCargoColor] = useState(COLOR_PALETTE[1]);
  const [newCargoRequired, setNewCargoRequired] = useState(false);
  const [newCargoMin, setNewCargoMin] = useState(1);

  const handleAddSetor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSetorName.trim()) return;
    onSaveSetores([
      ...setores,
      {
        id: `setor-${Date.now()}`,
        name: newSetorName.trim(),
        color: newSetorColor,
      },
    ]);
    setNewSetorName('');
  };

  const handleDeleteSetor = (id: string) => {
    onSaveSetores(setores.filter((s) => s.id !== id));
  };

  const handleDeleteAllSetores = () => {
    onSaveSetores([]);
  };

  const handleAddCargo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCargoName.trim()) return;
    onSaveCargos([
      ...cargos,
      {
        id: `cargo-${Date.now()}`,
        setorId: newCargoSetorId || setores[0]?.id || '',
        name: newCargoName.trim(),
        color: newCargoColor,
        requiredWhileOpen: newCargoRequired,
        minPerHour: Number(newCargoMin) || 0,
      },
    ]);
    setNewCargoName('');
  };

  const handleToggleCargoRequired = (id: string) => {
    onSaveCargos(
      cargos.map((c) => {
        if (c.id !== id) return c;
        const requiredWhileOpen = !c.requiredWhileOpen;
        return {
          ...c,
          requiredWhileOpen,
          // Obrigatório passa a exigir presença; opcional mantém o mínimo salvo para religar depois.
          minPerHour: requiredWhileOpen
            ? Math.max(1, c.minPerHour || 0)
            : c.minPerHour,
        };
      })
    );
  };

  const handleDeleteCargo = (id: string) => {
    onSaveCargos(cargos.filter((c) => c.id !== id));
  };

  const handleDuplicateCargo = (id: string) => {
    const source = cargos.find((c) => c.id === id);
    if (!source) return;
    const name = nextNumberedCargoName(
      source.name,
      cargos.map((c) => c.name)
    );
    onSaveCargos([
      ...cargos,
      {
        ...source,
        id: `cargo-${Date.now()}`,
        name,
      },
    ]);
  };

  const handleDeleteAllCargos = () => {
    onSaveCargos([]);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Gerenciar Setores e Cargos
            </h3>
            <p className="text-xs text-slate-500">
              Organize os setores da empresa e defina os cargos obrigatórios na escala.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 px-6 gap-6">
          <button
            onClick={() => setTab('setores')}
            className={`py-2.5 text-xs font-semibold border-b-2 transition-colors ${tab === 'setores'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
          >
            Setores ({setores.length})
          </button>
          <button
            onClick={() => setTab('cargos')}
            className={`py-2.5 text-xs font-semibold border-b-2 transition-colors ${tab === 'cargos'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
          >
            Cargos ({cargos.length})
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {tab === 'setores' ? (
            <>
              <form onSubmit={handleAddSetor} className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Novo Setor
                  </label>
                  <input
                    type="text"
                    value={newSetorName}
                    onChange={(e) => setNewSetorName(e.target.value)}
                    placeholder="Ex: Logística, Administrativo..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cor
                  </label>
                  <input
                    type="color"
                    value={newSetorColor}
                    onChange={(e) => setNewSetorColor(e.target.value)}
                    className="w-10 h-8 p-0.5 rounded border border-slate-300 cursor-pointer"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar
                </button>
              </form>

              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">
                  Setores cadastrados ({setores.length})
                </span>
                {setores.length > 0 && (
                  <button
                    type="button"
                    onClick={handleDeleteAllSetores}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:text-red-700 hover:bg-red-50 px-2.5 py-1 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Apagar todos os setores
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {setores.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-400">
                    Nenhum setor cadastrado.
                  </div>
                ) : (
                  setores.map((s) => (
                    <div
                      key={s.id}
                      className="px-4 py-2.5 flex items-center justify-between bg-white"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: s.color }}
                        />
                        <span className="text-xs font-semibold text-slate-800">
                          {s.name}
                        </span>
                      </div>
                      <button
                        onClick={() => handleDeleteSetor(s.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600"
                        title="Remover setor"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            <>
              <form
                onSubmit={handleAddCargo}
                className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Nome do Cargo
                    </label>
                    <input
                      type="text"
                      value={newCargoName}
                      onChange={(e) => setNewCargoName(e.target.value)}
                      placeholder="Ex: Atendente 1, Balconista 2..."
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Setor
                    </label>
                    <select
                      value={newCargoSetorId}
                      onChange={(e) => setNewCargoSetorId(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      {setores.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-600">Cor:</span>
                      <input
                        type="color"
                        value={newCargoColor}
                        onChange={(e) => setNewCargoColor(e.target.value)}
                        className="w-7 h-6 p-0.5 rounded border border-slate-300 cursor-pointer"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-600">Mín/h:</span>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={newCargoMin}
                        onChange={(e) => setNewCargoMin(Number(e.target.value))}
                        className="w-12 px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newCargoRequired}
                        onChange={(e) => setNewCargoRequired(e.target.checked)}
                      />
                      Obrigatório loja aberta
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar Cargo
                  </button>
                </div>
              </form>

              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">
                  Cargos cadastrados ({cargos.length})
                </span>
                {cargos.length > 0 && (
                  <button
                    type="button"
                    onClick={handleDeleteAllCargos}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:text-red-700 hover:bg-red-50 px-2.5 py-1 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Apagar todos os cargos
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {cargos.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-400">
                    Nenhum cargo cadastrado.
                  </div>
                ) : (
                  cargos.map((c) => {
                    const setorName =
                      setores.find((s) => s.id === c.setorId)?.name ?? 'Sem setor';
                    return (
                      <div
                        key={c.id}
                        className="px-4 py-2.5 flex items-center justify-between bg-white"
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-1.5 h-5 rounded-full"
                            style={{ backgroundColor: c.color }}
                          />
                          <div>
                            <div className="text-xs font-semibold text-slate-800">
                              {c.name}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Setor: {setorName}
                              {c.requiredWhileOpen
                                ? ` · Mín/h: ${Math.max(1, c.minPerHour || 0)}${
                                    (c.requiredDailyMin ?? 0) > 0
                                      ? ` · ≥${c.requiredDailyMin}/dia`
                                      : ''
                                  }`
                                : ' · sem cobertura obrigatória'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleCargoRequired(c.id)}
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${c.requiredWhileOpen
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : 'bg-slate-50 text-slate-500 border-slate-200'
                              }`}
                          >
                            {c.requiredWhileOpen ? 'Obrigatório' : 'Opcional'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateCargo(c.id)}
                            className="p-1.5 text-slate-400 hover:text-blue-600"
                            title="Duplicar como cargo numerado (ex: Atendente 2)"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteCargo(c.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600"
                            title="Remover cargo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
