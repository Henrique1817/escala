/**
 * Publica a empresa FourMed no Supabase (slug fourmed).
 * Uso: npm run db:seed:fourmed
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

const SLUG = 'fourmed';
const P = 'fourmed';
const storeId = `${P}-store-1`;
const supabase = createClient(url, key);

const SHIFTS = {
  A: { start: '08:00', lunchStart: '11:50', lunchEnd: '13:26', end: '18:00' },
  B: { start: '09:00', lunchStart: '13:26', lunchEnd: '15:02', end: '19:00' },
  Estudantil: {
    start: '08:00',
    lunchStart: '13:26',
    lunchEnd: '14:32',
    end: '17:30',
  },
};

function win(code, lunch = code) {
  const base = SHIFTS[code];
  const l =
    lunch === 'none'
      ? { lunchStart: '', lunchEnd: '' }
      : {
          lunchStart: SHIFTS[lunch].lunchStart,
          lunchEnd: SHIFTS[lunch].lunchEnd,
        };
  return {
    start: base.start,
    end: base.end,
    ...l,
    weeklyHours: 44,
    restDayOfWeek: 0,
  };
}

const saturdayRotation = [
  `${P}-emp-abner`,
  `${P}-emp-danilo`,
  `${P}-emp-henrique-q`,
];

const store = {
  id: storeId,
  name: 'FourMed',
  openTime: '08:00',
  closeTime: '19:00',
  saturdayOpenTime: '08:00',
  saturdayCloseTime: '12:00',
  minPeople: 2,
  saturdayMinPeople: 1,
  saturdayRotationEmployeeIds: saturdayRotation,
  targetWeeklyHours5x2: 42,
  overtimeHourlyMultiplier: 1.5,
  overtimeSundayMultiplier: 2,
  maxOvertimeHoursPerDay: 2,
  holidays: [],
  closedWeekdays: [0],
  demandCurve: [
    1.5, 2.8, 4.0, 5.2, 5.5, 5.0, 4.2, 3.8, 4.0, 4.5, 5.0, 5.5, 5.2, 4.0, 2.5,
    1.5,
  ],
};

const setorDefs = [
  ['logistica', 'Logística', '#2563EB', 'Recebimento, separação e expedição'],
  ['comercial', 'Comercial', '#059669', 'Vendas e atendimento comercial'],
  ['compras', 'Compras', '#D97706', 'Suprimentos e compras'],
  ['faturamento', 'Faturamento', '#7C3AED', 'Notas e faturamento'],
  ['administrativo', 'Administrativo', '#64748B', 'Administração e backoffice'],
  ['geral', 'Geral', '#94A3B8', 'Apoio / PJ sem setor fixo'],
];

const setores = setorDefs.map(([key, name, color, description]) => ({
  id: `${P}-setor-${key}`,
  name,
  color,
  description,
}));

const cargos = setores.map((s) => {
  const isGeral = s.id.endsWith('-geral');
  const isCompras = s.id.endsWith('-compras');
  return {
    id: s.id.replace('-setor-', '-cargo-'),
    setorId: s.id,
    name: `Colaborador · ${s.name}`,
    color: s.color,
    requiredWhileOpen: !isGeral,
    minPerHour: isGeral ? 0 : 1,
    requiredDailyMin: isGeral ? 0 : 1,
    alertLunchWithoutCover: false,
    requiredFrom: isGeral ? undefined : isCompras ? '09:00' : '08:00',
    requiredUntil: isGeral ? undefined : isCompras ? '19:00' : '18:00',
  };
});

const EMPS = [
  ['abner', 'Abner Rodrigues', 'logistica', 'A', 'A'],
  ['anderson', 'Anderson Marques', 'comercial', 'A', 'B'],
  ['danilo', 'Danilo Silva', 'logistica', 'A', 'B'],
  ['fabiana', 'Fabiana Fontana', 'compras', 'B', 'A'],
  ['fatima', 'Fatima Abrantes', 'geral', null, null, true],
  ['felipe', 'Felipe Torres', 'comercial', 'A', 'B'],
  ['gabriela', 'Gabriela Santarelli', 'logistica', 'A', 'B'],
  ['guilherme', 'Guilherme Pinheiro', 'faturamento', 'A', 'A'],
  ['gustavo', 'Gustavo Vergilio', 'logistica', 'Estudantil', 'Estudantil'],
  ['henrique-m', 'Henrique Miguel', 'administrativo', 'Estudantil', 'Estudantil'],
  ['henrique-q', 'Henrique Queiroz', 'logistica', 'B', 'A'],
  ['marcos', 'Marcos Vinicius', 'logistica', 'A', 'none'],
  ['matheus', 'Matheus Regio', 'administrativo', 'Estudantil', 'Estudantil'],
  ['rafaela', 'Rafaela Oliveira', 'logistica', 'A', 'A'],
  ['thiago', 'Thiago Regio', 'administrativo', 'Estudantil', 'Estudantil'],
  ['vanessa', 'Vanessa Souza', 'comercial', 'A', 'A'],
  ['viviane', 'Viviane Aparecida', 'comercial', 'A', 'A'],
];

const employees = EMPS.map((row) => {
  const [id, name, setor, shift, lunch, pj] = row;
  const setorId = `${P}-setor-${setor}`;
  const cargoId = `${P}-cargo-${setor}`;
  if (pj) {
    return {
      id: `${P}-emp-${id}`,
      name,
      storeId: storeId,
      setorId,
      cargoId,
      contractType: 'PJ',
      salary: 0,
      cltChargesPct: 0,
      current6x1: {
        start: '08:00',
        lunchStart: '',
        lunchEnd: '',
        end: '18:00',
        weeklyHours: 40,
        restDayOfWeek: 0,
      },
      restDays5x2: [0, 0],
      restMode: 'fixa',
      shiftCode: 'PJ',
      turno: 'manha',
      pjNoFixedSchedule: true,
      pjAvailability: 'Flexível · sem horário fixo',
      allowOvertime: false,
    };
  }
  const w = win(shift, lunch);
  return {
    id: `${P}-emp-${id}`,
    name,
    storeId: storeId,
    setorId,
    cargoId,
    contractType: 'CLT',
    salary: 0,
    cltChargesPct: 0,
    current6x1: w,
    optimizedShift5x2: {
      start: w.start,
      lunchStart: w.lunchStart,
      lunchEnd: w.lunchEnd,
      end: w.end,
    },
    restDays5x2: [0, 6],
    restMode: 'fixa',
    shiftCode: shift === 'Estudantil' ? 'E' : shift,
    turno: shift === 'B' ? 'tarde' : 'manha',
    pjNoFixedSchedule: false,
    allowOvertime: true,
  };
});

const payload = {
  seedVersion: 10,
  store,
  stores: [store],
  activeStoreId: storeId,
  setores,
  cargos,
  employees,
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
        name: 'FourMed',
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
    { workspace_id: workspaceId, seed_version: 10, payload },
    { onConflict: 'workspace_id' }
  );

  await supabase.from('day_overrides').delete().eq('workspace_id', workspaceId);
  await supabase.from('vacation_periods').delete().eq('workspace_id', workspaceId);
  await supabase.from('employees').delete().eq('workspace_id', workspaceId);
  await supabase.from('cargos').delete().eq('workspace_id', workspaceId);
  await supabase.from('setores').delete().eq('workspace_id', workspaceId);
  await supabase.from('stores').delete().eq('workspace_id', workspaceId);

  await supabase.from('stores').insert({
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

  await supabase.from('employees').insert(
    employees.map((e, i) => ({
      id: e.id,
      workspace_id: workspaceId,
      store_id: e.storeId,
      name: e.name,
      setor_id: e.setorId,
      cargo_id: e.cargoId,
      contract_type: e.contractType,
      salary: e.salary,
      clt_charges_pct: e.cltChargesPct,
      current_6x1: e.current6x1,
      rest_days_5x2: e.restDays5x2,
      rest_mode: e.restMode,
      optimized_shift_5x2: e.optimizedShift5x2 ?? null,
      shift_code: e.shiftCode,
      turno: e.turno,
      pj_no_fixed_schedule: e.pjNoFixedSchedule,
      pj_availability: e.pjAvailability ?? null,
      allow_overtime: e.allowOvertime ?? null,
      sort_order: i,
    }))
  );

  console.log(`OK: FourMed slug=${SLUG} workspace=${workspaceId}`);
  console.log(`  ${employees.length} colaboradores · ${setores.length} setores`);
  console.log(`Abra com ?workspace=${SLUG}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
