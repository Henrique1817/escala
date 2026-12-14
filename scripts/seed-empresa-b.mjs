/**
 * Cria workspace isolado da 2ª empresa (slug empresa-b).
 * Não copia IDs do default.
 *
 * Uso: node scripts/seed-empresa-b.mjs
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

function loadEnv() {
  for (const f of ['.env.local', '.env']) {
    const p = resolve(root, f);
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([^#=]+)=(.*)$/);
      if (!m) continue;
      const k = m[1].trim();
      let v = m[2].trim().replace(/^["']|["']$/g, '');
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

loadEnv();

const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_ANON_KEY;
if (!url || !key) {
  console.error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY');
  process.exit(1);
}

const SLUG = 'empresa-b';
const storeId = `${SLUG}-store-1`;
const supabase = createClient(url, key);

const store = {
  id: storeId,
  name: 'Nova Empresa — Loja 1',
  openTime: '08:00',
  closeTime: '18:00',
  saturdayOpenTime: '08:00',
  saturdayCloseTime: '13:00',
  minPeople: 2,
  targetWeeklyHours5x2: 42,
  overtimeHourlyMultiplier: 1.5,
  overtimeSundayMultiplier: 2,
  maxOvertimeHoursPerDay: 2,
  holidays: [],
  closedWeekdays: [0],
  demandCurve: Array(16).fill(3),
};

const setores = [
  {
    id: `${SLUG}-setor-geral`,
    name: 'Operação',
    color: '#3B82F6',
    description: 'Equipe geral',
  },
];

const cargos = [
  {
    id: `${SLUG}-cargo-atendente`,
    setorId: `${SLUG}-setor-geral`,
    name: 'Atendente',
    color: '#F59E0B',
    requiredWhileOpen: true,
    minPerHour: 1,
    requiredDailyMin: 1,
    alertLunchWithoutCover: true,
  },
];

const payload = {
  seedVersion: 10,
  store,
  stores: [store],
  activeStoreId: storeId,
  setores,
  cargos,
  employees: [],
  overrides: {},
  vacationPeriods: [],
  scheduleMode: '5x2',
  year: 2026,
  monthIndex: 11,
};

async function main() {
  const { data: ws, error: wsErr } = await supabase
    .from('workspaces')
    .upsert(
      {
        slug: SLUG,
        name: store.name,
        seed_version: 10,
        schedule_mode: '5x2',
        year: 2026,
        month_index: 11,
      },
      { onConflict: 'slug' }
    )
    .select('id')
    .single();

  if (wsErr) throw wsErr;
  const workspaceId = ws.id;

  await supabase.from('app_snapshots').upsert(
    {
      workspace_id: workspaceId,
      seed_version: 10,
      payload,
    },
    { onConflict: 'workspace_id' }
  );

  await supabase.from('stores').upsert({
    id: store.id,
    workspace_id: workspaceId,
    name: store.name,
    open_time: store.openTime,
    close_time: store.closeTime,
    saturday_open_time: store.saturdayOpenTime,
    saturday_close_time: store.saturdayCloseTime,
    min_people: store.minPeople,
    target_weekly_hours_5x2: store.targetWeeklyHours5x2,
    overtime_hourly_multiplier: store.overtimeHourlyMultiplier,
    overtime_sunday_multiplier: store.overtimeSundayMultiplier,
    max_overtime_hours_per_day: store.maxOvertimeHoursPerDay,
    holidays: store.holidays,
    closed_weekdays: store.closedWeekdays,
    demand_curve: store.demandCurve,
  });

  await supabase.from('employees').delete().eq('workspace_id', workspaceId);
  await supabase.from('cargos').delete().eq('workspace_id', workspaceId);
  await supabase.from('setores').delete().eq('workspace_id', workspaceId);
  await supabase.from('vacation_periods').delete().eq('workspace_id', workspaceId);
  await supabase.from('day_overrides').delete().eq('workspace_id', workspaceId);

  await supabase.from('setores').insert(
    setores.map((s, i) => ({
      id: s.id,
      workspace_id: workspaceId,
      name: s.name,
      color: s.color,
      description: s.description,
      sort_order: i,
    }))
  );
  await supabase.from('cargos').insert(
    cargos.map((c, i) => ({
      id: c.id,
      workspace_id: workspaceId,
      setor_id: c.setorId,
      name: c.name,
      color: c.color,
      required_while_open: c.requiredWhileOpen,
      min_per_hour: c.minPerHour,
      required_daily_min: c.requiredDailyMin,
      alert_lunch_without_cover: c.alertLunchWithoutCover,
      sort_order: i,
    }))
  );

  console.log(`OK: workspace slug=${SLUG} id=${workspaceId}`);
  console.log(`Abra com ?workspace=${SLUG}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
