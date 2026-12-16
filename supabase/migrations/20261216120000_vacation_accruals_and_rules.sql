-- Admissão, períodos aquisitivos (saldos e Lim.S/Dobra), preferências e regras de férias.

alter table public.employees
  add column if not exists admission_date date,
  add column if not exists vacation_accruals jsonb not null default '[]'::jsonb,
  add column if not exists vacation_prefs jsonb;

alter table public.stores
  add column if not exists vacation_rules jsonb;

alter table public.vacation_periods
  add column if not exists accrual_id text;

comment on column public.employees.admission_date is 'Data de admissão do colaborador (CLT/PJ).';
comment on column public.employees.vacation_accruals is 'Períodos aquisitivos de férias (Lim.S/Dobra, saldo, faltas, tipo V/A).';
comment on column public.employees.vacation_prefs is 'Preferências individuais de férias (divisão de blocos, meses prioritários, tags).';
comment on column public.stores.vacation_rules is 'Regras de distribuição de férias da loja (máx. simultâneos, meses a evitar, grupos).';
comment on column public.vacation_periods.accrual_id is 'ID do período aquisitivo (vacation_accruals[].id) consumido por este bloco.';
