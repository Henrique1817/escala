/**
 * Cadastra a proposta aprovada de férias 2027 (status: 'planejado')
 * nos workspaces 'default' (Interativa) e 'fourmed' (Four Med) no Supabase,
 * preservando todos os demais dados do snapshot (horários, overrides, etc.).
 *
 * Uso: node scripts/seed-vacations-2027.mjs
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
      const v = m[2].trim().replace(/^["']|["']$/g, '');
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

const supabase = createClient(url, key);

function normalizeName(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function countDays(start, end) {
  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  const a = new Date(sy, sm - 1, sd);
  const b = new Date(ey, em - 1, ed);
  return Math.round((b.getTime() - a.getTime()) / 86_400_000) + 1;
}

const PLANS = {
  default: [
    ['emp-4', 'vania', '2027-01-04', '2027-01-18'],
    ['emp-4', 'vania', '2027-07-05', '2027-07-19'],
    ['emp-1', 'naiara', '2027-01-19', '2027-02-02'],
    ['emp-1', 'naiara', '2027-07-20', '2027-08-03'],
    ['emp-2', 'leticia', '2027-02-08', '2027-02-22'],
    ['emp-2', 'leticia', '2027-03-08', '2027-03-22'],
  ],
  fourmed: [
    ['fourmed-emp-fabiana', 'fabiana', '2027-01-04', '2027-01-08'],
    ['fourmed-emp-fabiana', 'fabiana', '2027-01-11', '2027-01-20'],
    ['fourmed-emp-guilherme', 'guilherme', '2027-01-26', '2027-02-11'],
    ['fourmed-emp-vanessa', 'vanessa', '2027-02-17', '2027-02-26'],
    ['fourmed-emp-vanessa', 'vanessa', '2027-03-01', '2027-03-10'],
    ['fourmed-emp-vanessa', 'vanessa', '2027-03-15', '2027-03-24'],
    ['fourmed-emp-anderson', 'anderson', '2027-03-30', '2027-04-13'],
    ['fourmed-emp-anderson', 'anderson', '2027-07-05', '2027-07-19'],
    ['fourmed-emp-viviane', 'viviane', '2027-07-26', '2027-08-09'],
    ['fourmed-emp-viviane', 'viviane', '2027-08-30', '2027-09-13'],
    ['fourmed-emp-felipe', 'felipe', '2027-10-04', '2027-10-18'],
    ['fourmed-emp-felipe', 'felipe', '2027-11-08', '2027-11-22'],
    ['fourmed-emp-gabriela', 'gabriela', '2027-01-04', '2027-01-13'],
    ['fourmed-emp-marcos', 'marcos', '2027-01-18', '2027-02-01'],
    ['fourmed-emp-marcos', 'marcos', '2027-03-15', '2027-03-22'],
    ['fourmed-emp-abner', 'abner', '2027-03-01', '2027-03-12'],
    ['fourmed-emp-rafaela', 'rafaela', '2027-07-05', '2027-07-19'],
    ['fourmed-emp-rafaela', 'rafaela', '2028-01-03', '2028-01-17'],
    ['fourmed-emp-henrique-q', 'henrique queiroz', '2027-08-02', '2027-08-16'],
    ['fourmed-emp-henrique-q', 'henrique queiroz', '2027-09-13', '2027-09-27'],
  ],
};

async function seedWorkspace(slug, blocks) {
  const { data: ws, error: wsErr } = await supabase
    .from('workspaces')
    .select('id, name, slug')
    .eq('slug', slug)
    .maybeSingle();

  if (wsErr || !ws) {
    console.warn(`[${slug}] workspace não encontrado:`, wsErr?.message ?? 'null');
    return;
  }

  const { data: snap, error: snapErr } = await supabase
    .from('app_snapshots')
    .select('seed_version, payload')
    .eq('workspace_id', ws.id)
    .maybeSingle();

  if (snapErr || !snap?.payload) {
    console.warn(`[${slug}] snapshot não encontrado:`, snapErr?.message ?? 'null');
    return;
  }

  const payload = snap.payload;
  const employees = Array.isArray(payload.employees) ? payload.employees : [];
  const defaultStoreId =
    payload.activeStoreId ||
    payload.store?.id ||
    (Array.isArray(payload.stores) && payload.stores[0]?.id) ||
    (slug === 'fourmed' ? 'fourmed-store-1' : 'store-1');

  const existing = Array.isArray(payload.vacationPeriods)
    ? payload.vacationPeriods
    : [];

  // Remove blocos anteriores da proposta 2027 (idempotente), mantendo quaisquer outros
  const kept = existing.filter(
    (p) => !String(p.id || '').startsWith(`vac-plan2027-${slug}-`)
  );

  const created = [];
  blocks.forEach(([empId, nameKey, startDate, endDate], idx) => {
    const emp =
      employees.find((e) => e.id === empId) ||
      employees.find((e) => normalizeName(e.name).startsWith(nameKey));
    if (!emp) {
      console.warn(`[${slug}] colaborador não encontrado: ${empId} (${nameKey})`);
      return;
    }
    created.push({
      id: `vac-plan2027-${slug}-${idx + 1}`,
      employeeId: emp.id,
      storeId: emp.storeId || defaultStoreId,
      startDate,
      endDate,
      days: countDays(startDate, endDate),
      status: 'planejado',
      notes: 'Proposta 2027 aprovada',
    });
  });

  const nextPeriods = [...kept, ...created];
  const nextPayload = { ...payload, vacationPeriods: nextPeriods };

  const { error: upErr } = await supabase
    .from('app_snapshots')
    .update({ payload: nextPayload })
    .eq('workspace_id', ws.id);

  if (upErr) {
    console.error(`[${slug}] erro ao atualizar app_snapshots:`, upErr.message);
    return;
  }

  // Sincroniza tabela normalizada vacation_periods
  await supabase.from('vacation_periods').delete().eq('workspace_id', ws.id);
  if (nextPeriods.length) {
    const { error: insErr } = await supabase.from('vacation_periods').insert(
      nextPeriods.map((v) => ({
        id: v.id,
        workspace_id: ws.id,
        store_id: v.storeId,
        employee_id: v.employeeId,
        start_date: v.startDate,
        end_date: v.endDate,
        days: v.days,
        parcel: v.parcel ?? null,
        status: v.status,
        notes: v.notes ?? null,
      }))
    );
    if (insErr) {
      console.warn(`[${slug}] aviso ao sincronizar vacation_periods:`, insErr.message);
    }
  }

  console.log(`[${slug}] (${ws.name}): ${created.length} blocos de férias 2027 cadastrados como planejado.`);
}

await seedWorkspace('default', PLANS.default);
await seedWorkspace('fourmed', PLANS.fourmed);
