import { useEffect, useMemo, useState } from 'react';
import {
  Cargo,
  DayOverridesMap,
  Employee,
  ScenarioType,
  ScheduleMode,
  Setor,
  ShiftWindow,
  StoreConfig,
} from './types/schedule';
import {
  INITIAL_CARGOS,
  INITIAL_EMPLOYEES,
  INITIAL_OVERRIDES,
  INITIAL_SETORES,
  INITIAL_STORE,
} from './data/initialData';
import {
  applyAiSchedulePlan,
  buildAiSchedulePromptPayload,
  type AiSchedulePlan,
} from './engine/aiSchedule';
import {
  analyzeDay,
  calculateScenarioSummaries,
  defaultPjCanCoverCargoIds,
  getMultiCoverCargoIds,
  getRequiredDailyMin,
  isFarmaceuticoEmployee,
  normalizeRestDays5x2,
  optimizeSchedule,
} from './engine/scheduleEngine';
import { getDaysInMonth } from './utils/time';
import { ActiveView, TopHeader } from './components/TopHeader';
import { KpiBentoRow } from './components/KpiBentoRow';
import { CalendarBoard } from './components/CalendarBoard';
import { CoverageChart } from './components/CoverageChart';
import { DailyTimeline } from './components/DailyTimeline';
import { MonthStrip } from './components/MonthStrip';
import { TeamDirectoryView } from './components/TeamDirectoryView';
import { AnalyticsView } from './components/AnalyticsView';
import { EmployeeModal } from './components/EmployeeModal';
import { SetorCargoModal } from './components/SetorCargoModal';
import { StoreModal } from './components/StoreModal';
import { ScenarioDetailsModal } from './components/ScenarioDetailsModal';
import { PjDayShiftModal } from './components/PjDayShiftModal';
import { OvertimeModal } from './components/OvertimeModal';
import {
  QuickPjCoverModal,
  QuickPjCoverRequest,
} from './components/QuickPjCoverModal';

const STORAGE_KEY = 'simulador_escala_5x2_v5';

interface AppSnapshot {
  store: StoreConfig;
  setores: Setor[];
  cargos: Cargo[];
  employees: Employee[];
  overrides: DayOverridesMap;
}

