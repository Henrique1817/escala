-- Multi-loja por workspace (empresa) + domínio de férias.
-- workspaces = empresa; stores N:1 por workspace.

-- Permitir várias lojas no mesmo workspace
alter table public.stores drop constraint if exists stores_workspace_id_key;

create index if not exists stores_workspace_idx on public.stores(workspace_id);

-- Funcionários vinculados a uma loja
alter table public.employees
  add column if not exists store_id text references public.stores(id) on delete restrict;

-- Backfill: loja única existente do workspace
update public.employees e
set store_id = s.id
from public.stores s
where s.workspace_id = e.workspace_id
  and e.store_id is null;

create index if not exists employees_store_idx on public.employees(store_id);

-- Motivo de ausência nos overrides (folga ≠ férias)
alter table public.day_overrides
  add column if not exists reason text
    check (reason is null or reason in ('folga', 'ferias', 'atestado', 'outro'));

alter table public.day_overrides
  add column if not exists store_id text references public.stores(id) on delete cascade;

update public.day_overrides d
set store_id = e.store_id
from public.employees e
where e.id = d.employee_id
  and d.store_id is null;

create index if not exists day_overrides_store_month_idx
  on public.day_overrides(workspace_id, store_id, year, month_index);

-- Períodos de férias
create table if not exists public.vacation_periods (
  id text primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  store_id text not null references public.stores(id) on delete cascade,
  employee_id text not null references public.employees(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  days integer not null check (days > 0),
  parcel integer,
  status text not null default 'planejado'
    check (status in ('planejado', 'confirmado', 'cancelado')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create index if not exists vacation_periods_workspace_idx
  on public.vacation_periods(workspace_id);
create index if not exists vacation_periods_store_idx
  on public.vacation_periods(store_id);
create index if not exists vacation_periods_employee_dates_idx
  on public.vacation_periods(employee_id, start_date, end_date);

create trigger vacation_periods_updated_at
  before update on public.vacation_periods
  for each row execute function public.set_updated_at();

alter table public.vacation_periods enable row level security;

create policy "anon_all_vacation_periods" on public.vacation_periods
  for all to anon using (true) with check (true);
create policy "authenticated_all_vacation_periods" on public.vacation_periods
  for all to authenticated using (true) with check (true);

grant select, insert, update, delete on table public.vacation_periods to anon, authenticated;

comment on table public.workspaces is 'Empresa (tenant): 1 workspace = 1 empresa; várias lojas em stores.';
comment on table public.vacation_periods is 'Períodos de férias planejados/confirmados; expandidos para day_overrides com reason=ferias.';
