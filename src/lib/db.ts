import {
  Cargo,
  CompanyMeta,
  DayOverridesMap,
  Employee,
  ScheduleMode,
  Setor,
  StoreConfig,
  VacationPeriod,
} from '../types/schedule';
import { DATA_SEED_VERSION } from '../data/initialData';
import { isSupabaseConfigured, supabase } from './supabase';
import {
  DEFAULT_WORKSPACE_SLUG,
  resolveWorkspaceSlug,
} from './workspaceSlug';

export { DEFAULT_WORKSPACE_SLUG, resolveWorkspaceSlug };
/** @deprecated use DEFAULT_WORKSPACE_SLUG / resolveWorkspaceSlug */
export const WORKSPACE_SLUG = DEFAULT_WORKSPACE_SLUG;

export interface WorkspaceSnapshot {
  seedVersion?: number;
  /** @deprecated use stores[] + activeStoreId; kept for legacy payloads */
  store?: StoreConfig;
  stores: StoreConfig[];
  activeStoreId: string;
  setores: Setor[];
  cargos: Cargo[];
  employees: Employee[];
  overrides: DayOverridesMap;
  vacationPeriods: VacationPeriod[];
  scheduleMode?: ScheduleMode;
  year?: number;
  monthIndex?: number;
}

export interface WorkspaceMeta {
  workspaceId: string;
  slug: string;
  name: string;
  scheduleMode: ScheduleMode;
  year: number;
  monthIndex: number;
}

function storeRow(s: StoreConfig, workspaceId: string) {
  return {
    id: s.id,
    workspace_id: workspaceId,
    name: s.name,
    open_time: s.openTime,
    close_time: s.closeTime,
    saturday_open_time: s.saturdayOpenTime ?? '08:00',
    saturday_close_time: s.saturdayCloseTime ?? '20:00',
    min_people: s.minPeople,
    target_weekly_hours_5x2: s.targetWeeklyHours5x2,
    overtime_hourly_multiplier: s.overtimeHourlyMultiplier,
    overtime_sunday_multiplier: s.overtimeSundayMultiplier ?? 2,
    max_overtime_hours_per_day: s.maxOvertimeHoursPerDay ?? 2,
    holidays: s.holidays ?? [25],
    closed_weekdays: s.closedWeekdays ?? [0],
    demand_curve: s.demandCurve ?? [],
    vacation_rules: s.vacationRules ?? null,
  };
}

/** Normaliza payload legado (store singular, sem storeId/férias) → snapshot atual. */
export function normalizeWorkspaceSnapshot(
  raw: Partial<WorkspaceSnapshot> & { store?: StoreConfig }
): WorkspaceSnapshot | null {
  const stores: StoreConfig[] =
    Array.isArray(raw.stores) && raw.stores.length
      ? raw.stores
      : raw.store
        ? [raw.store]
        : [];
  if (!stores.length || !raw.setores || !raw.cargos || !Array.isArray(raw.employees)) {
    return null;
  }
  const activeStoreId =
    raw.activeStoreId && stores.some((s) => s.id === raw.activeStoreId)
      ? raw.activeStoreId
      : stores[0].id;
  const fallbackStoreId = activeStoreId;
  const employees = raw.employees.map((e) => ({
    ...e,
    storeId: e.storeId || fallbackStoreId,
  }));
  return {
    seedVersion: raw.seedVersion ?? DATA_SEED_VERSION,
    store: stores.find((s) => s.id === activeStoreId) ?? stores[0],
    stores,
    activeStoreId,
    setores: raw.setores,
    cargos: raw.cargos,
    employees,
    overrides: raw.overrides ?? {},
    vacationPeriods: Array.isArray(raw.vacationPeriods) ? raw.vacationPeriods : [],
    scheduleMode: raw.scheduleMode,
    year: raw.year,
    monthIndex: raw.monthIndex,
  };
}

export function getActiveStore(snapshot: WorkspaceSnapshot): StoreConfig {
  return (
    snapshot.stores.find((s) => s.id === snapshot.activeStoreId) ??
    snapshot.stores[0]
  );
}