function migrateEssentialDailyCargos(snapshot: AppSnapshot): AppSnapshot {
  let cargos = [...snapshot.cargos];
  let employees = [...snapshot.employees];

  if (!cargos.some((c) => /atendente/i.test(c.name))) {
    cargos.push({
      id: 'cargo-atendente',
      setorId:
        cargos.find((c) => /balconista/i.test(c.name))?.setorId ??
        snapshot.setores.find((s) => /atendimento/i.test(s.name))?.id ??
        snapshot.setores[0]?.id ??
        'setor-atendimento',
      name: 'Atendente 1',
      color: '#F59E0B',
      requiredWhileOpen: true,
      minPerHour: 1,
      requiredDailyMin: 1,
    });
  }

  // Atendente único → Atendente 1; cria Atendente 2 se ainda não existir
  const plainAtendente = cargos.find(
    (c) => /^atendente$/i.test(c.name.trim())
  );
  if (plainAtendente) {
    cargos = cargos.map((c) =>
      c.id === plainAtendente.id ? { ...c, name: 'Atendente 1' } : c
    );
  }
  if (
    cargos.some((c) => /atendente/i.test(c.name)) &&
    !cargos.some((c) => /atendente\s*2/i.test(c.name))
  ) {
    const template =
      cargos.find((c) => /atendente\s*1/i.test(c.name)) ??
      cargos.find((c) => /atendente/i.test(c.name));
    if (template) {
      cargos.push({
        ...template,
        id: 'cargo-atendente-2',
        name: 'Atendente 2',
        color: '#D97706',
      });
    }
  }

  cargos = cargos.map((c) => {
    const essential =
      getRequiredDailyMin(c) > 0 ||
      /(balconista|atendente|farmac)/i.test(c.name);
    if (!essential) return c;
    return {
      ...c,
      requiredWhileOpen: true,
      minPerHour: Math.max(1, c.minPerHour || 0),
      requiredDailyMin: Math.max(1, c.requiredDailyMin ?? 1),
    };
  });

  // Nunca realoca cargo/setor automaticamente — profissão é do usuário.

  const store = {
    ...snapshot.store,
    openTime: snapshot.store.openTime === '08:00' ? '07:50' : snapshot.store.openTime,
    closedWeekdays: snapshot.store.closedWeekdays ?? [0],
  };

  // Domingo fixo + 2ª folga Mon–Sáb; loja fechada domingo
  // PJ sem lista de cobertura → cobre cargos essenciais (multi-função)
  employees = employees.map((e) => {
    const start = e.current6x1?.start ?? store.openTime;
    const startMin =
      Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5) || 0);
    const openMin =
      Number(store.openTime.slice(0, 2)) * 60 +
      Number(store.openTime.slice(3, 5) || 0);
    const closeMin =
      Number(store.closeTime.slice(0, 2)) * 60 +
      Number(store.closeTime.slice(3, 5) || 0);
    const mid = (openMin + closeMin) / 2;
    const inferredTurno = startMin < mid - 60 ? 'manha' : 'tarde';

    const next: typeof e = {
      ...e,
      restDays5x2: normalizeRestDays5x2(e.restDays5x2),
      restMode: e.restMode ?? 'rotativa',
      turno: e.turno ?? inferredTurno,
      // Limpa turno 5x2 “otimizado” antigo que espremia horários
      optimizedShift5x2: undefined,
    };
    // Farmacêutico sempre cobre todos os cargos essenciais no mesmo turno
    if (isFarmaceuticoEmployee(e, cargos)) {
      next.pjCanCoverCargoIds = getMultiCoverCargoIds(e, cargos);
    } else if (
      e.contractType === 'PJ' &&
      (e.pjCanCoverCargoIds === undefined || e.pjCanCoverCargoIds === null)
    ) {
      next.pjCanCoverCargoIds = defaultPjCanCoverCargoIds(e, cargos);
    }
    return next;
  });

  // Remove overrides que cancelavam a 2ª folga (cobertura automática antiga)
  const empById = Object.fromEntries(employees.map((e) => [e.id, e]));
  const overrides: DayOverridesMap = {};
  for (const [empId, days] of Object.entries(snapshot.overrides || {})) {
    const emp = empById[empId];
    const isFlexPj = emp?.contractType === 'PJ' && emp?.pjNoFixedSchedule;
    const cleaned: Record<number, (typeof days)[number]> = {};
    for (const [dayStr, ov] of Object.entries(days)) {
      if (ov.coversCargoId || ov.autoGenerated) continue;
      // CLT: não manter turno forçado que apagava folga da semana
      if (!isFlexPj && ov.isOff === false && ov.customShift) continue;
      cleaned[Number(dayStr)] = ov;
    }
    if (Object.keys(cleaned).length > 0) overrides[empId] = cleaned;
  }

  // Garante alocação base dos farmacêuticos PJ (sem trabalhar no domingo)
  for (const emp of employees) {
    if (!(emp.contractType === 'PJ' && emp.pjNoFixedSchedule)) continue;
    if (overrides[emp.id] && Object.keys(overrides[emp.id]).length > 0) continue;
    if (INITIAL_OVERRIDES[emp.id]) {
      overrides[emp.id] = { ...INITIAL_OVERRIDES[emp.id] };
    }
  }

  return { ...snapshot, store, cargos, employees, overrides };
}

function loadInitialSnapshot(): AppSnapshot {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ||
      localStorage.getItem('simulador_escala_5x2_v4') ||
      localStorage.getItem('simulador_escala_5x2_v3');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.store && parsed.setores && parsed.cargos && parsed.employees) {
        return migrateEssentialDailyCargos(parsed);
      }
    }
  } catch {
    // ignore corrupted storage
  }
  return {
    store: INITIAL_STORE,
    setores: INITIAL_SETORES,
    cargos: INITIAL_CARGOS,
    employees: INITIAL_EMPLOYEES,
    overrides: INITIAL_OVERRIDES,
  };
}

