import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cargo,
  CompanyMeta,
  DayOverridesMap,
  Employee,
  ScenarioType,
  ScheduleMode,
  isFiveByTwoMode,
  isNineHourFiveByTwo,
  Setor,
  ShiftWindow,
  StoreConfig,
  VacationPeriod,
} from './types/schedule';
import {
  DATA_SEED_VERSION,
  INITIAL_CARGOS,
  INITIAL_EMPLOYEES,
  INITIAL_OVERRIDES,
  INITIAL_SETORES,
  INITIAL_STORE,
} from './data/initialData';
import {
  FOURMED_CARGOS,
  FOURMED_CORINGA_IDS,
  FOURMED_EMPLOYEES,
  FOURMED_STORE,
} from './data/fourMedData';
import { applyVacationReportDefaults } from './data/vacationReports';
import { isSupabaseConfigured } from './lib/supabase';
import {
  getActiveStore,
  listWorkspaceCompanies,
  loadWorkspaceFromDb,
  normalizeWorkspaceSnapshot,
  saveWorkspaceToDb,
  type WorkspaceSnapshot,
} from './lib/db';
import {
  DEFAULT_WORKSPACE_SLUG,
  resolveWorkspaceSlug,
  setWorkspaceSlug,
} from './lib/workspaceSlug';
import {
  employeesForStore,
  isVacationLockedOverride,
  reconcileVacationOverrides,
} from './domain/vacations';
import {
  adaptShiftToDailyWorkMin,
  applyAiSchedulePlan,
  bandFromTurno,
  buildAiSchedulePromptPayload,
  dailyWorkMinutesForMode,
  inferTurnoFromShift,
  type AiSchedulePlan,
} from './engine/aiSchedule';
import {
  analyzeDay,
  calculateScenarioSummaries,
  defaultPjCanCoverCargoIds,
  enforceSetorSecondRestSpacing,
  getMultiCoverCargoIds,
  getWorkedMinutes,
  isClosedHolidayDay,
  isFarmaceuticoEmployee,
  isOpenHolidayDay,
  normalizeRestDays5x2,
  optimizeSchedule,
  resolveSaturdayShift,
  SATURDAY_WORK_MINUTES,
} from './engine/scheduleEngine';
import {
  getDaysInMonth,
  getScheduleDays,
  getScheduleStartDay,
} from './utils/time';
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
import { VacationAnnualView } from './components/VacationAnnualView';

const INTERATIVA_FARMA_WEEKDAY = {
  manha: { start: '07:50', lunchStart: '', lunchEnd: '', end: '18:00' },
  tarde: { start: '12:30', lunchStart: '', lunchEnd: '', end: '21:00' },
} as const;

const STORAGE_KEY = `simulador_escala_5x2_v${DATA_SEED_VERSION}`;
const LEGACY_STORAGE_KEYS = [
  'simulador_escala_5x2_v7',
  'simulador_escala_5x2_v6',
  'simulador_escala_5x2_v5',
  'simulador_escala_5x2_v4',
  'simulador_escala_5x2_v3',
];

interface AppSnapshot {
  store: StoreConfig;
  stores: StoreConfig[];
  activeStoreId: string;
  setores: Setor[];
  cargos: Cargo[];
  employees: Employee[];
  overrides: DayOverridesMap;
  vacationPeriods: VacationPeriod[];
  seedVersion?: number;
}

/** Demo antigo (Bela Vista / João Vito) — não reaproveitar no link. */
function isLegacyDemoSnapshot(snapshot: {
  store?: StoreConfig;
  employees?: Employee[];
}): boolean {
  const storeName = snapshot.store?.name ?? '';
  if (/bela\s*vista/i.test(storeName)) return true;
  const names = (snapshot.employees ?? []).map((e) => e.name.toLowerCase());
  return (
    names.some((n) => n.includes('joão vito') || n.includes('joao vito')) ||
    names.some((n) => n.includes('fabio homsl'))
  );
}

function buildSeedSnapshot(): AppSnapshot {
  const withVac = applyVacationReportDefaults(INITIAL_EMPLOYEES, [INITIAL_STORE]);
  return {
    seedVersion: DATA_SEED_VERSION,
    store: withVac.stores[0],
    stores: withVac.stores,
    activeStoreId: withVac.stores[0].id,
    setores: INITIAL_SETORES,
    cargos: INITIAL_CARGOS,
    employees: withVac.employees,
    overrides: INITIAL_OVERRIDES,
    vacationPeriods: [],
  };
}

function toAppSnapshot(
  raw: Partial<WorkspaceSnapshot> & { store?: StoreConfig }
): AppSnapshot {
  const n = normalizeWorkspaceSnapshot(raw);
  if (!n) {
    return buildSeedSnapshot();
  }
  return {
    seedVersion: n.seedVersion,
    store: getActiveStore(n),
    stores: n.stores,
    activeStoreId: n.activeStoreId,
    setores: n.setores,
    cargos: n.cargos,
    employees: n.employees,
    overrides: n.overrides,
    vacationPeriods: n.vacationPeriods,
  };
}

