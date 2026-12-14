import React, { useState, useRef, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Store,
  Plus,
  Undo2,
  Redo2,
  Layers,
  RotateCcw,
  CalendarDays,
  BarChart3,
  Users,
  CalendarRange,
  Wand2,
  PieChart,
} from 'lucide-react';
import {
  Cargo,
  CompanyMeta,
  Employee,
  ScheduleMode,
  Setor,
  StoreConfig,
} from '../types/schedule';
import { MONTH_NAMES } from '../utils/time';
import { CustomSelect } from './CustomSelect';

export type ActiveView =
  | 'calendar'
  | 'timeline'
  | 'team'
  | 'analytics'
  | 'vacations';

interface TopHeaderProps {
  store: StoreConfig;
  stores?: StoreConfig[];
  activeStoreId?: string;
  onSelectStore?: (storeId: string) => void;
  onAddStore?: () => void;
  companyName?: string;
  workspaceSlug?: string;
  companies?: CompanyMeta[];
  onSelectCompany?: (slug: string) => void;
  setores: Setor[];
  cargos: Cargo[];
  employees: Employee[];
  selectedSetorId: string;
  onSelectSetor: (setorId: string) => void;
  selectedEmployeeId: string;
  onSelectEmployee: (empId: string) => void;
  year: number;
  monthIndex: number;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  mode: ScheduleMode;
  onChangeMode: (mode: ScheduleMode) => void;
  activeView: ActiveView;
  onChangeView: (view: ActiveView) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenStoreModal: () => void;
  onOpenSetorCargoModal: () => void;
  onOpenAddEmployee: (cargoId?: string) => void;
  onOptimizeSchedule: () => void;
  optimizing?: boolean;
  onResetDemo: () => void;
  /** Status do banco (Supabase) */
  dbStatus?: 'local' | 'loading' | 'online' | 'offline';
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  store,
  stores = [],
  activeStoreId,
  onSelectStore,
  onAddStore,
  companyName,
  workspaceSlug,
  companies = [],
  onSelectCompany,
  setores,
  cargos,
  employees,
  selectedSetorId,
  onSelectSetor,
  selectedEmployeeId,
  onSelectEmployee,
  year,
  monthIndex,
  onPrevMonth,
  onNextMonth,
  mode,
  onChangeMode,
  activeView,
  onChangeView,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenStoreModal,
  onOpenSetorCargoModal,
  onOpenAddEmployee,
  onOptimizeSchedule,
  optimizing = false,
  onResetDemo,
  dbStatus = 'local',
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
      <div className="max-w-[1600px] mx-auto px-4 lg:px-6">
        {/* Top Row: Brand, Navigation Tabs & Primary Actions */}
        <div className="h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            {/* Brand */}
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white">
                <CalendarRange className="w-4 h-4" />
              </div>
              <div className="leading-tight">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-bold text-slate-900 tracking-tight">
                    Gestão de Escala
                  </span>
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                    {mode === '6x1'
                      ? '6x1'
                      : mode === '5x2_9h'
                        ? '5x2·9h'
                        : '5x2·8h24'}
                  </span>
                  {dbStatus !== 'local' && (
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                        dbStatus === 'online'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : dbStatus === 'loading'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-slate-50 text-slate-500 border-slate-200'
                      }`}
                      title="Sincronização com o banco Supabase"
                    >
                      {dbStatus === 'online'
                        ? 'DB'
                        : dbStatus === 'loading'
                          ? 'DB…'
                          : 'DB off'}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {companies.length > 1 && onSelectCompany ? (
                    <select
                      className="text-[11px] border border-slate-200 rounded px-1 py-0.5 text-slate-600 max-w-[140px]"
                      value={workspaceSlug ?? ''}
                      onChange={(e) => onSelectCompany(e.target.value)}
                      title="Empresa (workspace)"
                    >
                      {companies.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      {companyName ?? store.name}
                    </span>
                  )}
                  <span className="text-[11px] text-slate-300">·</span>
                  {stores.length > 1 && onSelectStore ? (
                    <select
                      className="text-[11px] border border-slate-200 rounded px-1 py-0.5 text-slate-600 max-w-[140px]"
                      value={activeStoreId ?? store.id}
                      onChange={(e) => onSelectStore(e.target.value)}
                      title="Loja"
                    >
                      {stores.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <button
                      onClick={onOpenStoreModal}
                      className="text-[11px] text-slate-500 hover:text-blue-600 transition-colors"
                    >
                      {store.name}
                    </button>
                  )}
                  <span className="text-[11px] text-slate-500">
                    {store.openTime}–{store.closeTime}
                  </span>
                  {onAddStore && (
                    <button
                      type="button"
                      onClick={onAddStore}
                      className="text-[10px] font-semibold text-blue-600 hover:underline"
                    >
                      + loja
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Clean Underline Navigation */}
            <nav className="hidden md:flex items-center gap-1 h-14">
              <button
                onClick={() => onChangeView('calendar')}
                className={`h-full px-3 flex items-center gap-1.5 text-xs font-semibold border-b-2 transition-colors ${activeView === 'calendar'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Calendário</span>
              </button>
              <button
                onClick={() => onChangeView('timeline')}
                className={`h-full px-3 flex items-center gap-1.5 text-xs font-semibold border-b-2 transition-colors ${activeView === 'timeline'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Turnos & Cobertura</span>
              </button>
              <button
                onClick={() => onChangeView('team')}
                className={`h-full px-3 flex items-center gap-1.5 text-xs font-semibold border-b-2 transition-colors ${activeView === 'team'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Equipe & Salários</span>
              </button>
              <button
                onClick={() => onChangeView('analytics')}
                className={`h-full px-3 flex items-center gap-1.5 text-xs font-semibold border-b-2 transition-colors ${activeView === 'analytics'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
              >
                <PieChart className="w-3.5 h-3.5" />
                <span>Análises & Relatórios</span>
              </button>
              <button
                onClick={() => onChangeView('vacations')}
                className={`h-full px-3 flex items-center gap-1.5 text-xs font-semibold border-b-2 transition-colors ${activeView === 'vacations'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Férias</span>
              </button>
            </nav>
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-2">
            <div className="hidden xl:flex items-center gap-0.5 pr-2 border-r border-slate-200">
              <button
                onClick={onUndo}
                disabled={!canUndo}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-30"
                title="Desfazer"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                onClick={onRedo}
                disabled={!canRedo}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-30"
                title="Refazer"
              >
                <Redo2 className="w-4 h-4" />
              </button>
            </div>

            <button
              onClick={onOptimizeSchedule}
              disabled={optimizing}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white transition-colors"
              title="IA organiza turnos 42h/sem e a melhor folga de cada um"
            >
              <Wand2
                className={`w-3.5 h-3.5 ${optimizing ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">
                {optimizing ? 'IA organizando…' : 'Organizar com IA'}
              </span>
            </button>

            <button
              onClick={onOpenSetorCargoModal}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <Layers className="w-3.5 h-3.5 text-slate-500" />
              <span className="hidden sm:inline">Setores & Cargos</span>
            </button>

            <button
              onClick={onOpenStoreModal}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
              title="Configurar Loja"
            >
              <Store className="w-3.5 h-3.5 text-slate-500" />
              <span className="hidden sm:inline">Loja</span>
            </button>

            {/* + Funcionário */}
            <div className="relative" ref={dropdownRef}>
              <button
                onClick={() => setDropdownOpen((v) => !v)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Funcionário</span>
              </button>

              {dropdownOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white text-slate-900 rounded-xl shadow-lg border border-slate-200 py-2 z-50">
                  <div className="px-3.5 py-1.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    Adicionar por cargo
                  </div>
                  <div className="max-h-60 overflow-y-auto">
                    {cargos.map((cargo) => {
                      const count = employees.filter(
                        (e) => e.cargoId === cargo.id
                      ).length;
                      return (
                        <button
                          key={cargo.id}
                          onClick={() => {
                            setDropdownOpen(false);
                            onOpenAddEmployee(cargo.id);
                          }}
                          className="w-full px-3.5 py-2 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: cargo.color }}
                            />
                            <span className="text-xs font-medium text-slate-800">
                              {cargo.name}
                            </span>
                          </div>
                          <span className="text-[11px] font-medium text-slate-400">
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="border-t border-slate-100 mt-1.5 pt-1.5 px-2">
                    <button
                      onClick={() => {
                        setDropdownOpen(false);
                        onOpenAddEmployee();
                      }}
                      className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Novo Cadastro (CLT ou PJ)</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={onResetDemo}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              title="Restaurar dados iniciais"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Second Sub-bar: Filters, Month & 6x1/5x2 Switch */}
        <div className="py-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Mobile view switcher */}
            <div className="flex md:hidden items-center bg-slate-100 p-0.5 rounded-lg">
              <button
                onClick={() => onChangeView('calendar')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium ${activeView === 'calendar'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500'
                  }`}
              >
                Calendário
              </button>
              <button
                onClick={() => onChangeView('timeline')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium ${activeView === 'timeline'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500'
                  }`}
              >
                Turnos
              </button>
              <button
                onClick={() => onChangeView('team')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium ${activeView === 'team'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500'
                  }`}
              >
                Equipe
              </button>
              <button
                onClick={() => onChangeView('analytics')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium ${activeView === 'analytics'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500'
                  }`}
              >
                Análises
              </button>
            </div>

            <CustomSelect
              value={selectedSetorId}
              onChange={onSelectSetor}
              options={[
                {
                  value: 'all',
                  label: `Todos os setores (${setores.length})`,
                },
                ...setores.map((s) => ({
                  value: s.id,
                  label: s.name,
                  dotColor: s.color,
                })),
              ]}
            />

            <CustomSelect
              value={selectedEmployeeId}
              onChange={onSelectEmployee}
              options={[
                {
                  value: 'all',
                  label: `Todos os funcionários (${employees.length})`,
                },
                ...employees.map((emp) => ({
                  value: emp.id,
                  label: emp.name,
                  badge: emp.contractType,
                })),
              ]}
            />

            <div className="flex items-center bg-slate-50 border border-slate-200 rounded-lg px-1 py-0.5">
              <button
                onClick={onPrevMonth}
                className="p-1 rounded hover:bg-white text-slate-500 hover:text-slate-800"
                aria-label="Mês anterior"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-semibold text-slate-800 px-2 min-w-[116px] text-center">
                {MONTH_NAMES[monthIndex]} {year}
              </span>
              <button
                onClick={onNextMonth}
                className="p-1 rounded hover:bg-white text-slate-500 hover:text-slate-800"
                aria-label="Próximo mês"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 6x1 vs 5x2 (8h24) vs 5x2 9h */}
          <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
            <button
              onClick={() => onChangeMode('6x1')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${mode === '6x1'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
                }`}
            >
              6x1 · 44h
            </button>
            <button
              onClick={() => onChangeMode('5x2')}
              title="8h24/dia · folga Seg–Sáb · 42h/sem"
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${mode === '5x2'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
                }`}
            >
              5x2 · 8h24
            </button>
            <button
              onClick={() => onChangeMode('5x2_9h')}
              title="9h/dia · folga só Seg–Sex · sábado sempre 6h · 42h/sem"
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${mode === '5x2_9h'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
                }`}
            >
              5x2 · 9h
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
