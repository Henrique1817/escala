import React, { useState, useRef, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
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
  Palmtree,
  Check,
  Building2,
  Clock,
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

const NAV_ITEMS: {
  id: ActiveView;
  label: string;
  title: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'calendar', label: 'Calendário', title: 'Escala mensal', icon: CalendarDays },
  { id: 'timeline', label: 'Turnos', title: 'Turnos & Cobertura', icon: BarChart3 },
  { id: 'team', label: 'Equipe', title: 'Equipe & Salários', icon: Users },
  { id: 'analytics', label: 'Análises', title: 'Análises & Relatórios', icon: PieChart },
  { id: 'vacations', label: 'Férias', title: 'Planejamento anual de férias', icon: Palmtree },
];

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
  const [empMenuOpen, setEmpMenuOpen] = useState(false);
  const [wsMenuOpen, setWsMenuOpen] = useState(false);
  const empMenuRef = useRef<HTMLDivElement>(null);
  const wsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (
        empMenuRef.current &&
        !empMenuRef.current.contains(e.target as Node)
      ) {
        setEmpMenuOpen(false);
      }
      if (wsMenuRef.current && !wsMenuRef.current.contains(e.target as Node)) {
        setWsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const activeCompanyLabel =
    companies.find((c) => c.slug === workspaceSlug)?.name ??
    companyName ??
    store.name;

  const showStoreSeparately =
    stores.length > 1 ||
    store.name.trim().toLowerCase() !== activeCompanyLabel.trim().toLowerCase();

  const dbDotClass =
    dbStatus === 'online'
      ? 'bg-emerald-500'
      : dbStatus === 'loading'
        ? 'bg-amber-400 animate-pulse'
        : dbStatus === 'offline'
          ? 'bg-rose-400'
          : 'bg-slate-300';

  const dbTitle =
    dbStatus === 'online'
      ? 'Sincronizado com Supabase'
      : dbStatus === 'loading'
        ? 'Sincronizando…'
        : dbStatus === 'offline'
          ? 'Modo offline (cache local)'
          : 'Armazenamento local';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
      {/* Linha 1: Marca + Empresa/Loja, Navegação limpa e Ações */}
      <div className="mx-auto max-w-[1600px] px-4 lg:px-6">
        <div className="flex h-14 items-center justify-between gap-3">
          {/* Esquerda: Logo + Seletor unificado de Empresa/Loja */}
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm shadow-blue-600/20">
              <CalendarRange className="h-4 w-4" />
            </div>

            <div className="relative" ref={wsMenuRef}>
              <button
                type="button"
                onClick={() => setWsMenuOpen((v) => !v)}
                className="group flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-2.5 py-1.5 text-left transition hover:border-slate-300 hover:bg-slate-100/70"
                title={`${activeCompanyLabel} · ${store.openTime}–${store.closeTime} · ${dbTitle}`}
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${dbDotClass}`}
                  title={dbTitle}
                />
                <div className="min-w-0 leading-none">
                  <div className="flex items-center gap-1.5">
                    <span className="max-w-[150px] truncate text-xs font-bold text-slate-900">
                      {activeCompanyLabel}
                    </span>
                    {showStoreSeparately && (
                      <span className="hidden max-w-[100px] truncate text-[11px] font-medium text-slate-500 xl:inline">
                        / {store.name}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 hidden items-center gap-1 text-[10px] font-medium text-slate-500 sm:flex">
                    <Clock className="h-2.5 w-2.5 text-slate-400" />
                    <span>
                      {store.openTime}–{store.closeTime}
                    </span>
                  </div>
                </div>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:text-slate-600" />
              </button>

              {wsMenuOpen && (
                <div className="absolute left-0 mt-2 w-64 rounded-2xl border border-slate-200 bg-white py-2 shadow-xl shadow-slate-900/10 z-50">
                  {companies.length > 0 && onSelectCompany && (
                    <>
                      <div className="px-3.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Empresa
                      </div>
                      {companies.map((c) => {
                        const active = c.slug === workspaceSlug;
                        return (
                          <button
                            key={c.slug}
                            type="button"
                            onClick={() => {
                              setWsMenuOpen(false);
                              if (!active) onSelectCompany(c.slug);
                            }}
                            className={`flex w-full items-center justify-between px-3.5 py-2 text-left text-xs transition ${
                              active
                                ? 'bg-blue-50/70 font-semibold text-blue-700'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <Building2 className="h-3.5 w-3.5 shrink-0 opacity-70" />
                              <span className="truncate">{c.name}</span>
                            </span>
                            {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </>
                  )}

                  {stores.length > 1 && onSelectStore && (
                    <>
                      <div className="mt-1.5 border-t border-slate-100 px-3.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Unidade / Loja
                      </div>
                      {stores.map((s) => {
                        const active = s.id === (activeStoreId ?? store.id);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              setWsMenuOpen(false);
                              onSelectStore(s.id);
                            }}
                            className={`flex w-full items-center justify-between px-3.5 py-1.5 text-left text-xs transition ${
                              active
                                ? 'bg-blue-50/70 font-semibold text-blue-700'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <Store className="h-3.5 w-3.5 shrink-0 opacity-70" />
                              <span className="truncate">{s.name}</span>
                            </span>
                            {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </>
                  )}

                  <div className="mt-1.5 border-t border-slate-100 px-2 pt-1.5 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setWsMenuOpen(false);
                        onOpenStoreModal();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Store className="h-3.5 w-3.5 text-slate-400" />
                      Configurar loja ({store.openTime}–{store.closeTime})
                    </button>
                    {onAddStore && (
                      <button
                        type="button"
                        onClick={() => {
                          setWsMenuOpen(false);
                          onAddStore();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Adicionar nova loja
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Separador vertical */}
            <div className="hidden h-5 w-px bg-slate-200 md:block" />

            {/* Navegação principal em linha única (sem quebra!) */}
            <nav className="hidden items-center gap-0.5 md:flex">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.title}
                    onClick={() => onChangeView(item.id)}
                    className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all ${
                      active
                        ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-200/70'
                        : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        active ? 'text-blue-600' : 'text-slate-400'
                      }`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Direita: Ações com altura uniforme e sem quebra */}
          <div className="flex shrink-0 items-center gap-1.5">
            <div className="hidden items-center gap-0.5 pr-1.5 border-r border-slate-200 xl:flex">
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                title="Desfazer"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                title="Refazer"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={onOptimizeSchedule}
              disabled={optimizing}
              className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
              title="IA organiza turnos 42h/sem e a melhor folga de cada um"
            >
              <Wand2
                className={`h-3.5 w-3.5 shrink-0 ${optimizing ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">
                {optimizing ? 'Organizando…' : 'Organizar IA'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenSetorCargoModal}
              className="hidden h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 lg:inline-flex"
              title="Configurar Setores & Cargos"
            >
              <Layers className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>Setores</span>
            </button>

            <button
              type="button"
              onClick={onOpenStoreModal}
              className="hidden h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 lg:inline-flex"
              title="Configurar Loja"
            >
              <Store className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>Loja</span>
            </button>

            {/* + Funcionário */}
            <div className="relative" ref={empMenuRef}>
              <button
                type="button"
                onClick={() => setEmpMenuOpen((v) => !v)}
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span>Funcionário</span>
              </button>

              {empMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-slate-200 bg-white py-2 text-slate-900 shadow-xl shadow-slate-900/10 z-50">
                  <div className="px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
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
                          type="button"
                          onClick={() => {
                            setEmpMenuOpen(false);
                            onOpenAddEmployee(cargo.id);
                          }}
                          className="flex w-full items-center justify-between px-3.5 py-2 text-left transition hover:bg-slate-50"
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="h-2 w-2 rounded-full"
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
                  <div className="mt-1.5 border-t border-slate-100 px-2 pt-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEmpMenuOpen(false);
                        onOpenAddEmployee();
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Novo Cadastro (CLT ou PJ)</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onResetDemo}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              title="Restaurar dados iniciais"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Linha 2: Barra de contexto (Filtros, Mês e Regime 6x1 / 5x2) */}
      <div className="border-t border-slate-100 bg-slate-50/70">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-4 py-2 lg:px-6">
          <div className="flex flex-wrap items-center gap-2">
            {/* Navegação mobile */}
            <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5 md:hidden">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeView(item.id)}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                    activeView === item.id
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-500'
                  }`}
                >
                  {item.label}
                </button>
              ))}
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

            <div className="flex items-center rounded-lg border border-slate-200 bg-white px-1 py-0.5 shadow-2xs">
              <button
                type="button"
                onClick={onPrevMonth}
                className="rounded p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                aria-label="Mês anterior"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[116px] px-2 text-center text-xs font-semibold text-slate-800">
                {MONTH_NAMES[monthIndex]} {year}
              </span>
              <button
                type="button"
                onClick={onNextMonth}
                className="rounded p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                aria-label="Próximo mês"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Seletor de regime 6x1 / 5x2 */}
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => onChangeMode('6x1')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-all ${
                mode === '6x1'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              6x1 · 44h
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('5x2')}
              title="8h24/dia · folga Seg–Sáb · 42h/sem"
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-all ${
                mode === '5x2'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              5x2 · 8h24
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('5x2_9h')}
              title="9h/dia · folga só Seg–Sex · sábado sempre 6h · 42h/sem"
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-all ${
                mode === '5x2_9h'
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
