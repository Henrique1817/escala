/**
 * Publica a equipe Interativa no Supabase (workspace + snapshot + tabelas).
 * Uso: node --env-file=.env.local scripts/seed-supabase.mjs
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

function loadEnvLocal() {
  try {
    const raw = readFileSync(resolve(root, '.env.local'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^([^#=]+)=(.*)$/);
      if (!m) continue;
      const key = m[1].trim();
      const val = m[2].trim();
      if (!process.env[key]) process.env[key] = val;
    }
  } catch {
    // ignore
  }
}

loadEnvLocal();

const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_ANON_KEY;
if (!url || !key) {
  console.error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY');
  process.exit(1);
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const morningShift = {
  start: '07:50',
  lunchStart: '12:00',
  lunchEnd: '13:00',
  end: '16:50',
  weeklyHours: 44,
  saturday: { start: '08:00', lunchStart: '', lunchEnd: '', end: '14:00' },
};
const afternoonShift = {
  start: '12:30',
  lunchStart: '16:30',
  lunchEnd: '17:30',
  end: '21:00',
  weeklyHours: 44,
  saturday: { start: '14:00', lunchStart: '', lunchEnd: '', end: '20:00' },
};

const store = {
  id: 'store-1',
  name: 'Farmácia - Interativa',
  openTime: '07:50',
  closeTime: '21:00',
  saturdayOpenTime: '08:00',
  saturdayCloseTime: '20:00',
  minPeople: 3,
  targetWeeklyHours5x2: 42,
  overtimeHourlyMultiplier: 1.5,
  overtimeSundayMultiplier: 2.0,
  maxOvertimeHoursPerDay: 2,
  holidays: [25],
  closedWeekdays: [0],
  demandCurve: [
    1.2, 2.5, 4.2, 5.6, 5.9, 5.5, 4.3, 3.8, 4.1, 4.9, 5.8, 6.6, 6.8, 5.9, 4.7,
    3.2,
  ],
};

const setores = [
  {
    id: 'setor-atendimento',
    name: 'Atendimento & Vendas',
    color: '#EAB308',
    description: 'Balcão, perfumaria e apoio ao cliente',
  },
  {
    id: 'setor-farmacia',
    name: 'Área Técnica (Farmácia)',
    color: '#10B981',
    description: 'Responsabilidade técnica e dispensação',
  },
  {
    id: 'setor-frente',
    name: 'Frente de Caixa',
    color: '#F97316',
    description: 'Operação de caixa e fechamento',
  },
];

const cargos = [
  {
    id: 'cargo-perfumista',
    setorId: 'setor-atendimento',
    name: 'Perfumista',
    color: '#C026D3',
    requiredWhileOpen: false,
    minPerHour: 0,
  },
  {
    id: 'cargo-balconista',
    setorId: 'setor-atendimento',
    name: 'Balconista',
    color: '#EAB308',
    requiredWhileOpen: true,
    minPerHour: 1,
    requiredDailyMin: 1,
  },
  {
    id: 'cargo-atendente',
    setorId: 'setor-atendimento',
    name: 'Atendente',
    color: '#F59E0B',
    requiredWhileOpen: true,
    minPerHour: 1,
    requiredDailyMin: 1,
  },
  {
    id: 'cargo-caixa',
    setorId: 'setor-frente',
    name: 'Caixa',
    color: '#FB923C',
    requiredWhileOpen: true,
    minPerHour: 1,
  },
  {
    id: 'cargo-farma',
    setorId: 'setor-farmacia',
    name: 'Farmacêutico',
    color: '#34D399',
    requiredWhileOpen: true,
    minPerHour: 1,
    requiredDailyMin: 1,
    alertLunchWithoutCover: true,
  },
];

const employees = [
  {
    id: 'emp-1',
    name: 'Naiara',
    setorId: 'setor-atendimento',
    cargoId: 'cargo-perfumista',
    contractType: 'CLT',
    salary: 2250,
    cltChargesPct: 0,
    current6x1: { ...morningShift, restDayOfWeek: 0 },
    restDays5x2: [0, 1],
    restMode: 'rotativa',
    shiftCode: '1',
    turno: 'manha',
    pjNoFixedSchedule: false,
  },
  {
    id: 'emp-2',
    name: 'Letícia',
    setorId: 'setor-atendimento',
    cargoId: 'cargo-balconista',
    contractType: 'CLT',
    salary: 2250,
    cltChargesPct: 0,
    current6x1: { ...morningShift, restDayOfWeek: 3 },
    restDays5x2: [0, 2],
    restMode: 'rotativa',
    shiftCode: '1',
    turno: 'manha',
    pjNoFixedSchedule: false,
  },
  {
    id: 'emp-3',
    name: 'Rodrigo Souza',
    setorId: 'setor-atendimento',
    cargoId: 'cargo-atendente',
    contractType: 'CLT',
    salary: 2150,
    cltChargesPct: 0,
    current6x1: { ...afternoonShift, restDayOfWeek: 2 },
    restDays5x2: [0, 5],
    restMode: 'rotativa',
    shiftCode: '2',
    turno: 'tarde',
    pjNoFixedSchedule: false,
  },
  {
    id: 'emp-4',
    name: 'Vania Cecília',
    setorId: 'setor-frente',
    cargoId: 'cargo-caixa',
    contractType: 'CLT',
    salary: 2150,
    cltChargesPct: 0,
    current6x1: { ...morningShift, restDayOfWeek: 0 },
    restDays5x2: [0, 1],
    restMode: 'rotativa',
    shiftCode: '1',
    turno: 'manha',
    pjNoFixedSchedule: false,
  },
  {
    id: 'emp-5',
    name: 'Kauã Higor',
    setorId: 'setor-atendimento',
    cargoId: 'cargo-atendente',
    contractType: 'CLT',
    salary: 2150,
    cltChargesPct: 0,
    current6x1: { ...afternoonShift, restDayOfWeek: 4 },
    restDays5x2: [0, 4],
    restMode: 'rotativa',
    shiftCode: '2',
    turno: 'tarde',
    pjNoFixedSchedule: false,
  },
  {
    id: 'emp-6',
    name: 'Fernanda',
    setorId: 'setor-farmacia',
    cargoId: 'cargo-farma',
    contractType: 'PJ',
    salary: 5400,
    cltChargesPct: 0,
    current6x1: {
      start: '08:00',
      lunchStart: '',
      lunchEnd: '',
      end: '14:30',
      weeklyHours: 40,
      restDayOfWeek: 0,
    },
    restDays5x2: [0, 2],
    restMode: 'rotativa',
    shiftCode: 'PJ',
    turno: 'manha',
    pjNoFixedSchedule: true,
    pjAvailability: 'Flexível · Prioridade Abertura/Manhã',
    pjHourlyRate: 45,
    pjCanCoverCargoIds: ['cargo-balconista', 'cargo-atendente'],
    allowOvertime: false,
  },
  {
    id: 'emp-7',
    name: 'Fabio Homsi',
    setorId: 'setor-farmacia',
    cargoId: 'cargo-farma',
    contractType: 'PJ',
    salary: 5400,
    cltChargesPct: 0,
    current6x1: {
      start: '14:30',
      lunchStart: '',
      lunchEnd: '',
      end: '21:00',
      weeklyHours: 40,
      restDayOfWeek: 4,
    },
    restDays5x2: [0, 5],
    restMode: 'rotativa',
    shiftCode: 'PJ',
    turno: 'tarde',
    pjNoFixedSchedule: true,
    pjAvailability: 'Flexível · Prioridade Tarde/Fechamento',
    pjHourlyRate: 45,
    pjCanCoverCargoIds: ['cargo-balconista', 'cargo-atendente'],
    allowOvertime: false,
  },
  {
    id: 'emp-8',
    name: 'À contratar',
    setorId: 'setor-atendimento',
    cargoId: 'cargo-balconista',
    contractType: 'CLT',
    salary: 2250,
    cltChargesPct: 0,
    current6x1: { ...afternoonShift, restDayOfWeek: 1 },
    restDays5x2: [0, 5],
    restMode: 'rotativa',
    shiftCode: '2',
    turno: 'tarde',
    pjNoFixedSchedule: false,
    isSimulatedHire: true,
  },
];

const overrides = {};
overrides['emp-6'] = {};
overrides['emp-7'] = {};
for (let d = 1; d <= 31; d++) {
  const dow = new Date(2026, 11, d).getDay();
  if (dow === 0) {
    overrides['emp-6'][d] = { isOff: true };
    overrides['emp-7'][d] = { isOff: true };
    continue;
  }
  overrides['emp-6'][d] = {
    isOff: false,
    customShift: {
      start: '08:00',
      lunchStart: '',
      lunchEnd: '',
      end: '14:30',
    },
  };
  overrides['emp-7'][d] = {
    isOff: false,
    customShift: {
      start: '14:30',
      lunchStart: '',
      lunchEnd: '',
      end: '21:00',
    },
  };
}

const SEED_VERSION = 8;
const year = 2026;
const monthIndex = 11;
const scheduleMode = '5x2';

const payload = {
  seedVersion: SEED_VERSION,
  store,
  setores,
  cargos,
  employees,
  overrides,
  scheduleMode,
  year,
  monthIndex,
};

async function main() {
  let workspaceId;
  const { data: existing } = await supabase
    .from('workspaces')
    .select('id')
    .eq('slug', 'default')
    .maybeSingle();

  if (existing?.id) {
    workspaceId = existing.id;
    await supabase
      .from('workspaces')
      .update({
        name: store.name,
        seed_version: SEED_VERSION,
        schedule_mode: scheduleMode,
        year,
        month_index: monthIndex,
      })
      .eq('id', workspaceId);
  } else {
    const { data: created, error } = await supabase
      .from('workspaces')
      .insert({
        slug: 'default',
        name: store.name,
        seed_version: SEED_VERSION,
        schedule_mode: scheduleMode,
        year,
        month_index: monthIndex,
      })
      .select('id')
      .single();
    if (error) throw error;
    workspaceId = created.id;
  }

  const { error: snapError } = await supabase.from('app_snapshots').upsert(
    {
      workspace_id: workspaceId,
      seed_version: SEED_VERSION,
      payload,
    },
    { onConflict: 'workspace_id' }
  );
  if (snapError) throw snapError;

  await supabase.from('day_overrides').delete().eq('workspace_id', workspaceId);
  await supabase.from('employees').delete().eq('workspace_id', workspaceId);
  await supabase.from('cargos').delete().eq('workspace_id', workspaceId);
  await supabase.from('setores').delete().eq('workspace_id', workspaceId);
  await supabase.from('stores').delete().eq('workspace_id', workspaceId);

  const { error: storeErr } = await supabase.from('stores').insert({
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
  if (storeErr) throw storeErr;

  const { error: setoresErr } = await supabase.from('setores').insert(
    setores.map((s, i) => ({
      id: s.id,
      workspace_id: workspaceId,
      name: s.name,
      color: s.color,
      description: s.description,
      sort_order: i,
    }))
  );
  if (setoresErr) throw setoresErr;

  const { error: cargosErr } = await supabase.from('cargos').insert(
    cargos.map((c, i) => ({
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
  if (cargosErr) throw cargosErr;

  const { error: empErr } = await supabase.from('employees').insert(
    employees.map((e, i) => ({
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
      rest_mode: e.restMode,
      shift_code: e.shiftCode,
      turno: e.turno,
      pj_no_fixed_schedule: e.pjNoFixedSchedule,
      pj_availability: e.pjAvailability ?? null,
      pj_hourly_rate: e.pjHourlyRate ?? null,
      pj_can_cover_cargo_ids: e.pjCanCoverCargoIds ?? [],
      is_simulated_hire: e.isSimulatedHire ?? false,
      allow_overtime: e.allowOvertime ?? null,
      sort_order: i,
    }))
  );
  if (empErr) throw empErr;

  const overrideRows = [];
  for (const [empId, byDay] of Object.entries(overrides)) {
    for (const [dayKey, ov] of Object.entries(byDay)) {
      overrideRows.push({
        workspace_id: workspaceId,
        employee_id: empId,
        year,
        month_index: monthIndex,
        day: Number(dayKey),
        is_off: ov.isOff ?? null,
        custom_shift: ov.customShift ?? null,
        is_overtime: null,
        covers_cargo_id: null,
        auto_generated: null,
      });
    }
  }
  for (let i = 0; i < overrideRows.length; i += 200) {
    const { error } = await supabase
      .from('day_overrides')
      .insert(overrideRows.slice(i, i + 200));
    if (error) throw error;
  }

  console.log('Seed OK — workspace', workspaceId);
  console.log('Employees:', employees.length, '| Overrides:', overrideRows.length);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