/** Carrega o snapshot completo do Supabase (fonte da verdade entre dispositivos). */
export async function loadWorkspaceFromDb(
  slug?: string
): Promise<{
  snapshot: WorkspaceSnapshot;
  meta: WorkspaceMeta;
} | null> {
  if (!supabase) return null;

  const resolved = slug ?? resolveWorkspaceSlug();

  const { data: workspace, error: wsError } = await supabase
    .from('workspaces')
    .select('id, name, slug, seed_version, schedule_mode, year, month_index')
    .eq('slug', resolved)
    .maybeSingle();

  if (wsError) {
    console.warn('[db] load workspace', wsError.message);
    return null;
  }
  if (!workspace) return null;

  const { data: snap, error: snapError } = await supabase
    .from('app_snapshots')
    .select('seed_version, payload')
    .eq('workspace_id', workspace.id)
    .maybeSingle();

  if (snapError) {
    console.warn('[db] load snapshot', snapError.message);
    return null;
  }
  if (!snap?.payload) return null;

  const normalized = normalizeWorkspaceSnapshot(
    snap.payload as WorkspaceSnapshot
  );
  if (!normalized) return null;

  return {
    snapshot: {
      ...normalized,
      seedVersion: snap.seed_version ?? normalized.seedVersion ?? DATA_SEED_VERSION,
    },
    meta: {
      workspaceId: workspace.id as string,
      slug: (workspace.slug as string) ?? resolved,
      name: (workspace.name as string) ?? getActiveStore(normalized).name,
      scheduleMode: (workspace.schedule_mode as ScheduleMode) ?? '5x2',
      year: (workspace.year as number) ?? 2026,
      monthIndex: (workspace.month_index as number) ?? 11,
    },
  };
}

export async function listWorkspaceCompanies(): Promise<CompanyMeta[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('workspaces')
    .select('id, slug, name')
    .order('name');
  if (error) {
    console.warn('[db] list workspaces', error.message);
    return [];
  }
  return (data ?? []).map((w) => ({
    workspaceId: w.id as string,
    slug: w.slug as string,
    name: w.name as string,
  }));
}

async function ensureWorkspaceId(
  slug: string,
  name: string,
  meta: { scheduleMode: ScheduleMode; year: number; monthIndex: number }
): Promise<string | null> {
  if (!supabase) return null;

  const { data: existing } = await supabase
    .from('workspaces')
    .select('id')
    .eq('slug', slug)
    .maybeSingle();

  if (existing?.id) {
    await supabase
      .from('workspaces')
      .update({
        name,
        seed_version: DATA_SEED_VERSION,
        schedule_mode: meta.scheduleMode,
        year: meta.year,
        month_index: meta.monthIndex,
      })
      .eq('id', existing.id);
    return existing.id as string;
  }

  const { data: created, error } = await supabase
    .from('workspaces')
    .insert({
      slug,
      name,
      seed_version: DATA_SEED_VERSION,
      schedule_mode: meta.scheduleMode,
      year: meta.year,
      month_index: meta.monthIndex,
    })
    .select('id')
    .single();

  if (error) {
    console.warn('[db] create workspace', error.message);
    return null;
  }
  return created.id as string;
}