function migrateEssentialDailyCargos(snapshot: AppSnapshot): AppSnapshot {
  // Cargos e lista de funcionários: só o que já está salvo — sem recriar demo/antigos
  const baseStores =
    snapshot.stores?.length
      ? snapshot.stores
      : snapshot.store
        ? [snapshot.store]
        : [INITIAL_STORE];
  const isFourMedWorkspace = baseStores.some(
    (st) => st.id === FOURMED_STORE.id || st.id.startsWith('fourmed-')
  );

  // Migração de horários Interativa — não aplicar na FourMed
  const stores = baseStores.map((st) => {
    if (st.id === FOURMED_STORE.id || st.id.startsWith('fourmed-')) {
      const holidays = Array.from(
        new Set([
          ...(st.holidays?.length ? st.holidays : FOURMED_STORE.holidays),
          ...FOURMED_STORE.holidays,
        ])
      ).sort((a, b) => a - b);
      return {
        ...st,
        openTime: FOURMED_STORE.openTime,
        closeTime: FOURMED_STORE.closeTime,
        saturdayOpenTime: st.saturdayOpenTime ?? FOURMED_STORE.saturdayOpenTime,
        saturdayCloseTime:
          st.saturdayCloseTime ?? FOURMED_STORE.saturdayCloseTime,
        saturdayMinPeople:
          st.saturdayMinPeople ?? FOURMED_STORE.saturdayMinPeople,
        saturdayRotationEmployeeIds:
          st.saturdayRotationEmployeeIds?.length
            ? st.saturdayRotationEmployeeIds
            : FOURMED_STORE.saturdayRotationEmployeeIds,
        closedWeekdays: st.closedWeekdays ?? [0],
        holidays,
        // FourMed: todo feriado fecha a loja (não conta horas)
        teamWideOffDays: holidays,
      };
    }
    return {
      ...st,
      openTime: st.openTime === '08:00' ? '07:50' : st.openTime,
      saturdayOpenTime:
        st.saturdayOpenTime === '09:00'
          ? '08:00'
          : (st.saturdayOpenTime ?? '08:00'),
      saturdayCloseTime: st.saturdayCloseTime ?? '20:00',
      closedWeekdays: st.closedWeekdays ?? [0],
      holidays: st.holidays?.length ? st.holidays : [25],
      // Interativa fecha no Natal; Ano Novo é fechado pelo motor em janeiro
      teamWideOffDays: st.teamWideOffDays ?? [25],
    };
  });
  const activeStoreId =
    snapshot.activeStoreId && stores.some((x) => x.id === snapshot.activeStoreId)
      ? snapshot.activeStoreId
      : stores[0].id;
  const store = stores.find((x) => x.id === activeStoreId) ?? stores[0];

  // FourMed: mantém a escolha Obrigatório/Opcional salva. Janela do setor só completa o que faltar.
  const fourMedById = new Map(FOURMED_CARGOS.map((c) => [c.id, c]));
  const cargos = isFourMedWorkspace
    ? snapshot.cargos.map((c) => {
        const ref = fourMedById.get(c.id);
        if (!ref) return c;
        return {
          ...c,
          requiredFrom: c.requiredFrom ?? ref.requiredFrom,
          requiredUntil: c.requiredUntil ?? ref.requiredUntil,
          alertLunchWithoutCover:
            c.alertLunchWithoutCover ?? ref.alertLunchWithoutCover ?? false,
        };
      })
    : snapshot.cargos;

  const fourMedEmpById = new Map(FOURMED_EMPLOYEES.map((x) => [x.id, x]));
  const coringaIds = new Set<string>(FOURMED_CORINGA_IDS);

  const employees = snapshot.employees.map((e) => {
    const seedEmp = isFourMedWorkspace ? fourMedEmpById.get(e.id) : undefined;
    const start = seedEmp?.current6x1?.start ?? e.current6x1?.start ?? store.openTime;
    const startMin =
      Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5) || 0);
    const openMin =
      Number(store.openTime.slice(0, 2)) * 60 +
      Number(store.openTime.slice(3, 5) || 0);
    const closeMin =
      Number(store.closeTime.slice(0, 2)) * 60 +
      Number(store.closeTime.slice(3, 5) || 0);
    const mid = (openMin + closeMin) / 2;
    const inferredTurno =
      startMin >= 9 * 60 + 30 && startMin < 11 * 60
        ? 'intermediario'
        : startMin < mid - 60
          ? 'manha'
          : 'tarde';
    // Turno cadastrado prevalece; seed FourMed manda no horário padrão
    const turno = seedEmp?.turno ?? e.turno ?? inferredTurno;

    // FourMed: CLT folga sáb+dom ([0,6] fixa). PJ flexível / farma: [0,0].
    const fourMedWeekendRest =
      isFourMedWorkspace &&
      !(e.contractType === 'PJ' && e.pjNoFixedSchedule) &&
      !isFarmaceuticoEmployee(e, cargos);

    const next: typeof e = {
      ...e,
      // Nunca altera cargo/setor/nome
      id: e.id,
      name: e.name,
      storeId: e.storeId || store.id,
      cargoId: e.cargoId,
      setorId: e.setorId,
      restDays5x2: fourMedWeekendRest
        ? ([0, 6] as [number, number])
        : normalizeRestDays5x2(e.restDays5x2),
      // FourMed [0,6]: folga sáb+dom fixa. Farmácia: rotativa Seg–Sex.
      restMode: fourMedWeekendRest
        ? 'fixa'
        : e.restDays5x2?.[1] === 6 || e.restDays5x2?.[0] === 6
          ? 'fixa'
          : e.restMode === 'fixa'
            ? 'fixa'
            : 'rotativa',
      turno,
      isCoringa: coringaIds.has(e.id) || Boolean(e.isCoringa),
    };

    // FourMed CLT: garante 8h24 + 1h36 (e B 09–19); preserva almoço já válido
    if (isFourMedWorkspace && !(e.contractType === 'PJ' && e.pjNoFixedSchedule)) {
      const sat = e.current6x1?.saturday;
      const satOk =
        sat?.start &&
        sat?.end &&
        getWorkedMinutes(sat) === SATURDAY_WORK_MINUTES;
      // FourMed: horários oficiais do seed (A/B/Estudantil) — à risca
      const seedWin = seedEmp?.current6x1;
      if (seedWin) {
        next.current6x1 = {
          ...e.current6x1,
          start: seedWin.start,
          lunchStart: seedWin.lunchStart,
          lunchEnd: seedWin.lunchEnd,
          end: seedWin.end,
          weeklyHours: seedWin.weeklyHours ?? e.current6x1.weeklyHours,
          saturday: satOk
            ? sat
            : resolveSaturdayShift({ ...e, turno }, store),
        };
        next.optimizedShift5x2 = {
          start: seedWin.start,
          lunchStart: seedWin.lunchStart,
          lunchEnd: seedWin.lunchEnd,
          end: seedWin.end,
        };
        if (seedEmp?.shiftCode) next.shiftCode = seedEmp.shiftCode;
        if (seedEmp?.turno) next.turno = seedEmp.turno;
      } else {
        next.current6x1 = {
          ...e.current6x1,
          saturday: satOk
            ? sat
            : resolveSaturdayShift({ ...e, turno }, store),
        };
      }
    } else if (!isFourMedWorkspace) {
      // Interativa: sábado/feriado fixo 08–14 (manhã) ou 14–20 (tarde/intermediário)
      const isFarma = isFarmaceuticoEmployee(e, cargos);
      if (isFarma) {
        const morning = (e.turno ?? turno) !== 'tarde';
        const official = morning
          ? INTERATIVA_FARMA_WEEKDAY.manha
          : INTERATIVA_FARMA_WEEKDAY.tarde;
        const savedStart =
          e.optimizedShift5x2?.start || e.current6x1?.start || official.start;
        // O padrão antigo da manhã era 08:00 e apagava a abertura 07:50.
        // Qualquer outro horário salvo pelo cadastro permanece.
        const start =
          morning && savedStart === '08:00' ? official.start : savedStart;
        const weekday = {
          start,
          lunchStart:
            e.optimizedShift5x2?.lunchStart ??
            e.current6x1?.lunchStart ??
            official.lunchStart,
          lunchEnd:
            e.optimizedShift5x2?.lunchEnd ??
            e.current6x1?.lunchEnd ??
            official.lunchEnd,
          end:
            e.optimizedShift5x2?.end ||
            e.current6x1?.end ||
            official.end,
        };
        next.turno = morning ? 'manha' : 'tarde';
        next.pjNoFixedSchedule = false;
        next.restDays5x2 = [0, 0];
        next.restMode = 'fixa';
        next.pjAvailability = morning
          ? `Manhã · Seg–Sex ${weekday.start}–${weekday.end} · Sáb/feriado 14:00–20:00`
          : `Tarde · Seg–Sex ${weekday.start}–${weekday.end} · Sáb/feriado 08:00–14:00`;
        next.current6x1 = {
          ...e.current6x1,
          ...weekday,
          saturday: resolveSaturdayShift(
            { ...e, turno: next.turno, current6x1: { ...e.current6x1, ...weekday } },
            store
          ),
        };
        next.optimizedShift5x2 = { ...weekday };
      } else {
        next.current6x1 = {
          ...e.current6x1,
          saturday: resolveSaturdayShift({ ...e, turno }, store),
        };
      }
    }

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

  // Mesmo cargo nunca folga no mesmo dia (ex.: balconistas); setor com gap ≥ 2
  const spaced = enforceSetorSecondRestSpacing(employees);

  // Mantém só overrides de quem ainda existe na equipe (não traz funcionários antigos)
  const alive = new Set(spaced.map((e) => e.id));
  const overrides: DayOverridesMap = {};
  for (const [empId, days] of Object.entries(snapshot.overrides || {})) {
    if (!alive.has(empId)) continue;
    // FourMed: remove customShift do dia p/ o gráfico seguir o cadastro (almoço etc.)
    if (isFourMedWorkspace) {
      const cleaned: (typeof days) = {};
      for (const [dayKey, ov] of Object.entries(days)) {
        if (!ov) continue;
        if (ov.isOff || ov.reason === 'ferias') {
          const { customShift: _cs, autoGenerated: _ag, ...rest } = ov;
          cleaned[Number(dayKey)] = rest;
        } else if (!ov.customShift) {
          cleaned[Number(dayKey)] = ov;
        }
        // customShift puro (arraste/antigo) → descarta
      }
      if (Object.keys(cleaned).length > 0) overrides[empId] = cleaned;
    } else {
      const emp = spaced.find((x) => x.id === empId);
      // Farmacêutico Interativa: horário fixo do cadastro; mantém só férias
      if (emp && isFarmaceuticoEmployee(emp, cargos)) {
        const cleaned: typeof days = {};
        for (const [dayKey, ov] of Object.entries(days)) {
          if (!ov) continue;
          if (isVacationLockedOverride(ov)) {
            cleaned[Number(dayKey)] = ov;
          }
        }
        if (Object.keys(cleaned).length > 0) overrides[empId] = cleaned;
      } else {
        overrides[empId] = days;
      }
    }
  }

  const withVac = applyVacationReportDefaults(spaced, stores);
  const storeWithVac =
    withVac.stores.find((x) => x.id === activeStoreId) ?? withVac.stores[0];

  return {
    ...snapshot,
    store: storeWithVac,
    stores: withVac.stores,
    activeStoreId,
    cargos,
    employees: withVac.employees,
    overrides,
    vacationPeriods: snapshot.vacationPeriods ?? [],
  };
}

