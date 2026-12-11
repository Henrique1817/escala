import {
  Cargo,
  DayOverridesMap,
  Employee,
  ScheduleMode,
  Setor,
  StoreConfig,
} from '../types/schedule';
import { DATA_SEED_VERSION } from '../data/initialData';
import { isSupabaseConfigured, supabase } from './supabase';

export const WORKSPACE_SLUG = 'default';

export interface WorkspaceSnapshot {
  seedVersion?: number;
  store: StoreConfig;
  setores: Setor[];
  cargos: Cargo[];
  employees: Employee[];
  overrides: DayOverridesMap;
  scheduleMode?: ScheduleMode;
  year?: number;
  monthIndex?: number;
}

export interface WorkspaceMeta {
  workspaceId: string;
  scheduleMode: ScheduleMode;
  year: number;
  monthIndex: number;
}

/** Carrega o snapshot completo do Supabase (fonte da verdade entre dispositivos). */
export async function loadWorkspaceFromDb(): Promise<{
  snapshot: WorkspaceSnapshot;
  meta: WorkspaceMeta;
} | null> {
  if (!supabase) return null;

  const { data: workspace, error: wsError } = await supabase
    .from('workspaces')
    .select('id, seed_version, schedule_mode, year, month_index')
    .eq('slug', WORKSPACE_SLUG)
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

  const payload = snap.payload as WorkspaceSnapshot;
  if (
    !payload?.store ||
    !payload?.setores ||
    !payload?.cargos ||
    !Array.isArray(payload?.employees)
  ) {
    return null;
  }

  return {
    snapshot: {
      ...payload,
      seedVersion: snap.seed_version ?? payload.seedVersion ?? DATA_SEED_VERSION,
      overrides: payload.overrides ?? {},
    },
    meta: {
      workspaceId: workspace.id as string,
      scheduleMode: (workspace.schedule_mode as ScheduleMode) ?? '5x2',
      year: (workspace.year as number) ?? 2026,
      monthIndex: (workspace.month_index as number) ?? 11,
    },
  };
}

async function ensureWorkspaceId(
  name: string,
  meta: { scheduleMode: ScheduleMode; year: number; monthIndex: number }
): Promise<string | null> {
  if (!supabase) return null;

  const { data: existing } = await supabase
    .from('workspaces')
    .select('id')
    .eq('slug', WORKSPACE_SLUG)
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
      slug: WORKSPACE_SLUG,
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

  const store = snapshot.store;
  await supabase.from('stores').upsert({
    id: store.id,
    workspace_id: workspaceId,
    name: store.name,
    open_time: store.openTime,
    close_time: store.closeTime,
    saturday_open_time: store.saturdayOpenTime ?? '08:00',
    saturday_close_time: store.saturdayCloseTime ?? '20:00',
    min_people: store.minPeople,
    target_weekly_hours_5x2: store.targetWeeklyHours5x2,
    overtime_hourly_multiplier: store.overtimeHourlyMultiplier,
    overtime_sunday_multiplier: store.overtimeSundayMultiplier ?? 2,
    max_overtime_hours_per_day: store.maxOvertimeHoursPerDay ?? 2,
    holidays: store.holidays ?? [25],
    closed_weekdays: store.closedWeekdays ?? [0],
    demand_curve: store.demandCurve ?? [],
  });

  // Substitui setores/cargos/employees do workspace (delete + insert)
  await supabase.from('day_overrides').delete().eq('workspace_id', workspaceId);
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
        sort_order: i,
      }))
    );
  }

  const year = snapshot.year ?? 2026;
  const monthIndex = snapshot.monthIndex ?? 11;
  const overrideRows: Record<string, unknown>[] = [];
  for (const [empId, byDay] of Object.entries(snapshot.overrides ?? {})) {
    for (const [dayKey, ov] of Object.entries(byDay ?? {})) {
      overrideRows.push({
        workspace_id: workspaceId,
        employee_id: empId,
        year,
        month_index: monthIndex,
        day: Number(dayKey),
        is_off: ov.isOff ?? null,
        custom_shift: ov.customShift ?? null,
        is_overtime: ov.isOvertime ?? null,
        covers_cargo_id: ov.coversCargoId ?? null,
        auto_generated: ov.autoGenerated ?? null,
      });
    }
  }
  if (overrideRows.length) {
    // Inserir em lotes para não estourar payload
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
  meta: { scheduleMode: ScheduleMode; year: number; monthIndex: number }
): Promise<boolean> {
  if (!supabase || !isSupabaseConfigured) return false;

  const workspaceId = await ensureWorkspaceId(snapshot.store.name, meta);
  if (!workspaceId) return false;

  const payload: WorkspaceSnapshot = {
    ...snapshot,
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