export default function App() {
  const initial = useMemo(() => loadInitialSnapshot(), []);

  const [store, setStore] = useState<StoreConfig>(initial.store);
  const [setores, setSetores] = useState<Setor[]>(initial.setores);
  const [cargos, setCargos] = useState<Cargo[]>(initial.cargos);
  const [employees, setEmployees] = useState<Employee[]>(initial.employees);
  const [overrides, setOverrides] = useState<DayOverridesMap>(
    initial.overrides
  );

  // Undo / Redo stacks
  const [history, setHistory] = useState<AppSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<AppSnapshot[]>([]);

  const pushHistory = () => {
    setHistory((prev) => [
      ...prev.slice(-19),
      { store, setores, cargos, employees, overrides },
    ]);
    setRedoStack([]);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setRedoStack((r) => [...r, { store, setores, cargos, employees, overrides }]);
    setHistory((h) => h.slice(0, -1));
    setStore(prev.store);
    setSetores(prev.setores);
    setCargos(prev.cargos);
    setEmployees(prev.employees);
    setOverrides(prev.overrides);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setHistory((h) => [...h, { store, setores, cargos, employees, overrides }]);
    setRedoStack((r) => r.slice(0, -1));
    setStore(next.store);
    setSetores(next.setores);
    setCargos(next.cargos);
    setEmployees(next.employees);
    setOverrides(next.overrides);
  };

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ store, setores, cargos, employees, overrides })
    );
  }, [store, setores, cargos, employees, overrides]);

  // Calendar & Simulation State
  const [year, setYear] = useState(2026);
  const [monthIndex, setMonthIndex] = useState(11); // Dezembro de 2026
  const [selectedDay, setSelectedDay] = useState(24);
  const [mode, setMode] = useState<ScheduleMode>('5x2');
  const [activeScenario, setActiveScenario] =
    useState<ScenarioType>('menos_horario');
  const [selectedSetorId, setSelectedSetorId] = useState<string>('all');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('all');
  const [activeView, setActiveView] = useState<ActiveView>('calendar');

  // Modals State
  const [employeeModalOpen, setEmployeeModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [defaultCargoForNew, setDefaultCargoForNew] = useState<
    string | undefined
  >(undefined);
  const [setorCargoModalOpen, setSetorCargoModalOpen] = useState(false);
  const [storeModalOpen, setStoreModalOpen] = useState(false);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [overtimeModalOpen, setOvertimeModalOpen] = useState(false);
  const [pjAssignTarget, setPjAssignTarget] = useState<{
    emp: Employee;
    day: number;
  } | null>(null);
  const [quickPjCoverReq, setQuickPjCoverReq] =
    useState<QuickPjCoverRequest | null>(null);
  const [optimizationBanner, setOptimizationBanner] = useState<string | null>(
    null
  );

  const daysInMonth = getDaysInMonth(year, monthIndex);
  const safeSelectedDay = Math.min(selectedDay, daysInMonth);

  const dayAnalyses = useMemo(() => {
    const list = [];
    for (let d = 1; d <= daysInMonth; d++) {
      list.push(
        analyzeDay({
          year,
          monthIndex,
          day: d,
          store,
          setores,
          cargos,
          employees,
          mode,
          scenario: activeScenario,
          overrides,
        })
      );
    }
    return list;
  }, [
    year,
    monthIndex,
    daysInMonth,
    store,
    setores,
    cargos,
    employees,
    mode,
    activeScenario,
    overrides,
  ]);

  // Persiste alocações automáticas de PJ livre → some a falta sem clicar em "Cobrir com PJ"
  useEffect(() => {
    const patches: {
      empId: string;
      day: number;
      shift: ShiftWindow;
      coversCargoId?: string;
    }[] = [];

    for (const da of dayAnalyses) {
      for (const a of da.autoPjAssignments ?? []) {
        const existing = overrides[a.empId]?.[da.day];
        if (existing?.customShift || existing?.isOff === true) continue;
        patches.push({
          empId: a.empId,
          day: da.day,
          shift: a.shift,
          coversCargoId: a.coversCargoId,
        });
      }
    }

    if (patches.length === 0) return;

    setOverrides((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const p of patches) {
        const cur = next[p.empId]?.[p.day];
        if (cur?.customShift || cur?.isOff === true) continue;
        changed = true;
        next[p.empId] = {
          ...(next[p.empId] || {}),
          [p.day]: {
            ...(next[p.empId]?.[p.day] || {}),
            isOff: false,
            customShift: p.shift,
            coversCargoId: p.coversCargoId,
            autoGenerated: true,
          },
        };
      }
      return changed ? next : prev;
    });
  }, [dayAnalyses, overrides]);

  const currentDayAnalysis =
    dayAnalyses[safeSelectedDay - 1] ?? dayAnalyses[0];

  const scenarioSummaries = useMemo(
    () =>
      calculateScenarioSummaries({
        year,
        monthIndex,
        store,
        setores,
        cargos,
        employees,
        overrides,
      }),
    [year, monthIndex, store, setores, cargos, employees, overrides]
  );

  // Handlers
  const handlePrevMonth = () => {
    if (monthIndex === 0) {
      setYear((y) => y - 1);
      setMonthIndex(11);
    } else {
      setMonthIndex((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (monthIndex === 11) {
      setYear((y) => y + 1);
      setMonthIndex(0);
    } else {
      setMonthIndex((m) => m + 1);
    }
  };

  const handleToggleDayOff = (empId: string, day: number) => {
    pushHistory();
    const targetDay = dayAnalyses[day - 1];
    const currentDaySched = targetDay?.schedules.find(
      (s) => s.employee.id === empId
    );
    const currentlyOff = currentDaySched?.isOff ?? false;
    setOverrides((prev) => ({
      ...prev,
      [empId]: {
        ...(prev[empId] || {}),
        [day]: {
          ...(prev[empId]?.[day] || {}),
          isOff: !currentlyOff,
        },
      },
    }));
  };

  const handleSaveEmployee = (emp: Employee) => {
    pushHistory();
    setEmployees((prev) => {
      const exists = prev.some((e) => e.id === emp.id);
      return exists ? prev.map((e) => (e.id === emp.id ? emp : e)) : [...prev, emp];
    });
    setEmployeeModalOpen(false);
    setEditingEmployee(null);
  };

  const handleDeleteEmployee = (empId: string) => {
    pushHistory();
    setEmployees((prev) => prev.filter((e) => e.id !== empId));
    if (selectedEmployeeId === empId) setSelectedEmployeeId('all');
    setEmployeeModalOpen(false);
    setEditingEmployee(null);
  };

  const handleDeleteAllEmployees = () => {
    pushHistory();
    setEmployees([]);
    setOverrides({});
    setSelectedEmployeeId('all');
  };

  const handleAssignPjShift = (shift: ShiftWindow) => {
    if (!pjAssignTarget) return;
    pushHistory();
    const { emp, day } = pjAssignTarget;
    setOverrides((prev) => ({
      ...prev,
      [emp.id]: {
        ...(prev[emp.id] || {}),
        [day]: {
          isOff: false,
          customShift: shift,
        },
      },
    }));
    setPjAssignTarget(null);
  };

  const handleToggleAllowOvertime = (empId: string) => {
    pushHistory();
    setEmployees((prev) =>
      prev.map((e) => {
        if (e.id !== empId) return e;
        const curr =
          e.allowOvertime !== undefined
            ? e.allowOvertime
            : e.contractType === 'CLT';
        return { ...e, allowOvertime: !curr };
      })
    );
  };
  const handleUpdateDayShift = (
    empId: string,
    day: number,
    shift: ShiftWindow
  ) => {
    pushHistory();
    setOverrides((prev) => ({
      ...prev,
      [empId]: {
        ...(prev[empId] || {}),
        [day]: {
          ...(prev[empId]?.[day] || {}),
          isOff: false,
          customShift: shift,
        },
      },
    }));
  };

  const handleResetDemo = () => {
    pushHistory();
    setStore(INITIAL_STORE);
    setSetores(INITIAL_SETORES);
    setCargos(INITIAL_CARGOS);
    setEmployees(INITIAL_EMPLOYEES);
    setOverrides(INITIAL_OVERRIDES);
    setSelectedSetorId('all');
    setOptimizationBanner(null);
  };

  const [optimizing, setOptimizing] = useState(false);

  const handleOptimizeSchedule = async () => {
    if (employees.length === 0 || optimizing) return;
    pushHistory();
    setMode('5x2');
    setOptimizing(true);
    setOptimizationBanner('IA calculando turnos de 42h e melhores folgas…');

    try {
      const payload = buildAiSchedulePromptPayload({
        year,
        monthIndex,
        store,
        cargos,
        setores,
        employees,
      });

      const response = await fetch('/api/optimize-schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payload }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Falha na otimização com IA');
      }

      const plan = data as AiSchedulePlan;
      const withAiHours = applyAiSchedulePlan(employees, plan, store);

      const result = optimizeSchedule({
        year,
        monthIndex,
        store,
        setores,
        cargos,
        employees: withAiHours,
        mode: '5x2',
        scenario: activeScenario,
        overrides,
      });

      // Mantém turnos/folgas da IA; usa o otimizador só para reforçar PJs/cobertura
      const merged = result.employees.map((emp) => {
        const ai = withAiHours.find((e) => e.id === emp.id);
        if (!ai) return emp;
        if (emp.contractType === 'PJ' && emp.pjNoFixedSchedule) return emp;
        return {
          ...emp,
          turno: ai.turno,
          restDays5x2: ai.restDays5x2,
          restMode: ai.restMode,
          current6x1: ai.current6x1,
          optimizedShift5x2: ai.optimizedShift5x2,
          shiftCode: ai.shiftCode,
        };
      });

      setEmployees(merged);
      setOverrides(result.overrides);
      setOptimizationBanner(
        `IA: 42h/sem + folgas definidas. ${plan.rationale} · Alertas: ${result.alertsBefore} → ${result.alertsAfter}.`
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Não foi possível usar a IA';
      // Fallback heurístico local
      const result = optimizeSchedule({
        year,
        monthIndex,
        store,
        setores,
        cargos,
        employees,
        mode: '5x2',
        scenario: activeScenario,
        overrides,
      });
      setEmployees(result.employees);
      setOverrides(result.overrides);
      setOptimizationBanner(
        `IA indisponível (${message}). Usei otimização local de folgas. Confira OPENAI_API_KEY no .env / Vercel.`
      );
    } finally {
      setOptimizing(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F5FA]">
      <TopHeader
        store={store}
        setores={setores}
        cargos={cargos}
        employees={employees}
        selectedSetorId={selectedSetorId}
        onSelectSetor={setSelectedSetorId}
        selectedEmployeeId={selectedEmployeeId}
        onSelectEmployee={setSelectedEmployeeId}
        year={year}
        monthIndex={monthIndex}
        onPrevMonth={handlePrevMonth}
        onNextMonth={handleNextMonth}
        mode={mode}
        onChangeMode={setMode}
        activeView={activeView}
        onChangeView={setActiveView}
        canUndo={history.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenStoreModal={() => setStoreModalOpen(true)}
        onOpenSetorCargoModal={() => setSetorCargoModalOpen(true)}
        onOpenAddEmployee={(cargoId) => {
          setEditingEmployee(null);
          setDefaultCargoForNew(cargoId);
          setEmployeeModalOpen(true);
        }}
        onOptimizeSchedule={() => {
          void handleOptimizeSchedule();
        }}
        optimizing={optimizing}
        onResetDemo={handleResetDemo}
      />

      <main className="flex-1 px-4 lg:px-6 py-5 space-y-5 max-w-[1600px] w-full mx-auto">
        {optimizationBanner && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-2.5 rounded-xl flex items-center justify-between gap-3 text-xs font-medium">
            <span>{optimizationBanner}</span>
            <button
              onClick={() => setOptimizationBanner(null)}
              className="text-emerald-700 hover:text-emerald-950 font-semibold shrink-0"
            >
              Fechar
            </button>
          </div>
        )}
        <KpiBentoRow
          mode={mode}
          activeScenario={activeScenario}
          onSelectScenario={setActiveScenario}
          summaries={scenarioSummaries}
          employees={employees}
          setores={setores}
          onOpenDetails={() => setDetailsModalOpen(true)}
          onOpenOvertimeModal={() => setOvertimeModalOpen(true)}
        />

        {activeView === 'calendar' && (
          <CalendarBoard
            year={year}
            monthIndex={monthIndex}
            dayAnalyses={dayAnalyses}
            selectedDay={safeSelectedDay}
            onSelectDay={setSelectedDay}
            store={store}
            cargos={cargos}
            setores={setores}
            employees={employees}
            selectedSetorId={selectedSetorId}
            selectedEmployeeId={selectedEmployeeId}
            onSelectEmployee={setSelectedEmployeeId}
            mode={mode}
            onEditEmployee={(emp) => {
              setEditingEmployee(emp);
              setEmployeeModalOpen(true);
            }}
            onToggleDayOff={handleToggleDayOff}
            onAssignPjShift={(emp, day) => setPjAssignTarget({ emp, day })}
            onQuickCoverPj={setQuickPjCoverReq}
          />
        )}

        {activeView === 'timeline' && currentDayAnalysis && (
          <div className="space-y-4">
            <MonthStrip
              year={year}
              monthIndex={monthIndex}
              dayAnalyses={dayAnalyses}
              selectedDay={safeSelectedDay}
              onSelectDay={setSelectedDay}
            />
            <CoverageChart analysis={currentDayAnalysis} store={store} />
            <DailyTimeline
              year={year}
              monthIndex={monthIndex}
              analysis={currentDayAnalysis}
              store={store}
              cargos={cargos}
              selectedSetorId={selectedSetorId}
              mode={mode}
              onPrevDay={() =>
                setSelectedDay((d) => (d > 1 ? d - 1 : daysInMonth))
              }
              onNextDay={() =>
                setSelectedDay((d) => (d < daysInMonth ? d + 1 : 1))
              }
              onEditEmployee={(emp) => {
                setEditingEmployee(emp);
                setEmployeeModalOpen(true);
              }}
              onToggleDayOff={handleToggleDayOff}
              onUpdateDayShift={handleUpdateDayShift}
              onAssignPjShift={(emp, day) => setPjAssignTarget({ emp, day })}
              onQuickCoverPj={setQuickPjCoverReq}
            />
          </div>
        )}

        {activeView === 'team' && (
          <TeamDirectoryView
            employees={employees}
            setores={setores}
            cargos={cargos}
            store={store}
            selectedSetorId={selectedSetorId}
            onEditEmployee={(emp) => {
              setEditingEmployee(emp);
              setEmployeeModalOpen(true);
            }}
            onDeleteEmployee={handleDeleteEmployee}
            onDeleteAllEmployees={handleDeleteAllEmployees}
            onAddEmployee={() => {
              setEditingEmployee(null);
              setDefaultCargoForNew(undefined);
              setEmployeeModalOpen(true);
            }}
            onOpenSetorCargoModal={() => setSetorCargoModalOpen(true)}
          />
        )}

        {activeView === 'analytics' && (
          <AnalyticsView
            year={year}
            monthIndex={monthIndex}
            store={store}
            setores={setores}
            cargos={cargos}
            employees={employees}
            dayAnalyses={dayAnalyses}
            mode={mode}
            activeScenario={activeScenario}
            summaries={scenarioSummaries}
          />
        )}
      </main>

      {/* Modals */}
      {employeeModalOpen && (
        <EmployeeModal
          employee={editingEmployee}
          defaultCargoId={defaultCargoForNew}
          setores={setores}
          cargos={cargos}
          store={store}
          onSave={handleSaveEmployee}
          onDelete={editingEmployee ? handleDeleteEmployee : undefined}
          onClose={() => {
            setEmployeeModalOpen(false);
            setEditingEmployee(null);
          }}
        />
      )}

      {setorCargoModalOpen && (
        <SetorCargoModal
          setores={setores}
          cargos={cargos}
          onSaveSetores={(s) => {
            pushHistory();
            setSetores(s);
            if (
              selectedSetorId !== 'all' &&
              !s.some((item) => item.id === selectedSetorId)
            ) {
              setSelectedSetorId('all');
            }
          }}
          onSaveCargos={(c) => {
            pushHistory();
            setCargos(c);
          }}
          onClose={() => setSetorCargoModalOpen(false)}
        />
      )}

      {storeModalOpen && (
        <StoreModal
          store={store}
          onSave={(newStore) => {
            pushHistory();
            setStore(newStore);
            setStoreModalOpen(false);
          }}
          onClose={() => setStoreModalOpen(false)}
        />
      )}

      {detailsModalOpen && (
        <ScenarioDetailsModal
          summaries={scenarioSummaries}
          activeScenario={activeScenario}
          employees={employees}
          onSelectScenario={setActiveScenario}
          onClose={() => setDetailsModalOpen(false)}
        />
      )}

      {pjAssignTarget && (
        <PjDayShiftModal
          employee={pjAssignTarget.emp}
          day={pjAssignTarget.day}
          onSave={handleAssignPjShift}
          onClose={() => setPjAssignTarget(null)}
        />
      )}

      {overtimeModalOpen && (
        <OvertimeModal
          store={store}
          employees={employees}
          cargos={cargos}
          dayAnalyses={dayAnalyses}
          onUpdateStore={(newStore) => {
            pushHistory();
            setStore(newStore);
          }}
          onToggleAllowOvertime={handleToggleAllowOvertime}
          onClose={() => setOvertimeModalOpen(false)}
        />
      )}

      {quickPjCoverReq && (
        <QuickPjCoverModal
          request={quickPjCoverReq}
          employees={employees}
          cargos={cargos}
          setores={setores}
          onAssignExistingPj={(empId, day, shift, coversCargoId) => {
            pushHistory();
            const emp = employees.find((e) => e.id === empId);
            const cover =
              coversCargoId && emp && emp.cargoId !== coversCargoId
                ? coversCargoId
                : undefined;
            setOverrides((prev) => ({
              ...prev,
              [empId]: {
                ...(prev[empId] || {}),
                [day]: {
                  isOff: false,
                  customShift: shift,
                  coversCargoId: cover,
                },
              },
            }));
            setQuickPjCoverReq(null);
          }}
          onCreateAndAssignPj={(newEmp, day, shift, coversCargoId) => {
            pushHistory();
            const withMulti: Employee = {
              ...newEmp,
              pjCanCoverCargoIds:
                newEmp.pjCanCoverCargoIds ??
                defaultPjCanCoverCargoIds(newEmp, cargos),
            };
            setEmployees((prev) => [...prev, withMulti]);
            setOverrides((prev) => ({
              ...prev,
              [withMulti.id]: {
                [day]: {
                  isOff: false,
                  customShift: shift,
                  coversCargoId:
                    coversCargoId && withMulti.cargoId !== coversCargoId
                      ? coversCargoId
                      : undefined,
                },
              },
            }));
            setQuickPjCoverReq(null);
          }}
          onClose={() => setQuickPjCoverReq(null)}
        />
      )}
    </div>
  );
}