function parseStoredSnapshot(raw: string | null): AppSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    const n = normalizeWorkspaceSnapshot(parsed);
    if (!n) return null;
    return toAppSnapshot(n);
  } catch {
    // ignore
  }
  return null;
}

function loadInitialSnapshot(): AppSnapshot {
  try {
    // 1) Cache da semente atual (equipe Interativa publicada)
    const current = parseStoredSnapshot(localStorage.getItem(STORAGE_KEY));
    if (
      current &&
      current.seedVersion === DATA_SEED_VERSION &&
      !isLegacyDemoSnapshot(current)
    ) {
      return migrateEssentialDailyCargos({
        ...current,
        seedVersion: DATA_SEED_VERSION,
      });
    }

    // 2) Legados: prefira v6 (Interativa) e ignore o demo Bela Vista / João Vito
    for (const key of LEGACY_STORAGE_KEYS) {
      const legacy = parseStoredSnapshot(localStorage.getItem(key));
      if (!legacy || isLegacyDemoSnapshot(legacy)) continue;
      return migrateEssentialDailyCargos({
        ...legacy,
        seedVersion: DATA_SEED_VERSION,
      });
    }
  } catch {
    // ignore corrupted storage
  }

  // Limpa chaves antigas do demo para o link refletir a equipe publicada
  try {
    for (const key of LEGACY_STORAGE_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }

  return buildSeedSnapshot();
}

export default function App() {
  const initial = useMemo(() => loadInitialSnapshot(), []);

  const [stores, setStores] = useState<StoreConfig[]>(
    initial.stores?.length ? initial.stores : [initial.store]
  );
  const [activeStoreId, setActiveStoreId] = useState(
    initial.activeStoreId ?? initial.store.id
  );
  const store = useMemo(
    () => stores.find((x) => x.id === activeStoreId) ?? stores[0] ?? INITIAL_STORE,
    [stores, activeStoreId]
  );
  const setStore = (newStore: StoreConfig) => {
    setStores((prev) => {
      const exists = prev.some((s) => s.id === newStore.id);
      return exists
        ? prev.map((s) => (s.id === newStore.id ? newStore : s))
        : [...prev, newStore];
    });
    setActiveStoreId(newStore.id);
  };
  const [setores, setSetores] = useState<Setor[]>(initial.setores);
  const [cargos, setCargos] = useState<Cargo[]>(initial.cargos);
  const [employees, setEmployees] = useState<Employee[]>(initial.employees);
  const [overrides, setOverrides] = useState<DayOverridesMap>(
    initial.overrides
  );
  const [vacationPeriods, setVacationPeriods] = useState<VacationPeriod[]>(
    initial.vacationPeriods ?? []
  );
  const [workspaceSlug, setWorkspaceSlugState] = useState(() =>
    resolveWorkspaceSlug()
  );
  const [companies, setCompanies] = useState<CompanyMeta[]>([]);
  const [companyName, setCompanyName] = useState(initial.store.name);

  const storeEmployees = useMemo(
    () => employeesForStore(employees, store.id),
    [employees, store.id]
  );

  const applyVacationsToOverrides = (
    periods: VacationPeriod[],
    baseOverrides: DayOverridesMap,
    y: number,
    m: number,
    storeId: string,
    emps: Employee[]
  ) => {
    const ids = new Set(
      emps.filter((e) => e.storeId === storeId).map((e) => e.id)
    );
    return reconcileVacationOverrides(baseOverrides, periods, y, m, ids);
  };

  // Undo / Redo stacks
  const [history, setHistory] = useState<AppSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<AppSnapshot[]>([]);

  const snapshotNow = (): AppSnapshot => ({
    store,
    stores,
    activeStoreId,
    setores,
    cargos,
    employees,
    overrides,
    vacationPeriods,
  });

  const restoreSnapshot = (snap: AppSnapshot) => {
    setStores(snap.stores?.length ? snap.stores : [snap.store]);
    setActiveStoreId(snap.activeStoreId ?? snap.store.id);
    setSetores(snap.setores);
    setCargos(snap.cargos);
    setEmployees(snap.employees);
    setOverrides(snap.overrides);
    setVacationPeriods(snap.vacationPeriods ?? []);
  };

  const pushHistory = () => {
    setHistory((prev) => [...prev.slice(-19), snapshotNow()]);
    setRedoStack([]);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setRedoStack((r) => [...r, snapshotNow()]);
    setHistory((h) => h.slice(0, -1));
    restoreSnapshot(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setHistory((h) => [...h, snapshotNow()]);
    setRedoStack((r) => r.slice(0, -1));
    restoreSnapshot(next);
  };

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        seedVersion: DATA_SEED_VERSION,
        store,
        stores,
        activeStoreId,
        setores,
        cargos,
        employees,
        overrides,
        vacationPeriods,
      })
    );
  }, [
    store,
    stores,
    activeStoreId,
    setores,
    cargos,
    employees,
    overrides,
    vacationPeriods,
  ]);

  // Calendar & Simulation State
  const [year, setYear] = useState(2026);
  const [monthIndex, setMonthIndex] = useState(11); // Dezembro de 2026
  const [selectedDay, setSelectedDay] = useState(16);
  const [mode, setMode] = useState<ScheduleMode>('5x2');
  const [dbReady, setDbReady] = useState(!isSupabaseConfigured);
  const [dbConnected, setDbConnected] = useState(false);
  const hydrateDone = useRef(false);

  // Hidrata do Supabase (fonte da verdade entre navegadores/deploys)
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    hydrateDone.current = false;
    setDbReady(false);
    let cancelled = false;

    (async () => {
      const slug = resolveWorkspaceSlug();
      setWorkspaceSlugState(slug);
      const remote = await loadWorkspaceFromDb(slug);
      if (cancelled) return;
      const list = await listWorkspaceCompanies();
      if (!cancelled) setCompanies(list);

      if (remote && !isLegacyDemoSnapshot(remote.snapshot)) {
        const migrated = migrateEssentialDailyCargos(
          toAppSnapshot({
            ...remote.snapshot,
            seedVersion: DATA_SEED_VERSION,
          })
        );
        restoreSnapshot(migrated);
        setCompanyName(remote.meta.name);
        setMode(remote.meta.scheduleMode);
        setYear(remote.meta.year);
        setMonthIndex(remote.meta.monthIndex);
        const reconciled = applyVacationsToOverrides(
          migrated.vacationPeriods,
          migrated.overrides,
          remote.meta.year,
          remote.meta.monthIndex,
          migrated.activeStoreId,
          migrated.employees
        );
        setOverrides(reconciled);
        setDbConnected(true);
      } else if (slug === DEFAULT_WORKSPACE_SLUG) {
        const seed = buildSeedSnapshot();
        const ok = await saveWorkspaceToDb(
          {
            seedVersion: DATA_SEED_VERSION,
            store: seed.store,
            stores: seed.stores,
            activeStoreId: seed.activeStoreId,
            setores: seed.setores,
            cargos: seed.cargos,
            employees: seed.employees,
            overrides: seed.overrides,
            vacationPeriods: seed.vacationPeriods,
          },
          { scheduleMode: '5x2', year: 2026, monthIndex: 11 },
          slug
        );
        setDbConnected(ok);
      }

      hydrateDone.current = true;
      setDbReady(true);
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceSlug]);

  // Persiste no Supabase (debounce) depois da hidratação
  useEffect(() => {
    if (!isSupabaseConfigured || !dbReady || !hydrateDone.current) return;

    const timer = window.setTimeout(() => {
      void saveWorkspaceToDb(
        {
          seedVersion: DATA_SEED_VERSION,
          store,
          stores,
          activeStoreId,
          setores,
          cargos,
          employees,
          overrides,
          vacationPeriods,
        },
        { scheduleMode: mode, year, monthIndex },
        workspaceSlug
      ).then((ok) => {
        if (ok) setDbConnected(true);
      });
    }, 900);

    return () => window.clearTimeout(timer);
  }, [
    store,
    stores,
    activeStoreId,
    setores,
    cargos,
    employees,
    overrides,
    vacationPeriods,
    mode,
    year,
    monthIndex,
    dbReady,
    workspaceSlug,
  ]);
  useEffect(() => {
    setOverrides((prev) =>
      applyVacationsToOverrides(
        vacationPeriods,
        prev,
        year,
        monthIndex,
        activeStoreId,
        employees
      )
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, monthIndex, activeStoreId]);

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
  const scheduleStartDay = getScheduleStartDay(year, monthIndex);
  const scheduleDays = useMemo(
    () => getScheduleDays(year, monthIndex),
    [year, monthIndex]
  );
  const safeSelectedDay = Math.min(
    Math.max(selectedDay, scheduleStartDay),
    daysInMonth
  );

  const dayAnalyses = useMemo(() => {
    return scheduleDays.map((d) =>
      analyzeDay({
        year,
        monthIndex,
        day: d,
        store,
        setores,
        cargos,
        employees: storeEmployees,
        mode,
        scenario: activeScenario,
        overrides,
      })
    );
  }, [
    year,
    monthIndex,
    scheduleDays,
    store,
    setores,
    cargos,
    storeEmployees,
    mode,
    activeScenario,
    overrides,
  ]);

  // Garante que o dia selecionado exista na escala do mês (ex.: dez começa no 16)
  useEffect(() => {
    if (selectedDay < scheduleStartDay) {
      setSelectedDay(scheduleStartDay);
    } else if (selectedDay > daysInMonth) {
      setSelectedDay(daysInMonth);
    }
  }, [selectedDay, scheduleStartDay, daysInMonth]);

  // Ao trocar 5x2 ↔ 5x2_9h: adapta jornada (8h24 ↔ 9h) preservando entrada/almoço
  useEffect(() => {
    if (!isFiveByTwoMode(mode)) return;
    const targetMin = dailyWorkMinutesForMode(mode);

    setEmployees((prev) => {
      let changed = false;
      const next = prev.map((e) => {
        const isFarma = isFarmaceuticoEmployee(e, cargos);

        // Farmacêutico: horário próprio (não estica para 9h / 8h24)
        if (isFarma) {
          if (e.restDays5x2[0] === 0 && e.restDays5x2[1] === 0 && e.restMode === 'fixa') {
            return e;
          }
          changed = true;
          return {
            ...e,
            restDays5x2: [0, 0] as [number, number],
            restMode: 'fixa' as const,
          };
        }

        // PJ flexível: só normaliza folga; farmacêutico permanece sem 2ª folga
        if (e.contractType === 'PJ' && e.pjNoFixedSchedule) {
          if (isFarma) {
            if (e.restDays5x2[0] === 0 && e.restDays5x2[1] === 0) return e;
            changed = true;
            return {
              ...e,
              restDays5x2: [0, 0] as [number, number],
              restMode: 'fixa' as const,
            };
          }
          const normalized = normalizeRestDays5x2(e.restDays5x2, mode);
          const weekend = normalized[1] === 6;
          const restOk =
            normalized[1] === e.restDays5x2[1] &&
            (weekend
              ? e.restMode === 'fixa'
              : e.restMode === 'rotativa');
          if (restOk) return e;
          changed = true;
          return {
            ...e,
            restDays5x2: normalized,
            restMode: weekend ? ('fixa' as const) : ('rotativa' as const),
          };
        }

        const normalized = isFarma
          ? ([0, 0] as [number, number])
          : normalizeRestDays5x2(e.restDays5x2, mode);
        const weekend = normalized[1] === 6;
        const baseShift = e.optimizedShift5x2 ?? {
          start: e.current6x1.start,
          lunchStart: e.current6x1.lunchStart,
          lunchEnd: e.current6x1.lunchEnd,
          end: e.current6x1.end,
        };
        const currentWorked = getWorkedMinutes(baseShift);
        // FourMed: horários oficiais (A/B/Estudantil/Marcos sem almoço) — não adaptar
        const isFourMedEmp =
          e.storeId === FOURMED_STORE.id || e.id.startsWith('fourmed-');
        const needsRebuild =
          !isFourMedEmp && Math.abs(currentWorked - targetMin) > 5;
        const restChanged = isFarma
          ? e.restDays5x2[1] !== 0 || e.restMode !== 'fixa'
          : normalized[1] !== e.restDays5x2[1] ||
            e.restMode !== (weekend ? 'fixa' : 'rotativa');

        if (!needsRebuild && !restChanged) {
          return e;
        }

        changed = true;
        const turno =
          e.turno ?? inferTurnoFromShift(e.current6x1.start, store);
        const band = bandFromTurno(turno);
        // Preserva entrada + almoço; só ajusta a saída para a meta do modo
        const weekday = needsRebuild
          ? adaptShiftToDailyWorkMin(baseShift, store, targetMin, band)
          : e.optimizedShift5x2 ?? baseShift;

        return {
          ...e,
          turno,
          restDays5x2: isFourMedEmp && weekend ? ([0, 6] as [number, number]) : normalized,
          restMode:
            isFarma || weekend ? ('fixa' as const) : ('rotativa' as const),
          optimizedShift5x2: weekday,
        };
      });
      return changed ? next : prev;
    });

    // Adapta overrides de dia útil à jornada do modo (não apaga entrada/almoço)
    setOverrides((prev) => {
      let changed = false;
      const next: DayOverridesMap = { ...prev };
      for (const empId of Object.keys(prev)) {
        const byDay = prev[empId];
        if (!byDay) continue;
        const dayMap = { ...byDay };
        for (const dayKey of Object.keys(dayMap)) {
          const day = Number(dayKey);
          const ov = dayMap[day];
          if (!ov?.customShift) continue;
          const dow = new Date(year, monthIndex, day).getDay();
          const isSatOrHol =
            dow === 6 ||
            isOpenHolidayDay(store, monthIndex, day) ||
            isClosedHolidayDay(store, monthIndex, day);
          if (isSatOrHol) continue;
          const worked = getWorkedMinutes(ov.customShift);
          if (Math.abs(worked - targetMin) <= 5) continue;
          changed = true;
          // autoGenerated PJ: deixa recalcular do zero
          if (ov.autoGenerated) {
            delete dayMap[day];
            continue;
          }
          const band = bandFromTurno(
            inferTurnoFromShift(ov.customShift.start, store)
          );
          dayMap[day] = {
            ...ov,
            customShift: adaptShiftToDailyWorkMin(
              ov.customShift,
              store,
              targetMin,
              band
            ),
          };
        }
        if (Object.keys(dayMap).length === 0) delete next[empId];
        else next[empId] = dayMap;
      }
      return changed ? next : prev;
    });
  }, [mode, store.openTime, store.closeTime, store.holidays, year, monthIndex, cargos]);

  // Persiste alocação automática de PJ flexível (9h + 1h almoço maleável)
  useEffect(() => {
    const patches: {
      empId: string;
      day: number;
      shift: ShiftWindow;
      coversCargoId?: string;
    }[] = [];
    const assignedKeys = new Set<string>();

    for (const da of dayAnalyses) {
      for (const a of da.autoPjAssignments ?? []) {
        const existing = overrides[a.empId]?.[da.day];
        // Não sobrescreve edição manual nem folga explícita
        if (existing?.isOff === true) continue;
        if (existing?.customShift && !existing.autoGenerated) continue;
        assignedKeys.add(`${a.empId}:${da.day}`);
        patches.push({
          empId: a.empId,
          day: da.day,
          shift: a.shift,
          coversCargoId: a.coversCargoId,
        });
      }
    }

    setOverrides((prev) => {
      let changed = false;
      const next: DayOverridesMap = { ...prev };

      // Limpa autoGenerated em dias sem alocação (folga rotativa etc.)
      for (const empId of Object.keys(prev)) {
        const byDay = prev[empId];
        if (!byDay) continue;
        const dayMap = { ...byDay };
        for (const dayKey of Object.keys(dayMap)) {
          const day = Number(dayKey);
          const ov = dayMap[day];
          if (!ov?.autoGenerated) continue;
          if (assignedKeys.has(`${empId}:${day}`)) continue;
          changed = true;
          delete dayMap[day];
        }
        if (Object.keys(dayMap).length === 0) delete next[empId];
        else next[empId] = dayMap;
      }

      for (const p of patches) {
        const cur = next[p.empId]?.[p.day];
        if (cur?.isOff === true) continue;
        if (cur?.customShift && !cur.autoGenerated) continue;
        const same =
          cur?.autoGenerated &&
          cur.customShift?.start === p.shift.start &&
          cur.customShift?.end === p.shift.end &&
          cur.customShift?.lunchStart === p.shift.lunchStart &&
          cur.customShift?.lunchEnd === p.shift.lunchEnd;
        if (same) continue;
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
    dayAnalyses.find((da) => da.day === safeSelectedDay) ?? dayAnalyses[0];

  const scenarioSummaries = useMemo(
    () =>
      calculateScenarioSummaries({
        year,
        monthIndex,
        store,
        setores,
        cargos,
        employees: storeEmployees,
        overrides,
      }),
    [year, monthIndex, store, setores, cargos, storeEmployees, overrides]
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
    const existing = overrides[empId]?.[day];
    if (isVacationLockedOverride(existing)) return;
    pushHistory();
    const targetDay = dayAnalyses.find((da) => da.day === day);
    const currentDaySched = targetDay?.schedules.find(
      (s) => s.employee.id === empId
    );
    const currentlyOff = currentDaySched?.isOff ?? false;
    const nextOff = !currentlyOff;
    setOverrides((prev) => {
      const prevDay = prev[empId]?.[day] ?? {};
      if (!nextOff) {
        const { reason: _r, ...rest } = prevDay;
        return {
          ...prev,
          [empId]: {
            ...(prev[empId] || {}),
            [day]: { ...rest, isOff: false },
          },
        };
      }
      return {
        ...prev,
        [empId]: {
          ...(prev[empId] || {}),
          [day]: {
            ...prevDay,
            isOff: true,
            reason: 'folga',
          },
        },
      };
    });
  };

  const handleSaveEmployee = (emp: Employee) => {
    pushHistory();
    let withStore: Employee = { ...emp, storeId: emp.storeId || store.id };
    // PJ: alinha disponibilidade ao turno para a alocação automática
    if (withStore.contractType === 'PJ' && withStore.pjNoFixedSchedule) {
      const avail =
        withStore.turno === 'tarde'
          ? 'Flexível · Prioridade Tarde/Fechamento'
          : withStore.turno === 'intermediario'
            ? 'Flexível · Prioridade Intermediário'
            : 'Flexível · Prioridade Abertura/Manhã';
      withStore = { ...withStore, pjAvailability: avail };
    }
    // 5x2: cadastro do modal manda no gráfico (almoço/entrada/saída)
    if (
      !(withStore.contractType === 'PJ' && withStore.pjNoFixedSchedule) &&
      withStore.current6x1
    ) {
      withStore = {
        ...withStore,
        optimizedShift5x2: {
          start: withStore.current6x1.start,
          lunchStart: withStore.current6x1.lunchStart,
          lunchEnd: withStore.current6x1.lunchEnd,
          end: withStore.current6x1.end,
        },
      };
    }
    const prevEmp = employees.find((e) => e.id === withStore.id);
    const turnoChanged = Boolean(prevEmp && prevEmp.turno !== withStore.turno);
    const hoursChanged = Boolean(
      prevEmp &&
        (prevEmp.current6x1?.start !== withStore.current6x1?.start ||
          prevEmp.current6x1?.lunchStart !== withStore.current6x1?.lunchStart ||
          prevEmp.current6x1?.lunchEnd !== withStore.current6x1?.lunchEnd ||
          prevEmp.current6x1?.end !== withStore.current6x1?.end)
    );
    setEmployees((prev) => {
      const exists = prev.some((e) => e.id === withStore.id);
      return exists
        ? prev.map((e) => (e.id === withStore.id ? withStore : e))
        : [...prev, withStore];
    });
    // Limpa customShift do dia: senão o gráfico ignora o almoço recém-salvo
    if (
      hoursChanged ||
      turnoChanged ||
      (withStore.contractType === 'PJ' && withStore.pjNoFixedSchedule)
    ) {
      setOverrides((prev) => {
        const byDay = prev[withStore.id];
        if (!byDay) return prev;
        const dayMap: typeof byDay = {};
        let changed = false;
        for (const dayKey of Object.keys(byDay)) {
          const day = Number(dayKey);
          const ov = byDay[day];
          if (!ov) continue;
          if (ov.autoGenerated || (hoursChanged && ov.customShift && !ov.isOff)) {
            changed = true;
            if (ov.isOff || ov.reason === 'ferias') {
              const { customShift: _cs, autoGenerated: _ag, ...rest } = ov;
              dayMap[day] = rest;
            }
            continue;
          }
          dayMap[day] = ov;
        }
        if (!changed && Object.keys(dayMap).length === Object.keys(byDay).length) {
          return prev;
        }
        const next = { ...prev };
        if (Object.keys(dayMap).length === 0) delete next[withStore.id];
        else next[withStore.id] = dayMap;
        return next;
      });
    }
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

  const handleChangeVacations = (periods: VacationPeriod[]) => {
    pushHistory();
    setVacationPeriods(periods);
    setOverrides((prev) =>
      reconcileVacationOverrides(
        prev,
        periods,
        year,
        monthIndex,
        new Set(storeEmployees.map((e) => e.id))
      )
    );
  };

  const handleSelectCompany = (slug: string) => {
    setWorkspaceSlug(slug);
    setWorkspaceSlugState(slug);
    window.location.reload();
  };

  const handleSelectStore = (storeId: string) => {
    if (storeId === activeStoreId) return;
    pushHistory();
    setActiveStoreId(storeId);
    setSelectedEmployeeId('all');
    setOverrides((prev) =>
      applyVacationsToOverrides(
        vacationPeriods,
        prev,
        year,
        monthIndex,
        storeId,
        employees
      )
    );
  };

  const handleAddStore = () => {
    pushHistory();
    const newStore: StoreConfig = {
      ...store,
      id: `store-${Date.now()}`,
      name: `${store.name} (nova)`,
    };
    setStores((prev) => [...prev, newStore]);
    setActiveStoreId(newStore.id);
    setSelectedEmployeeId('all');
  };

  const handleResetDemo = () => {
    pushHistory();
    const seed = buildSeedSnapshot();
    restoreSnapshot(seed);
    setSelectedSetorId('all');
    setOptimizationBanner(null);
  };

  const [optimizing, setOptimizing] = useState(false);

  const handleOptimizeSchedule = async () => {
    if (storeEmployees.length === 0 || optimizing) return;
    pushHistory();
    // Mantém 5x2 ou 5x2_9h; se estiver em 6x1, usa o clássico 8h24
    const optimizeMode: ScheduleMode = isFiveByTwoMode(mode) ? mode : '5x2';
    setMode(optimizeMode);
    setOptimizing(true);
    setOptimizationBanner(
      isNineHourFiveByTwo(optimizeMode)
        ? 'IA calculando turnos de 9h (folga Seg–Sex) e 42h/sem…'
        : 'IA calculando turnos de 8h24 e melhores folgas…'
    );

    const lockIdentity = (next: Employee, base: Employee): Employee => ({
      ...next,
      id: base.id,
      name: base.name,
      cargoId: base.cargoId,
      setorId: base.setorId,
      contractType: base.contractType,
      salary: base.salary,
      cltChargesPct: base.cltChargesPct,
      pjCanCoverCargoIds: base.pjCanCoverCargoIds,
      pjNoFixedSchedule: base.pjNoFixedSchedule,
      pjAvailability: base.pjAvailability,
      pjHourlyRate: base.pjHourlyRate,
      allowOvertime: base.allowOvertime,
      isSimulatedHire: base.isSimulatedHire,
      // Turno cadastrado não muda pela IA
      turno: base.turno ?? next.turno,
      shiftCode: base.turno ? base.shiftCode : next.shiftCode,
      // Horário 6x1 cadastrado nunca é apagado pela IA
      current6x1: {
        ...base.current6x1,
        saturday: base.current6x1.saturday ?? next.current6x1.saturday,
      },
    });

    try {
      const payload = buildAiSchedulePromptPayload({
        year,
        monthIndex,
        store,
        cargos,
        setores,
        employees: storeEmployees,
        mode: optimizeMode,
      });

      const response = await fetch('/api/optimize-schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payload }),
      });
      const raw = await response.text();
      let data: { error?: string } & Partial<AiSchedulePlan>;
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        throw new Error(
          raw
            ? `API retornou texto inválido (${raw.slice(0, 80)})`
            : `API falhou (HTTP ${response.status})`
        );
      }
      if (!response.ok) {
        throw new Error(data?.error || `Falha na otimização com IA (HTTP ${response.status})`);
      }

      const plan = data as AiSchedulePlan;
      // Só turnos/folgas — trava cargo/setor/nome por ID (nunca por índice)
      const baseById = new Map(storeEmployees.map((e) => [e.id, e]));
      const optimizedStore = applyAiSchedulePlan(
        storeEmployees,
        plan,
        store,
        optimizeMode
      ).map((emp) => {
        const base = baseById.get(emp.id) ?? emp;
        return lockIdentity(emp, base);
      });
      const optimizedById = new Map(optimizedStore.map((e) => [e.id, e]));
      const withAiHours = employees.map(
        (e) => optimizedById.get(e.id) ?? e
      );
      // Cintos de segurança: se algo tentar mudar cargo/setor/turno/PJ/almoço, restaura
      for (const emp of withAiHours) {
        const base = baseById.get(emp.id);
        if (!base) continue;
        if (emp.cargoId !== base.cargoId) emp.cargoId = base.cargoId;
        if (emp.setorId !== base.setorId) emp.setorId = base.setorId;
        if (emp.name !== base.name) emp.name = base.name;
        if (base.turno) emp.turno = base.turno;
        if (base.contractType === 'PJ') {
          emp.optimizedShift5x2 = base.optimizedShift5x2;
          emp.current6x1 = base.current6x1;
          emp.restDays5x2 = base.restDays5x2;
          continue;
        }
        // CLT: mantém almoço já cadastrado dentro da jornada do turno
        const prev = base.optimizedShift5x2 ?? base.current6x1;
        if (
          emp.optimizedShift5x2 &&
          prev?.lunchStart &&
          prev?.lunchEnd
        ) {
          emp.optimizedShift5x2 = {
            ...emp.optimizedShift5x2,
            lunchStart: prev.lunchStart,
            lunchEnd: prev.lunchEnd,
          };
        }
      }

      let alertsBefore = 0;
      let alertsAfter = 0;
      for (const d of scheduleDays) {
        alertsBefore += analyzeDay({
          year,
          monthIndex,
          day: d,
          store,
          setores,
          cargos,
          employees: storeEmployees,
          mode: optimizeMode,
          scenario: activeScenario,
          overrides,
        }).alertCount;
        const afterEmps = employees.map(
          (e) => withAiHours.find((x) => x.id === e.id) ?? e
        );
        const afterStore = employeesForStore(afterEmps, store.id);
        alertsAfter += analyzeDay({
          year,
          monthIndex,
          day: d,
          store,
          setores,
          cargos,
          employees: afterStore,
          mode: optimizeMode,
          scenario: activeScenario,
          overrides,
        }).alertCount;
      }

      setEmployees(withAiHours);
      // Overrides e cargos intactos
      const modeHint = isNineHourFiveByTwo(optimizeMode)
        ? '9h/dia · folga Seg–Sex · sáb 6h'
        : '8h24/dia · folga Seg–Sáb';
      setOptimizationBanner(
        `IA: 42h/sem (${modeHint}). Cargos/equipe intactos. ${plan.rationale} · Alertas: ${alertsBefore} → ${alertsAfter}.`
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Não foi possível usar a IA';
      // Fallback: só redistribui folgas da equipe atual — sem trocar cargo nem overrides da loja
      const result = optimizeSchedule({
        year,
        monthIndex,
        store,
        setores,
        cargos,
        employees: storeEmployees,
        mode: optimizeMode,
        scenario: activeScenario,
        overrides,
      });
      const optById = new Map(result.employees.map((e) => [e.id, e]));
      const locked = employees.map((base) => {
        if (base.storeId !== store.id) return base;
        const opt = optById.get(base.id);
        if (!opt) return base;
        if (base.contractType === 'PJ' && base.pjNoFixedSchedule) return base;
        return lockIdentity(
          {
            ...base,
            restDays5x2: opt.restDays5x2,
            restMode: opt.restMode,
            current6x1: {
              ...base.current6x1,
              restDayOfWeek: opt.current6x1.restDayOfWeek,
            },
          },
          base
        );
      });
      setEmployees(locked);
      setOptimizationBanner(
        `IA indisponível (${message}). Ajustei só folgas locais (sem mudar cargos). Confira OPENAI_API_KEY no .env / Vercel.`
      );
    } finally {
      setOptimizing(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F5FA]">
      <TopHeader
        store={store}
        stores={stores}
        activeStoreId={activeStoreId}
        onSelectStore={handleSelectStore}
        onAddStore={handleAddStore}
        companyName={companyName}
        workspaceSlug={workspaceSlug}
        companies={companies}
        onSelectCompany={handleSelectCompany}
        setores={setores}
        cargos={cargos}
        employees={storeEmployees}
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
        dbStatus={
          !isSupabaseConfigured
            ? 'local'
            : !dbReady
              ? 'loading'
              : dbConnected
                ? 'online'
                : 'offline'
        }
      />

      <main className="flex-1 px-3 sm:px-4 lg:px-6 py-4 sm:py-5 space-y-4 sm:space-y-5 max-w-[1800px] w-full mx-auto overflow-x-hidden">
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
          employees={storeEmployees}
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
            employees={storeEmployees}
            vacationPeriods={vacationPeriods}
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
                setSelectedDay((d) =>
                  d > scheduleStartDay ? d - 1 : daysInMonth
                )
              }
              onNextDay={() =>
                setSelectedDay((d) =>
                  d < daysInMonth ? d + 1 : scheduleStartDay
                )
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

        {activeView === 'vacations' && (
          <VacationAnnualView
            year={year}
            store={store}
            employees={storeEmployees}
            cargos={cargos}
            setores={setores}
            selectedSetorId={selectedSetorId}
            selectedEmployeeId={selectedEmployeeId}
            vacationPeriods={vacationPeriods}
            onChangeVacations={handleChangeVacations}
          />
        )}

        {activeView === 'team' && (
          <TeamDirectoryView
            employees={storeEmployees}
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
            employees={storeEmployees}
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
          scheduleMode={mode}
          vacationPeriods={vacationPeriods}
          onChangeVacations={handleChangeVacations}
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
          employees={storeEmployees}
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
          employees={storeEmployees}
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
          employees={storeEmployees}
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
              storeId: newEmp.storeId || store.id,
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
