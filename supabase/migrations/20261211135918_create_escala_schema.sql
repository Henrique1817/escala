-- Workspace único da farmácia
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique default 'default',
  name text not null default 'Farmácia - Interativa',
  seed_version integer not null default 8,
  schedule_mode text not null default '5x2_9h'
    check (schedule_mode in ('6x1', '5x2', '5x2_9h')),
  year integer not null default 2026,
  month_index integer not null default 11 check (month_index between 0 and 11),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.stores (
  id text primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  open_time text not null default '07:50',
  close_time text not null default '21:00',
  saturday_open_time text not null default '08:00',
  saturday_close_time text not null default '20:00',
  min_people integer not null default 3,
  target_weekly_hours_5x2 numeric not null default 42,
  overtime_hourly_multiplier numeric not null default 1.5,
  overtime_sunday_multiplier numeric not null default 2.0,
  max_overtime_hours_per_day numeric not null default 2,
  holidays integer[] not null default '{25}',
  closed_weekdays integer[] not null default '{0}',
  demand_curve numeric[] not null default '{}',
  updated_at timestamptz not null default now(),
  unique (workspace_id)
);

create table public.setores (
  id text primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  color text not null,
  description text,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);
create index setores_workspace_idx on public.setores(workspace_id);

create table public.cargos (
  id text primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  setor_id text not null references public.setores(id) on delete cascade,
  name text not null,
  color text not null,
  required_while_open boolean not null default false,
  min_per_hour integer not null default 0,
  required_daily_min integer,
  alert_lunch_without_cover boolean not null default false,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);
create index cargos_workspace_idx on public.cargos(workspace_id);
create index cargos_setor_idx on public.cargos(setor_id);

create table public.employees (
  id text primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  setor_id text not null references public.setores(id) on delete restrict,
  cargo_id text not null references public.cargos(id) on delete restrict,
  contract_type text not null check (contract_type in ('CLT', 'PJ')),
  salary numeric not null default 0,
  clt_charges_pct numeric not null default 0,
  current_6x1 jsonb not null default '{}'::jsonb,
  rest_days_5x2 integer[] not null default '{0,2}',
  rest_mode text not null default 'rotativa' check (rest_mode in ('rotativa', 'fixa')),
  optimized_shift_5x2 jsonb,
  shift_code text not null default '1',
  turno text check (turno is null or turno in ('manha', 'intermediario', 'tarde')),
  pj_no_fixed_schedule boolean not null default false,
  pj_availability text,
  pj_hourly_rate numeric,
  pj_can_cover_cargo_ids text[] default '{}',
  is_simulated_hire boolean not null default false,
  allow_overtime boolean,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);
create index employees_workspace_idx on public.employees(workspace_id);
create index employees_cargo_idx on public.employees(cargo_id);
create index employees_setor_idx on public.employees(setor_id);

create table public.day_overrides (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  employee_id text not null references public.employees(id) on delete cascade,
  year integer not null,
  month_index integer not null check (month_index between 0 and 11),
  day integer not null check (day between 1 and 31),
  is_off boolean,
  custom_shift jsonb,
  is_overtime boolean,
  covers_cargo_id text,
  auto_generated boolean,
  updated_at timestamptz not null default now(),
  unique (workspace_id, employee_id, year, month_index, day)
);
create index day_overrides_workspace_month_idx
  on public.day_overrides(workspace_id, year, month_index);
create index day_overrides_employee_idx on public.day_overrides(employee_id);

-- Snapshot completo (backup / sync rápido)
create table public.app_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  seed_version integer not null default 8,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique (workspace_id)
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger workspaces_updated_at before update on public.workspaces
  for each row execute function public.set_updated_at();
create trigger stores_updated_at before update on public.stores
  for each row execute function public.set_updated_at();
create trigger setores_updated_at before update on public.setores
  for each row execute function public.set_updated_at();
create trigger cargos_updated_at before update on public.cargos
  for each row execute function public.set_updated_at();
create trigger employees_updated_at before update on public.employees
  for each row execute function public.set_updated_at();
create trigger day_overrides_updated_at before update on public.day_overrides
  for each row execute function public.set_updated_at();
create trigger app_snapshots_updated_at before update on public.app_snapshots
  for each row execute function public.set_updated_at();

-- RLS
alter table public.workspaces enable row level security;
alter table public.stores enable row level security;
alter table public.setores enable row level security;
alter table public.cargos enable row level security;
alter table public.employees enable row level security;
alter table public.day_overrides enable row level security;
alter table public.app_snapshots enable row level security;

-- App compartilhado sem login ainda: anon pode ler/escrever o workspace da farmácia
create policy "anon_all_workspaces" on public.workspaces
  for all to anon using (true) with check (true);
create policy "anon_all_stores" on public.stores
  for all to anon using (true) with check (true);
create policy "anon_all_setores" on public.setores
  for all to anon using (true) with check (true);
create policy "anon_all_cargos" on public.cargos
  for all to anon using (true) with check (true);
create policy "anon_all_employees" on public.employees
  for all to anon using (true) with check (true);
create policy "anon_all_day_overrides" on public.day_overrides
  for all to anon using (true) with check (true);
create policy "anon_all_app_snapshots" on public.app_snapshots
  for all to anon using (true) with check (true);

create policy "authenticated_all_workspaces" on public.workspaces
  for all to authenticated using (true) with check (true);
create policy "authenticated_all_stores" on public.stores
  for all to authenticated using (true) with check (true);
create policy "authenticated_all_setores" on public.setores
  for all to authenticated using (true) with check (true);
create policy "authenticated_all_cargos" on public.cargos
  for all to authenticated using (true) with check (true);
create policy "authenticated_all_employees" on public.employees
  for all to authenticated using (true) with check (true);
create policy "authenticated_all_day_overrides" on public.day_overrides
  for all to authenticated using (true) with check (true);
create policy "authenticated_all_app_snapshots" on public.app_snapshots
  for all to authenticated using (true) with check (true);

grant select, insert, update, delete on table public.workspaces to anon, authenticated;
grant select, insert, update, delete on table public.stores to anon, authenticated;
grant select, insert, update, delete on table public.setores to anon, authenticated;
grant select, insert, update, delete on table public.cargos to anon, authenticated;
grant select, insert, update, delete on table public.employees to anon, authenticated;
grant select, insert, update, delete on table public.day_overrides to anon, authenticated;
grant select, insert, update, delete on table public.app_snapshots to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