async function upsertNormalizedTables(
  workspaceId: string,
  snapshot: WorkspaceSnapshot
): Promise<void> {
  if (!supabase) return;

  const stores = snapshot.stores;
  const active = getActiveStore(snapshot);
  const year = snapshot.year ?? 2026;
  const monthIndex = snapshot.monthIndex ?? 11;

  for (const s of stores) {
    await supabase.from('stores').upsert(storeRow(s, workspaceId));
  }

  // Remove lojas órfãs deste workspace
  const { data: remoteStores } = await supabase
    .from('stores')
    .select('id')
    .eq('workspace_id', workspaceId);
  const keep = new Set(stores.map((s) => s.id));
  for (const row of remoteStores ?? []) {
    if (!keep.has(row.id as string)) {
      await supabase.from('stores').delete().eq('id', row.id);
    }
  }

  // Substitui setores/cargos/employees; overrides só do mês+loja ativos
  await supabase
    .from('day_overrides')
    .delete()
    .eq('workspace_id', workspaceId)
    .eq('year', year)
    .eq('month_index', monthIndex)
    .eq('store_id', active.id);

  await supabase.from('vacation_periods').delete().eq('workspace_id', workspaceId);
  await supabase.from('employees').delete().eq('workspace_id', workspaceId);
  await supabase.from('cargos').delete().eq('workspace_id', workspaceId);
  await supabase.from('setores').delete().eq('workspace_id', workspaceId);

  if (snapshot.setores.length) {
    await supabase.from('setores').insert(
      snapshot.setores.map((s, i) => ({
        id: s.id,
        workspace_id: workspaceId,
        name: s.name,
        color: s.color,
        description: s.description ?? null,
        sort_order: i,
      }))
    );
  }

  if (snapshot.cargos.length) {
    await supabase.from('cargos').insert(
      snapshot.cargos.map((c, i) => ({
        id: c.id,
        workspace_id: workspaceId,
        setor_id: c.setorId,
        name: c.name,
        color: c.color,
        required_while_open: c.requiredWhileOpen,
        min_per_hour: c.minPerHour,
        required_daily_min: c.requiredDailyMin ?? null,
        alert_lunch_without_cover: c.alertLunchWithoutCover ?? false,
        sort_order: i,
      }))
    );
  }

  if (snapshot.employees.length) {
    await supabase.from('employees').insert(
      snapshot.employees.map((e, i) => ({
        id: e.id,
        workspace_id: workspaceId,
        store_id: e.storeId || active.id,
        name: e.name,
        setor_id: e.setorId,
        cargo_id: e.cargoId,
        contract_type: e.contractType,
        salary: e.salary,
        clt_charges_pct: e.cltChargesPct,
        current_6x1: e.current6x1,
        rest_days_5x2: e.restDays5x2,
        rest_mode: e.restMode ?? 'rotativa',
        optimized_shift_5x2: e.optimizedShift5x2 ?? null,
        shift_code: e.shiftCode,
        turno: e.turno ?? null,
        pj_no_fixed_schedule: e.pjNoFixedSchedule,
        pj_availability: e.pjAvailability ?? null,
        pj_hourly_rate: e.pjHourlyRate ?? null,
        pj_can_cover_cargo_ids: e.pjCanCoverCargoIds ?? [],
        is_simulated_hire: e.isSimulatedHire ?? false,
        allow_overtime: e.allowOvertime ?? null,
        admission_date: e.admissionDate ?? null,
        vacation_accruals: e.vacationAccruals ?? [],
        vacation_prefs: e.vacationPrefs ?? null,
        sort_order: i,
      }))
    );
  }

  if (snapshot.vacationPeriods.length) {
    await supabase.from('vacation_periods').insert(
      snapshot.vacationPeriods.map((v) => ({
        id: v.id,
        workspace_id: workspaceId,
        store_id: v.storeId,
        employee_id: v.employeeId,
        start_date: v.startDate,
        end_date: v.endDate,
        days: v.days,
        parcel: v.parcel ?? null,
        status: v.status,
        notes: v.notes ?? null,
        accrual_id: v.accrualId ?? null,
      }))
    );
  }

  const storeEmpIds = new Set(
    snapshot.employees
      .filter((e) => e.storeId === active.id)
      .map((e) => e.id)
  );
  const overrideRows: Record<string, unknown>[] = [];
  for (const [empId, byDay] of Object.entries(snapshot.overrides ?? {})) {
    if (!storeEmpIds.has(empId)) continue;
    for (const [dayKey, ov] of Object.entries(byDay ?? {})) {
      overrideRows.push({
        workspace_id: workspaceId,
        employee_id: empId,
        store_id: active.id,
        year,
        month_index: monthIndex,
        day: Number(dayKey),
        is_off: ov.isOff ?? null,
        reason: ov.reason ?? null,
        custom_shift: ov.customShift ?? null,
        is_overtime: ov.isOvertime ?? null,
        covers_cargo_id: ov.coversCargoId ?? null,
        auto_generated: ov.autoGenerated ?? null,
      });
    }
  }
  if (overrideRows.length) {
    const chunk = 200;
    for (let i = 0; i < overrideRows.length; i += chunk) {
      await supabase
        .from('day_overrides')
        .insert(overrideRows.slice(i, i + chunk));
    }
  }
}

/** Salva snapshot JSON + tabelas normalizadas no Supabase. */
export async function saveWorkspaceToDb(
  snapshot: WorkspaceSnapshot,
  meta: { scheduleMode: ScheduleMode; year: number; monthIndex: number },
  slug?: string
): Promise<boolean> {
  if (!supabase || !isSupabaseConfigured) return false;

  const resolved = slug ?? resolveWorkspaceSlug();
  const normalized =
    normalizeWorkspaceSnapshot({
      ...snapshot,
      scheduleMode: meta.scheduleMode,
      year: meta.year,
      monthIndex: meta.monthIndex,
    }) ?? snapshot;
  const active = getActiveStore(normalized);

  const workspaceId = await ensureWorkspaceId(resolved, active.name, meta);
  if (!workspaceId) return false;

  const payload: WorkspaceSnapshot = {
    ...normalized,
    store: active,
    seedVersion: DATA_SEED_VERSION,
    scheduleMode: meta.scheduleMode,
    year: meta.year,
    monthIndex: meta.monthIndex,
  };

  const { error: snapError } = await supabase.from('app_snapshots').upsert(
    {
      workspace_id: workspaceId,
      seed_version: DATA_SEED_VERSION,
      payload,
    },
    { onConflict: 'workspace_id' }
  );

  if (snapError) {
    console.warn('[db] save snapshot', snapError.message);
    return false;
  }

  try {
    await upsertNormalizedTables(workspaceId, payload);
  } catch (err) {
    console.warn('[db] normalize tables', err);
  }

  return true;
}

export function getDbStatusLabel(): string {
  return isSupabaseConfigured ? 'Supabase' : 'local';
}
