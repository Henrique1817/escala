import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Eye,
  FileText,
  Loader2,
  Search,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import type {
  Cargo,
  DayAnalysis,
  Employee,
  ScheduleMode,
  Setor,
  StoreConfig,
} from '../types/schedule';
import {
  DEFAULT_PDF_OPTIONS,
  PdfExportOptions,
  buildSchedulePdfHtml,
  exportScheduleToPdf,
} from '../utils/exportSchedule';
import { MONTH_NAMES } from '../utils/time';

interface PdfExportModalProps {
  year: number;
  monthIndex: number;
  mode: ScheduleMode;
  store: StoreConfig;
  employees: Employee[];
  cargos: Cargo[];
  setores: Setor[];
  dayAnalyses: DayAnalysis[];
  /** Se aberto a partir da aba Análises, já marca os blocos analíticos por padrão */
  defaultIncludeAnalytics?: boolean;
  onClose: () => void;
}

type ConfigTab = 'sections' | 'people' | 'details';

export const PdfExportModal: React.FC<PdfExportModalProps> = ({
  year,
  monthIndex,
  mode,
  store,
  employees,
  cargos,
  setores,
  dayAnalyses,
  defaultIncludeAnalytics = false,
  onClose,
}) => {
  const minDay = dayAnalyses[0]?.day ?? 1;
  const maxDay = dayAnalyses[dayAnalyses.length - 1]?.day ?? 31;
  const monthName = MONTH_NAMES[monthIndex];

  const [tab, setTab] = useState<ConfigTab>('sections');
  const [empQuery, setEmpQuery] = useState('');
  const [exporting, setExporting] = useState(false);

  const [options, setOptions] = useState<PdfExportOptions>(() => ({
    ...DEFAULT_PDF_OPTIONS,
    customTitle: `Matriz de Escala & Folgas — ${monthName} ${year}`,
    notes: '',
    employeeIds: employees.map((e) => e.id),
    dayStart: minDay,
    dayEnd: maxDay,
    includeExecutiveKpis: defaultIncludeAnalytics,
    includeAlertsAnalysis: defaultIncludeAnalytics,
    includeSectorAnalysis: defaultIncludeAnalytics,
  }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !exporting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, exporting]);

  const selectedIds = useMemo(
    () => new Set(options.employeeIds ?? employees.map((e) => e.id)),
    [options.employeeIds, employees]
  );

  const setorById = useMemo(
    () => new Map(setores.map((s) => [s.id, s])),
    [setores]
  );

  const toggleEmployee = (id: string) => {
    setOptions((prev) => {
      const next = new Set(prev.employeeIds ?? employees.map((e) => e.id));
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { ...prev, employeeIds: [...next] };
    });
  };

  const toggleSetor = (setorId: string) => {
    const sectorEmpIds = employees
      .filter((e) => e.setorId === setorId)
      .map((e) => e.id);
    if (!sectorEmpIds.length) return;
    const allSelected = sectorEmpIds.every((id) => selectedIds.has(id));
    setOptions((prev) => {
      const next = new Set(prev.employeeIds ?? employees.map((e) => e.id));
      for (const id of sectorEmpIds) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return { ...prev, employeeIds: [...next] };
    });
  };

  const setSelectionPreset = (preset: 'all' | 'clt' | 'pj' | 'none') => {
    const ids =
      preset === 'all'
        ? employees.map((e) => e.id)
        : preset === 'clt'
          ? employees.filter((e) => e.contractType === 'CLT').map((e) => e.id)
          : preset === 'pj'
            ? employees.filter((e) => e.contractType === 'PJ').map((e) => e.id)
            : [];
    setOptions((prev) => ({ ...prev, employeeIds: ids }));
  };

  const filteredEmployees = useMemo(() => {
    const q = empQuery.trim().toLowerCase();
    return employees.filter((e) => {
      if (!q) return true;
      const setorName = setorById.get(e.setorId)?.name ?? '';
      return `${e.name} ${setorName} ${e.contractType}`
        .toLowerCase()
        .includes(q);
    });
  }, [employees, empQuery, setorById]);

  // Live preview HTML (stripped of the .no-print bar for a clean preview)
  const previewHtml = useMemo(() => {
    if (selectedIds.size === 0) return '';
    const { html } = buildSchedulePdfHtml({
      year,
      monthIndex,
      mode,
      store,
      employees,
      cargos,
      setores,
      dayAnalyses,
      options,
    });
    return html.replace(
      '</style>',
      '.no-print { display: none !important; } body { padding: 10px !important; zoom: 0.62; }</style>'
    );
  }, [
    year,
    monthIndex,
    mode,
    store,
    employees,
    cargos,
    setores,
    dayAnalyses,
    options,
    selectedIds.size,
  ]);

  const handleDownload = async () => {
    if (selectedIds.size === 0 || exporting) return;
    setExporting(true);
    try {
      await exportScheduleToPdf({
        year,
        monthIndex,
        mode,
        store,
        employees,
        cargos,
        setores,
        dayAnalyses,
        options,
      });
      onClose();
    } finally {
      setExporting(false);
    }
  };

  const hasAnySection =
    options.includeMatrix ||
    options.includeOffCards ||
    options.includeShiftLegend ||
    options.includeExecutiveKpis ||
    options.includeAlertsAnalysis ||
    options.includeSectorAnalysis;

  const canDownload = selectedIds.size > 0 && hasAnySection && !exporting;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !exporting) onClose();
      }}
    >
      <div className="flex h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <FileText className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Personalizar PDF — {monthName} {year}
              </h3>
              <p className="text-[11px] text-slate-500">
                Escolha análises, integrantes, período e título antes de baixar · {store.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={exporting}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body: Controls (left) + Live Preview (right) */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[400px_1fr]">
          {/* Left panel: Configuration */}
          <div className="flex min-h-0 flex-col border-b border-slate-200 lg:border-b-0 lg:border-r">
            {/* Tabs */}
            <div className="grid grid-cols-3 gap-1 border-b border-slate-100 bg-slate-50/80 p-2 text-xs">
              <button
                type="button"
                onClick={() => setTab('sections')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition ${
                  tab === 'sections'
                    ? 'bg-white text-blue-700 shadow-xs ring-1 ring-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Análises
              </button>
              <button
                type="button"
                onClick={() => setTab('people')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition ${
                  tab === 'people'
                    ? 'bg-white text-blue-700 shadow-xs ring-1 ring-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Integrantes ({selectedIds.size})
              </button>
              <button
                type="button"
                onClick={() => setTab('details')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition ${
                  tab === 'details'
                    ? 'bg-white text-blue-700 shadow-xs ring-1 ring-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Detalhes
              </button>
            </div>

            {/* Tab content */}
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {tab === 'sections' && (
                <div className="space-y-4">
                  <div>
                    <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Blocos da Escala
                    </div>
                    <div className="space-y-2">
                      <CheckCard
                        checked={options.includeMatrix}
                        onChange={(v) =>
                          setOptions((p) => ({ ...p, includeMatrix: v }))
                        }
                        title="Matriz de Escala & Folgas"
                        desc="Tabela principal dia a dia por colaborador e cargo"
                      />
                      {options.includeMatrix && (
                        <div className="ml-6 space-y-1.5 border-l-2 border-slate-100 pl-3">
                          <SmallCheck
                            checked={options.includeManagerSummary}
                            onChange={(v) =>
                              setOptions((p) => ({
                                ...p,
                                includeManagerSummary: v,
                              }))
                            }
                            label="Linhas do gestor (Folgas no dia + Equipe trabalhando)"
                          />
                          <SmallCheck
                            checked={options.showMonthTotals}
                            onChange={(v) =>
                              setOptions((p) => ({ ...p, showMonthTotals: v }))
                            }
                            label="Coluna Resumo Mês (total de horas e folgas)"
                          />
                        </div>
                      )}
                      <CheckCard
                        checked={options.includeOffCards}
                        onChange={(v) =>
                          setOptions((p) => ({ ...p, includeOffCards: v }))
                        }
                        title="Datas de Folga por Funcionário"
                        desc="Cartões individuais listando cada data de descanso"
                      />
                      <CheckCard
                        checked={options.includeShiftLegend}
                        onChange={(v) =>
                          setOptions((p) => ({ ...p, includeShiftLegend: v }))
                        }
                        title="Legenda de Turnos & Horários"
                        desc="Tabela com jornada seg–sex, almoço e sábado/feriado"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Análises &amp; Indicadores
                    </div>
                    <div className="space-y-2">
                      <CheckCard
                        checked={options.includeExecutiveKpis}
                        onChange={(v) =>
                          setOptions((p) => ({ ...p, includeExecutiveKpis: v }))
                        }
                        title="Resumo Executivo (KPIs)"
                        desc="Cobertura da operação %, alertas, equipe CLT/PJ e horas totais"
                      />
                      <CheckCard
                        checked={options.includeSectorAnalysis}
                        onChange={(v) =>
                          setOptions((p) => ({
                            ...p,
                            includeSectorAnalysis: v,
                          }))
                        }
                        title="Distribuição por Setor"
                        desc="Integrantes, horas trabalhadas, folgas e dias de férias por setor"
                      />
                      <CheckCard
                        checked={options.includeAlertsAnalysis}
                        onChange={(v) =>
                          setOptions((p) => ({
                            ...p,
                            includeAlertsAnalysis: v,
                          }))
                        }
                        title="Análise de Alertas & Lacunas"
                        desc="Lista os dias com lacunas críticas ou confirma 100% de cobertura"
                      />
                    </div>
                  </div>

                  <div className="border-t border-slate-100 pt-3">
                    <SmallCheck
                      checked={options.showLegend}
                      onChange={(v) =>
                        setOptions((p) => ({ ...p, showLegend: v }))
                      }
                      label="Mostrar legenda de cores no cabeçalho"
                    />
                  </div>
                </div>
              )}

              {tab === 'people' && (
                <div className="space-y-3">
                  {/* Search */}
                  <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus-within:border-blue-400">
                    <Search className="h-3.5 w-3.5 text-slate-400" />
                    <input
                      value={empQuery}
                      onChange={(e) => setEmpQuery(e.target.value)}
                      placeholder="Buscar integrante ou setor..."
                      className="w-full bg-transparent outline-none placeholder:text-slate-400"
                    />
                  </label>

                  {/* Quick presets */}
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectionPreset('all')}
                      className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      Todos ({employees.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectionPreset('clt')}
                      className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      Só CLT
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectionPreset('pj')}
                      className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      Só PJ
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectionPreset('none')}
                      className="rounded-md bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      Limpar
                    </button>
                  </div>

                  {/* Sector pills */}
                  {setores.length > 0 && (
                    <div>
                      <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Marcar / desmarcar por setor
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {setores.map((s) => {
                          const sEmps = employees.filter(
                            (e) => e.setorId === s.id
                          );
                          if (sEmps.length === 0) return null;
                          const countSel = sEmps.filter((e) =>
                            selectedIds.has(e.id)
                          ).length;
                          const all = countSel === sEmps.length;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => toggleSetor(s.id)}
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                                all
                                  ? 'border-blue-300 bg-blue-50 text-blue-800'
                                  : countSel > 0
                                    ? 'border-slate-300 bg-slate-100 text-slate-700'
                                    : 'border-slate-200 bg-white text-slate-400'
                              }`}
                            >
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: s.color }}
                              />
                              {s.name} ({countSel}/{sEmps.length})
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Employee list */}
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {filteredEmployees.map((emp) => {
                      const checked = selectedIds.has(emp.id);
                      const setor = setorById.get(emp.setorId);
                      return (
                        <button
                          key={emp.id}
                          type="button"
                          onClick={() => toggleEmployee(emp.id)}
                          className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition ${
                            checked ? 'bg-white hover:bg-slate-50' : 'bg-slate-50/50 opacity-60 hover:opacity-100'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                                checked
                                  ? 'border-blue-600 bg-blue-600 text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {checked && <Check className="h-3 w-3" />}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-slate-800">
                                {emp.name}
                              </div>
                              {setor && (
                                <div className="truncate text-[10px] text-slate-500">
                                  {setor.name}
                                </div>
                              )}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              emp.contractType === 'PJ'
                                ? 'bg-violet-50 text-violet-700'
                                : 'bg-blue-50 text-blue-700'
                            }`}
                          >
                            {emp.contractType}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {tab === 'details' && (
                <div className="space-y-4">
                  <label className="block text-xs font-semibold text-slate-700">
                    Título do PDF
                    <input
                      value={options.customTitle ?? ''}
                      onChange={(e) =>
                        setOptions((p) => ({
                          ...p,
                          customTitle: e.target.value,
                        }))
                      }
                      placeholder={`Matriz de Escala & Folgas — ${monthName} ${year}`}
                      className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-normal text-slate-900 outline-none focus:border-blue-400"
                    />
                  </label>

                  <label className="block text-xs font-semibold text-slate-700">
                    Observação / Nota no topo (opcional)
                    <textarea
                      rows={3}
                      value={options.notes ?? ''}
                      onChange={(e) =>
                        setOptions((p) => ({ ...p, notes: e.target.value }))
                      }
                      placeholder="Ex.: Escala aprovada pela gerência · Plantão sujeito a troca mediante aviso prévio."
                      className="mt-1 block w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-xs font-normal text-slate-900 outline-none focus:border-blue-400"
                    />
                  </label>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700">
                        Recorte de dias ({monthName})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setOptions((p) => ({
                            ...p,
                            dayStart: minDay,
                            dayEnd: maxDay,
                          }))
                        }
                        className="text-[11px] font-semibold text-blue-600 hover:underline"
                      >
                        Mês inteiro ({minDay}–{maxDay})
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-[11px] text-slate-500">
                        Do dia
                        <input
                          type="number"
                          min={minDay}
                          max={options.dayEnd ?? maxDay}
                          value={options.dayStart ?? minDay}
                          onChange={(e) =>
                            setOptions((p) => ({
                              ...p,
                              dayStart: Math.max(
                                minDay,
                                Math.min(
                                  p.dayEnd ?? maxDay,
                                  Number(e.target.value) || minDay
                                )
                              ),
                            }))
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                        />
                      </label>
                      <label className="text-[11px] text-slate-500">
                        Até o dia
                        <input
                          type="number"
                          min={options.dayStart ?? minDay}
                          max={maxDay}
                          value={options.dayEnd ?? maxDay}
                          onChange={(e) =>
                            setOptions((p) => ({
                              ...p,
                              dayEnd: Math.min(
                                maxDay,
                                Math.max(
                                  p.dayStart ?? minDay,
                                  Number(e.target.value) || maxDay
                                )
                              ),
                            }))
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="border-t border-slate-100 pt-3">
                    <SmallCheck
                      checked={options.openPrintWindow}
                      onChange={(v) =>
                        setOptions((p) => ({ ...p, openPrintWindow: v }))
                      }
                      label="Abrir versão HTML para impressão em nova aba após baixar"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right panel: Live Preview */}
          <div className="hidden min-h-0 flex-col bg-slate-100/80 lg:flex">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <Eye className="h-3.5 w-3.5 text-blue-600" />
                Pré-visualização em tempo real
              </span>
              <span>
                {selectedIds.size} integrante(s) · dias {options.dayStart ?? minDay}–
                {options.dayEnd ?? maxDay}
              </span>
            </div>
            <div className="min-h-0 flex-1 p-3">
              {selectedIds.size === 0 ? (
                <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-sm text-slate-500">
                  Selecione ao menos 1 integrante para visualizar o PDF.
                </div>
              ) : !hasAnySection ? (
                <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-sm text-slate-500">
                  Marque ao menos uma seção ou análise para visualizar o PDF.
                </div>
              ) : (
                <iframe
                  title="Pré-visualização do PDF"
                  srcDoc={previewHtml}
                  className="h-full w-full rounded-xl border border-slate-200 bg-white shadow-sm"
                />
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/80 px-5 py-3">
          <div className="text-xs text-slate-500">
            {selectedIds.size === 0 ? (
              <span className="font-semibold text-rose-600">
                Selecione pelo menos 1 integrante.
              </span>
            ) : !hasAnySection ? (
              <span className="font-semibold text-rose-600">
                Marque pelo menos 1 seção ou análise.
              </span>
            ) : (
              <span>
                Pronto para exportar:{' '}
                <strong className="text-slate-800">
                  {selectedIds.size} integrante(s)
                </strong>{' '}
                · dias {options.dayStart ?? minDay} a {options.dayEnd ?? maxDay}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={exporting}
              className="rounded-lg px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 disabled:opacity-40"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!canDownload}
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {exporting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Gerando PDF…
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" />
                  Baixar PDF
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const CheckCard: React.FC<{
  checked: boolean;
  onChange: (v: boolean) => void;
  title: string;
  desc: string;
}> = ({ checked, onChange, title, desc }) => (
  <button
    type="button"
    onClick={() => onChange(!checked)}
    className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
      checked
        ? 'border-blue-300 bg-blue-50/50'
        : 'border-slate-200 bg-white hover:border-slate-300'
    }`}
  >
    <span
      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
        checked
          ? 'border-blue-600 bg-blue-600 text-white'
          : 'border-slate-300 bg-white'
      }`}
    >
      {checked && <Check className="h-3 w-3" />}
    </span>
    <span className="min-w-0 flex-1">
      <span className="block text-xs font-semibold text-slate-900">{title}</span>
      <span className="block text-[11px] text-slate-500">{desc}</span>
    </span>
  </button>
);

const SmallCheck: React.FC<{
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}> = ({ checked, onChange, label }) => (
  <button
    type="button"
    onClick={() => onChange(!checked)}
    className="flex w-full items-center gap-2 py-0.5 text-left text-[11px] text-slate-700 hover:text-slate-900"
  >
    <span
      className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border transition ${
        checked
          ? 'border-blue-600 bg-blue-600 text-white'
          : 'border-slate-300 bg-white'
      }`}
    >
      {checked && <Check className="h-2.5 w-2.5" />}
    </span>
    <span>{label}</span>
  </button>
);
